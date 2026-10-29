import type { CatalogSourceKind, Prisma } from '@prisma/client';
export interface CatalogReferenceInput {fieldPath:string;referenceKind:CatalogSourceKind;referenceEntityId:string;referenceVersionNumber:number;}
export function catalogReferenceDescriptors(content:Record<string,unknown>){
 const result:Array<{fieldPath:string;kind:CatalogSourceKind;id:string}>=[];
 for(const [fieldPath,kind]of[['parentRegionId','REGION'],['defaultPlaceId','PLACE'],['regionId','REGION'],['parentPlaceId','PLACE'],['fromPlaceId','PLACE'],['toPlaceId','PLACE']]as const)if(typeof content[fieldPath]==='string'&&content[fieldPath])result.push({fieldPath,kind,id:content[fieldPath] as string});
 if(Array.isArray(content.placeRegions))content.placeRegions.forEach((row,index)=>{if(row&&typeof row==='object'&&typeof (row as {regionId?:unknown}).regionId==='string')result.push({fieldPath:`placeRegions.${index}`,kind:'REGION',id:(row as {regionId:string}).regionId});});
 return result;
}
export async function retainedCatalogReferences(tx:Prisma.TransactionClient|{catalogVersionReference:Prisma.TransactionClient['catalogVersionReference']},kind:CatalogSourceKind,entityId:string,number:number):Promise<CatalogReferenceInput[]>{
 const rows=await tx.catalogVersionReference.findMany({where:{ownerKind:kind,ownerEntityId:entityId,ownerVersionNumber:number},orderBy:{fieldPath:'asc'}});
 return rows.map(({fieldPath,referenceKind,referenceEntityId,referenceVersionNumber})=>({fieldPath,referenceKind,referenceEntityId,referenceVersionNumber}));
}
