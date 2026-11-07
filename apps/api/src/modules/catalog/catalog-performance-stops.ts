import type {Prisma} from '@prisma/client';
import type {CatalogExecutionRow,CatalogExecutionStop,CatalogPerformanceReport} from '@tour/validation';
import {z} from 'zod';
import {CatalogTelemetryService} from './catalog-telemetry.service';

const scopeSchema=z.object({rootUseId:z.string(),rootRevision:z.number().int().positive(),memberScope:z.string().nullish(),resourceScope:z.string().nullish()});
const endpointSchema=z.object({id:z.string(),evidence:z.number().int().positive(),decision:z.number().int().positive(),placeFactHash:z.string().min(1)});
const linkSchema=z.object({
 scope:scopeSchema,
 stops:z.array(z.object({
  id:z.string(),executionId:z.string().nullable(),confirmed:z.boolean(),
  start:z.number().finite().min(0).max(8.64e15),end:z.number().finite().min(0).max(8.64e15),reason:z.string(),
 })),
 stopAssessment:z.object({fromEvidence:z.number(),toEvidence:z.number()}),
 from:endpointSchema,to:endpointSchema,
});
type FieldEvidence=CatalogPerformanceReport['linkedEvidence']['field'];

export async function readPerformanceStops(
 tx:Prisma.TransactionClient, executions:CatalogExecutionRow[],limit:number,
):Promise<FieldEvidence>{
 if(!executions.length)return {state:'MISSING_DATA',stops:{}};
 const scopes=new Map(executions.map(row=>[JSON.stringify([row.useId,row.revision]),row]));
 const scopeFilters=[...scopes.values()].map(row=>({AND:[
  {context:{path:'$.rootUseId',equals:row.useId}},
  {context:{path:'$.rootRevision',equals:row.revision}},
 ]}));
 const segments=await tx.catalogTelemetrySegment.findMany({
  where:{latestRevision:{gt:0},fromOccurrence:{OR:scopeFilters}},
  select:{id:true,latestRevision:true,fromOccurrenceId:true,toOccurrenceId:true,
   fromOccurrence:{select:{context:true}},toOccurrence:{select:{context:true}}},
  take:limit+1,
 });
 if(segments.length>limit)return {state:'FAILED',stops:{}};
 const telemetry=new CatalogTelemetryService(tx);
 const stops:Record<string,CatalogExecutionStop[]>={};
 for(let offset=0;offset<segments.length;offset+=50){
  const batch=segments.slice(offset,offset+50);
  const versions=await tx.catalogTelemetrySegmentVersion.findMany({
   where:{OR:batch.map(row=>({segmentId:row.id,number:row.latestRevision}))},select:{segmentId:true,content:true},
  });
  const bySegment=new Map(versions.map(row=>[row.segmentId,row.content]));
  for(const segment of batch){
   const parsed=linkSchema.safeParse(bySegment.get(segment.id));
   if(!parsed.success)continue;
   const {scope,stops:linkedStops,stopAssessment,from,to}=parsed.data;
   if(from.id!==segment.fromOccurrenceId||to.id!==segment.toOccurrenceId)continue;
   if(stopAssessment.fromEvidence!==from.evidence||stopAssessment.toEvidence!==to.evidence)continue;
   const endpoints=[segment.fromOccurrence.context,segment.toOccurrence.context].map(raw=>scopeSchema.safeParse(raw));
   if(endpoints.some(endpoint=>!endpoint.success||endpoint.data.rootUseId!==scope.rootUseId||endpoint.data.rootRevision!==scope.rootRevision||
    (endpoint.data.memberScope??null)!==(scope.memberScope??null)||(endpoint.data.resourceScope??null)!==(scope.resourceScope??null)))continue;
   const candidates=linkedStops.filter(stop=>stop.confirmed&&stop.end>=stop.start&&executions.some(row=>
    row.useId===scope.rootUseId&&row.revision===scope.rootRevision&&row.executionId===stop.executionId));
   if(!candidates.length)continue;
   const current=await telemetry.effective(segment);
   if(!current.effectiveValid)continue;
   for(const stop of candidates){
    const key=JSON.stringify([scope.rootUseId,scope.rootRevision,stop.executionId]);
    (stops[key]??=[]).push({segmentId:segment.id,revision:segment.latestRevision,stopId:stop.id,
     start:new Date(stop.start).toISOString(),end:new Date(stop.end).toISOString(),reason:stop.reason});
   }
  }
 }
 for(const rows of Object.values(stops))rows.sort((a,b)=>a.start.localeCompare(b.start)||a.segmentId.localeCompare(b.segmentId)||a.stopId.localeCompare(b.stopId));
 return {state:Object.keys(stops).length?'VALUE':'MISSING_DATA',stops};
}
