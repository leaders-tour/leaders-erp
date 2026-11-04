import {elementReferenceSelections,catalogSetDefinitionSchema,blockTimeSchema} from '@tour/validation';
import type { CatalogSourceKind, Prisma } from '@prisma/client';
export interface CatalogReferenceInput {fieldPath:string;referenceKind:CatalogSourceKind;referenceEntityId:string;referenceVersionNumber:number;}
export function catalogReferenceDescriptors(content:Record<string,unknown>){
 const result:Array<{fieldPath:string;kind:CatalogSourceKind;id:string}>=[];
 for(const [fieldPath,kind]of[['parentRegionId','REGION'],['defaultPlaceId','PLACE'],['regionId','REGION'],['parentPlaceId','PLACE'],['fromPlaceId','PLACE'],['toPlaceId','PLACE']]as const)if(typeof content[fieldPath]==='string'&&content[fieldPath])result.push({fieldPath,kind,id:content[fieldPath] as string});
 if(Array.isArray(content.placeRegions))content.placeRegions.forEach((row,index)=>{if(row&&typeof row==='object'&&typeof (row as {regionId?:unknown}).regionId==='string')result.push({fieldPath:`placeRegions.${index}`,kind:'REGION',id:(row as {regionId:string}).regionId});});
 const fields=(content.elementDefinition as {fields?:Record<string,unknown>}|undefined)?.fields;if(fields)for(const ref of elementReferenceSelections(fields))if(['PLACE','REGION','ROUTE'].includes(ref.kind))result.push({fieldPath:ref.fieldPath,kind:ref.kind as 'PLACE'|'REGION'|'ROUTE',id:ref.id});
 result.push(...setApplicationReferences(content).map(r=>({fieldPath:r.fieldPath,kind:r.referenceKind,id:r.referenceEntityId})));
 return result;
}
export async function retainedCatalogReferences(tx:Prisma.TransactionClient|{catalogVersionReference:Prisma.TransactionClient['catalogVersionReference']},kind:CatalogSourceKind,entityId:string,number:number):Promise<CatalogReferenceInput[]>{
 const rows=await tx.catalogVersionReference.findMany({where:{ownerKind:kind,ownerEntityId:entityId,ownerVersionNumber:number},orderBy:{fieldPath:'asc'}});
 return rows.map(({fieldPath,referenceKind,referenceEntityId,referenceVersionNumber})=>({fieldPath,referenceKind,referenceEntityId,referenceVersionNumber}));
}

export function setApplicationReferences(content:Record<string,unknown>):CatalogReferenceInput[]{
 const parsed=catalogSetDefinitionSchema.safeParse(content.setDefinition);if(!parsed.success)return [];
 return Object.entries(parsed.data.applications??{}).sort(([a],[b])=>a.localeCompare(b)).flatMap(([,app],index)=>(['startPlace','endPlace']as const).flatMap(field=>app[field]?[{fieldPath:`setDefinition.applicationPlaces.${index}.${field}`,referenceKind:'PLACE' as const,referenceEntityId:app[field]!.entityId,referenceVersionNumber:app[field]!.version}]:[]));
}

export function blockMovementReferences(content:Record<string,unknown>):CatalogReferenceInput[]{const time=blockTimeSchema.safeParse(content.blockTime);return time.success?(time.data.movement?.links??[]).map((l,index)=>({fieldPath:`blockTime.movement.links.${index}.estimate.routeId`,referenceKind:'ROUTE' as const,referenceEntityId:l.estimate.routeId,referenceVersionNumber:l.estimate.routeVersion})):[];}
