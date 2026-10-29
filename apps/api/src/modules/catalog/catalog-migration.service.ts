import { pinnedPlacementInput } from './catalog-pinned.service';
import type { CatalogSourceKind, Prisma } from '@prisma/client';import { z } from 'zod';
import { catalogRegionCreateSchema,catalogPlaceCreateSchema,catalogRouteCreateSchema,catalogElementCreateSchema,catalogBlockCreateSchema,catalogJourneyCreateSchema }from'@tour/validation';
import {DomainError}from'../../lib/errors';
import {CatalogVersionService,canonical,hash}from'./catalog-version.service';
import {CatalogPlacementService}from'./catalog-placement.service';
import {catalogReferenceDescriptors,type CatalogReferenceInput}from'./catalog-reference';
import {createCatalogJob}from'./catalog-job.service';import{catalogPolicy}from'./catalog-policy';import type{CatalogResolvedActor}from'./catalog-command.types';
const kinds=['REGION','PLACE','ROUTE','ELEMENT','BLOCK','JOURNEY']as const;
const schema=z.object({kind:z.enum(kinds),entityId:z.string().min(1),expectedVersionNumber:z.number().int().positive().nullable(),expectedNativeHash:z.string().length(64),reason:z.string().min(1).max(500),reviewedLegacySet:z.boolean().optional(),reviewOnlyReason:z.string().max(200).optional(),conversionPlacements:z.array(z.unknown()).optional()}).strict();
const validators={REGION:catalogRegionCreateSchema,PLACE:catalogPlaceCreateSchema,ROUTE:catalogRouteCreateSchema,ELEMENT:catalogElementCreateSchema,BLOCK:catalogBlockCreateSchema,JOURNEY:catalogJourneyCreateSchema};
export class CatalogMigrationService{
 constructor(private readonly tx:Prisma.TransactionClient){}
 async raw(kind:CatalogSourceKind,id:string):Promise<Record<string,any>>{
  const where={id};let row;
  switch(kind){
   case'REGION':row=await this.tx.catalogRegion.findUnique({where});break;
   case'PLACE':row=await this.tx.catalogPlace.findUnique({where,include:{placeRegions:{select:{regionId:true},orderBy:{regionId:'asc'}}}});break;
   case'ROUTE':row=await this.tx.catalogRoute.findUnique({where});break;
   case'ELEMENT':row=await this.tx.catalogElement.findUnique({where,include:{setItems:{orderBy:{orderIndex:'asc'}}}});break;
   case'BLOCK':row=await this.tx.catalogBlock.findUnique({where,include:{setItems:{orderBy:{orderIndex:'asc'}},placements:{orderBy:[{dayIndex:'asc'},{orderIndex:'asc'}]}}});break;
   case'JOURNEY':row=await this.tx.catalogJourney.findUnique({where,include:{placements:{orderBy:{orderIndex:'asc'}}}});break;
  }
  if(!row)throw new DomainError('NOT_FOUND','이관할 기존 원본이 없습니다.');return row;
 }
 private edges(kind:CatalogSourceKind,raw:Record<string,any>){
  if(kind==='ELEMENT')return(raw.setItems??[]).map((row:any)=>({id:row.id,kind:'ELEMENT' as const,entityId:row.memberElementId,role:'SET_MEMBER',dayOffset:0,startLabel:null}));
  if(kind==='BLOCK'&&raw.shape==='SET')return(raw.setItems??[]).map((row:any)=>({id:row.id,kind:'BLOCK' as const,entityId:row.memberBlockId,role:'SET_MEMBER',dayOffset:0,startLabel:null}));
  if(kind==='BLOCK')return(raw.placements??[]).map((row:any)=>({id:row.id,kind:'ELEMENT' as const,entityId:row.elementId,role:'BLOCK_ELEMENT',dayOffset:row.dayIndex-1,startLabel:row.startLabel}));
  if(kind==='JOURNEY')return(raw.placements??[]).map((row:any)=>({id:row.id,kind:'BLOCK' as const,entityId:row.blockId,role:'JOURNEY_BLOCK',dayOffset:row.dayOffset,startLabel:null}));
  return [];
 }
 async migrate(payload:Record<string,unknown>){
  const parsed=schema.safeParse(payload);if(!parsed.success)throw new DomainError('VALIDATION_FAILED','기존 자료 이관의 기준 버전·입력 해시가 필요합니다.');
  const data=parsed.data,raw=await this.raw(data.kind,data.entityId),nativeHash=hash(canonical(raw));
  if(nativeHash!==data.expectedNativeHash)throw new DomainError('CONFLICT','이관 준비 후 기존 자료가 변경되었습니다. 다시 스캔해주세요.');
  let source=await new CatalogVersionService(this.tx).getSource(data.kind,data.entityId);
  if((source?.currentVersionNumber??null)!==data.expectedVersionNumber)throw new DomainError('CONFLICT','이관 대상의 버전이 변경되었습니다.');
  const previous=await this.tx.catalogMigrationRecord.findUnique({where:{sourceKind_sourceEntityId:{sourceKind:data.kind,sourceEntityId:data.entityId}}});
  if(previous?.nativeHash===nativeHash&&previous.status==='MIGRATED')return {source,record:previous,_command:{status:'UNCHANGED',changed:false}};
  if(!source)source=await new CatalogVersionService(this.tx).capture({kind:data.kind,entityId:data.entityId,expectedVersionNumber:null,reason:'현재 상태 기준 이관: '+data.reason});
  if(!await this.tx.catalogLegacySnapshot.findUnique({where:{sourceKind_sourceEntityId_nativeHash:{sourceKind:data.kind,sourceEntityId:data.entityId,nativeHash}}}))await this.tx.catalogLegacySnapshot.create({data:{sourceKind:data.kind,sourceEntityId:data.entityId,nativeHash,content:canonical(raw)}});
  const review:string[]=[];
  if(raw.costRuleText||raw.rateSummary||raw.estimatedCostText)review.push('UNVERIFIED_COST_ORIGIN');
  const record=async(status:string,reasons:string[],changed=true)=>{
   const value=await this.tx.catalogMigrationRecord.upsert({where:{sourceKind_sourceEntityId:{sourceKind:data.kind,sourceEntityId:data.entityId}},create:{sourceKind:data.kind,sourceEntityId:data.entityId,nativeHash,versionNumber:source!.currentVersionNumber!,status,reviewReasons:reasons},update:{nativeHash,versionNumber:source!.currentVersionNumber!,status,reviewReasons:reasons}});
   return {source,record:value,_command:{status:status==='MIGRATED'?'SUCCEEDED':status==='DEPENDENCY_BLOCKED'?'DEPENDENCY_BLOCKED':'CONDITION_SKIPPED',changed}};
  };
  if(data.reviewOnlyReason)return record(data.reviewOnlyReason==='DEPENDENCY_FAILED'?'DEPENDENCY_BLOCKED':'REVIEW_REQUIRED',[...review,data.reviewOnlyReason]);
  if(!validators[data.kind].safeParse(raw).success)return record('REVIEW_REQUIRED',[...review,'INVALID_LEGACY_DEFINITION']);
  if(!source!.legacyBaseMatchesCurrent)return record('REVIEW_REQUIRED',[...review,'NATIVE_CHANGED_AFTER_VERSIONING']);
  const managed=source!.currentVersion!.schemaVersion>=2;
  if(!managed&&data.kind==='BLOCK'&&raw.shape==='SET'&&!data.reviewedLegacySet)return record('REVIEW_REQUIRED',[...review,'LEGACY_BLOCK_SET_REQUIRES_SELECTION']);
  const edges=this.edges(data.kind,raw);
  if(!managed&&data.kind==='BLOCK'&&raw.compositionText&&!edges.length&&!data.conversionPlacements)return record('REVIEW_REQUIRED',[...review,'TEXT_SCHEDULE_REQUIRES_EXPLICIT_MAPPING']);
  if(!managed&&edges.some((edge:any)=>edge.startLabel&&!/^\d{2}:\d{2}$/.test(edge.startLabel)))return record('REVIEW_REQUIRED',[...review,'UNKNOWN_LEGACY_START_LABEL']);
  const existingRefs=await this.tx.catalogVersionReference.findMany({where:{ownerKind:data.kind,ownerEntityId:data.entityId,ownerVersionNumber:source!.currentVersionNumber!}});
  const refs:CatalogReferenceInput[]=[];
  for(const descriptor of catalogReferenceDescriptors(managed?source!.currentVersion!.content as Record<string,unknown>:raw)){
   const previousRef=existingRefs.find(ref=>ref.fieldPath===descriptor.fieldPath&&ref.referenceKind===descriptor.kind&&ref.referenceEntityId===descriptor.id);
   if(previousRef){refs.push({fieldPath:previousRef.fieldPath,referenceKind:previousRef.referenceKind,referenceEntityId:previousRef.referenceEntityId,referenceVersionNumber:previousRef.referenceVersionNumber});continue;}
   const target=await this.tx.catalogContentSource.findUnique({where:{kind_entityId:{kind:descriptor.kind,entityId:descriptor.id}},include:{currentVersion:true}});
   if(!target?.currentVersion||descriptor.kind===data.kind&&descriptor.id===data.entityId)return record('DEPENDENCY_BLOCKED',[...review,'REFERENCE_NOT_MIGRATED']);
   refs.push({fieldPath:descriptor.fieldPath,referenceKind:descriptor.kind,referenceEntityId:descriptor.id,referenceVersionNumber:target.currentVersion.number});
  }
  const inputs:any[]=managed?pinnedPlacementInput(await this.tx.catalogVersionPlacement.findMany({where:{ownerKind:data.kind,ownerEntityId:data.entityId,parentVersionNumber:source!.currentVersionNumber!},orderBy:{orderIndex:'asc'},include:{fields:{orderBy:{fieldKey:'asc'}}}})):[];
  for(const [index,edge]of (managed?[]:edges).entries()){
   const target=await this.tx.catalogContentSource.findUnique({where:{kind_entityId:{kind:edge.kind,entityId:edge.entityId}},include:{currentVersion:true}});
   if(!target?.currentVersion)return record('DEPENDENCY_BLOCKED',[...review,'CHILD_NOT_MIGRATED']);
   const child=target.currentVersion.content as Record<string,unknown>;
   if(target.currentVersion.schemaVersion===1&&['setItems','placements'].some(key=>Array.isArray(child[key])&&(child[key] as unknown[]).length))return record('DEPENDENCY_BLOCKED',[...review,'CHILD_COMPOSITION_NOT_PINNED']);
   const fields:any[]=[];
   for(const [fieldKey,path]of[['NAME','name'],['CUSTOMER_TEXT','customerText'],['DURATION','durationText'],['COST','costRuleText']])if(Object.hasOwn(child,path!))fields.push({fieldKey,adoptedVersionNumber:target.currentVersion.number,sourceFieldPath:path,hasOverride:false});
   if(edge.startLabel){const [hour,minute]=edge.startLabel.split(':').map(Number);if(hour>23||minute>59)return record('REVIEW_REQUIRED',[...review,'INVALID_LEGACY_TIME']);fields.push({fieldKey:'START_TIME',adoptedVersionNumber:null,sourceFieldPath:null,hasOverride:true,overrideValue:hour*60+minute});}
   inputs.push({clientKey:`legacy${index}`,placementId:edge.id,role:edge.role,childKind:edge.kind,childEntityId:edge.entityId,childVersionNumber:target.currentVersion.number,dayOffset:edge.dayOffset,fromKey:null,toKey:null,fields});
  }
  if(raw.accommodationId)review.push('EXTERNAL_ACCOMMODATION_REQUIRES_REVIEW');
  const needsManaged=['ELEMENT','BLOCK','JOURNEY'].includes(data.kind)||refs.length>0;
  if(needsManaged)source=await new CatalogPlacementService(this.tx).write({kind:data.kind,entityId:data.entityId,expectedVersionNumber:source!.currentVersionNumber!,reason:'기준 참조 이관: '+data.reason,placements:(data.conversionPlacements??inputs) as never},{},'LEGACY_BASELINE_MIGRATED',refs);
  return record('MIGRATED',review);
 }
 async plan(actor:CatalogResolvedActor,reason:string){
  const ids={REGION:await this.tx.catalogRegion.findMany({select:{id:true}}),PLACE:await this.tx.catalogPlace.findMany({select:{id:true}}),ROUTE:await this.tx.catalogRoute.findMany({select:{id:true}}),ELEMENT:await this.tx.catalogElement.findMany({select:{id:true}}),BLOCK:await this.tx.catalogBlock.findMany({select:{id:true}}),JOURNEY:await this.tx.catalogJourney.findMany({select:{id:true}})};
  const rows=new Map<string,{kind:CatalogSourceKind;entityId:string;raw:Record<string,any>;dependencies:string[]}>();
  for(const kind of kinds)for(const {id}of ids[kind]){const raw=await this.raw(kind,id);rows.set(`${kind}:${id}`,{kind,entityId:id,raw,dependencies:[...catalogReferenceDescriptors(raw).map(ref=>`${ref.kind}:${ref.id}`),...this.edges(kind,raw).map((edge:any)=>`${edge.kind}:${edge.entityId}`)]});}
  const remaining=new Map(rows),ordered:Array<{key:string;reviewOnlyReason?:string}>=[],done=new Set<string>();
  while(remaining.size){let progress=false;for(const [key,row]of remaining)if(row.dependencies.every(dep=>done.has(dep)||!rows.has(dep))){done.add(key);ordered.push({key});remaining.delete(key);progress=true;}if(!progress){for(const key of remaining.keys())ordered.push({key,reviewOnlyReason:'LEGACY_CYCLE_OR_BLOCKED_DEPENDENCY'});break;}}
  const size=(await catalogPolicy(this.tx)).maxBatchRows;const jobs=[];
  for(let offset=0;offset<ordered.length;offset+=size){const group=ordered.slice(offset,offset+size),aliases=new Map(group.map((row,index)=>[row.key,`m${index}`]));const definitions=[];
   for(const planned of group){const row=rows.get(planned.key)!;const current=await this.tx.catalogContentSource.findUnique({where:{kind_entityId:{kind:row.kind,entityId:row.entityId}}});definitions.push({rowKey:aliases.get(planned.key)!,operation:'MIGRATE_SOURCE',payload:{kind:row.kind,entityId:row.entityId,expectedVersionNumber:current?.currentVersionNumber??null,expectedNativeHash:hash(canonical(row.raw)),reason,...(planned.reviewOnlyReason?{reviewOnlyReason:planned.reviewOnlyReason}:{})},dependsOn:planned.reviewOnlyReason?[]:row.dependencies.flatMap(dep=>aliases.has(dep)?[aliases.get(dep)!]:[])});}
   jobs.push(await createCatalogJob(this.tx,actor,{rows:definitions}));
  }
  return {jobIds:jobs.map(job=>job.id),rowCount:ordered.length};
 }
}
