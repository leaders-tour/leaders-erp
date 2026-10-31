import type {Prisma} from '@prisma/client';
import {elementValueAnalysis} from './catalog-element-values';
import {catalogPolicy} from './catalog-policy';
import {verifyPinnedPlacementRows} from './catalog-pinned.service';
import {DomainError} from '../../lib/errors';

/** Read-only template usage index. Paths identify occurrences, never just the child ID. */
export async function elementListContext(tx:Prisma.TransactionClient){
 const policy=await catalogPolicy(tx),limit=policy.maxReadNodes;
 const heads=await tx.catalogContentSource.findMany({where:{kind:{in:['ELEMENT','BLOCK','JOURNEY']},currentVersionNumber:{not:null}},include:{currentVersion:true},orderBy:[{kind:'asc'},{entityId:'asc'}],take:limit+1});
 if(heads.length>limit)throw new DomainError('LIMIT_EXCEEDED','목록 조회 한도를 초과했습니다. 전체 자료를 생략하지 않고 중단했습니다.');
 const latest=new Map(heads.map(h=>[`${h.kind}:${h.entityId}`,h])),cache=new Map<string,Awaited<ReturnType<typeof load>>>();
 async function load(kind:'ELEMENT'|'BLOCK'|'JOURNEY'|'ROUTE'|'PLACE'|'REGION',id:string,number:number){const version=await tx.catalogContentVersion.findUniqueOrThrow({where:{sourceKind_sourceEntityId_number:{sourceKind:kind,sourceEntityId:id,number}}});const rows=await tx.catalogVersionPlacement.findMany({where:{ownerKind:kind,ownerEntityId:id,parentVersionNumber:number},include:{fields:{orderBy:{fieldKey:'asc'}},childVersion:true},orderBy:{orderIndex:'asc'},take:limit+1});if(rows.length>limit)throw new DomainError('LIMIT_EXCEEDED','사용 경로 한도를 초과했습니다.');verifyPinnedPlacementRows(version,rows);return rows;}
 const usages:Array<{key:string;ownerKind:string;ownerId:string;ownerName:string;ownerVersion:number;parentKind:string;parentId:string;parentVersion:number;placementId:string;path:string[];pathLabels:string[];elementId:string;version:number;latestVersion:number|null;differentVersion:boolean;hasOverride:boolean;fields:unknown[];content:unknown}> = [];
 const unresolvedOwners=new Map<string,{kind:string;id:string;name:string}>();
 let visited=0;
 for(const root of heads){
  const raw=root.currentVersion!.content as Record<string,unknown>;
  if(root.currentVersion!.schemaVersion===1&&['setItems','placements'].some(key=>Array.isArray(raw[key])&&(raw[key] as unknown[]).length))unresolvedOwners.set(`${root.kind}:${root.entityId}`,{kind:root.kind,id:root.entityId,name:String(raw.name??root.entityId)});
  const visit=async(kind:typeof root.kind,id:string,number:number,path:string[],labels:string[],override:boolean,ancestors:Set<string>):Promise<void>=>{
   if(path.length>policy.maxDepth)throw new DomainError('LIMIT_EXCEEDED','사용 경로 조회 깊이를 초과했습니다.');
   const key=`${kind}:${id}:${number}`;if(ancestors.has(key))throw new DomainError('INTEGRITY_ERROR','사용 경로에 순환이 있습니다.');
   let rows=cache.get(key);if(!rows){rows=await load(kind,id,number);cache.set(key,rows);}
   if(rows.length>limit)throw new DomainError('LIMIT_EXCEEDED','사용본 조회 한도를 초과했습니다.');
   const next=new Set(ancestors);next.add(key);
   for(const row of rows){
    if(++visited>limit)throw new DomainError('LIMIT_EXCEEDED','사용 경로 조회 한도를 초과했습니다. 일부 결과로 표시하지 않습니다.');
    const content=row.childVersion.content as Record<string,unknown>;
    if(row.childVersion.schemaVersion===1&&['setItems','placements'].some(key=>Array.isArray(content[key])&&(content[key] as unknown[]).length))unresolvedOwners.set(`${root.kind}:${root.entityId}`,{kind:root.kind,id:root.entityId,name:String((root.currentVersion!.content as Record<string,unknown>).name??root.entityId)});
    const childPath=[...path,row.placementId],childLabels=[...labels,String(content.name??row.childEntityId)],hasOverride=override||row.fields.some(f=>f.hasOverride);
    if(row.childKind==='ELEMENT'){
     const head=latest.get(`ELEMENT:${row.childEntityId}`);
     usages.push({key:JSON.stringify([root.kind,root.entityId,root.currentVersionNumber,childPath]),ownerKind:root.kind,ownerId:root.entityId,ownerName:String((root.currentVersion!.content as Record<string,unknown>).name??root.entityId),ownerVersion:root.currentVersionNumber!,parentKind:kind,parentId:id,parentVersion:number,placementId:row.placementId,path:childPath,pathLabels:childLabels,elementId:row.childEntityId,version:row.childVersionNumber,latestVersion:head?.currentVersionNumber??null,differentVersion:head?.currentVersionNumber!==row.childVersionNumber,hasOverride,fields:row.fields.map(f=>({key:f.fieldKey,hasOverride:f.hasOverride,value:f.hasOverride?f.overrideValue:f.adoptedValue,state:f.adoptionState,adoptedVersion:f.adoptedVersionNumber})),content});
    }
    await visit(row.childKind,row.childEntityId,row.childVersionNumber,childPath,childLabels,hasOverride,next);
   }
  };
  await visit(root.kind,root.entityId,root.currentVersionNumber!,[],[],false,new Set());
 }
 const locations=[],valueStates=[];
 const elementVersions=new Map(heads.filter(h=>h.kind==='ELEMENT').map(h=>[`${h.entityId}:${h.currentVersionNumber}`,{entityId:h.entityId,number:h.currentVersionNumber!,content:h.currentVersion!.content}]));
 for(const use of usages)elementVersions.set(`${use.elementId}:${use.version}`,{entityId:use.elementId,number:use.version,content:use.content as Prisma.JsonValue});
 for(const source of elementVersions.values()){
  const definition=(source.content as {elementDefinition?:unknown}).elementDefinition;
  const analysis=await elementValueAnalysis(tx,{entityId:source.entityId,expectedVersionNumber:source.number,definition:definition??null},{pinned:true});
  valueStates.push({elementId:source.entityId,version:source.number,rows:analysis.rows.map(r=>({key:r.key,state:r.state,amount:r.amount,unit:r.unit,message:r.message}))});
  const content=source.content as {defaultPlaceId?:string;elementDefinition?:{fields?:{startLocation?:{id?:string;mode?:string}}}};
  const position=content.elementDefinition?.fields?.startLocation,id=position?.mode==='FIXED'?position.id:content.defaultPlaceId;
  if(!id)continue;
  const refs=await tx.catalogVersionReference.findMany({where:{ownerKind:'ELEMENT',ownerEntityId:source.entityId,ownerVersionNumber:source.number,referenceKind:'PLACE',referenceEntityId:id}});
  const ref=refs.find(r=>r.fieldPath==='elementDefinition.fields.startLocation')??refs.find(r=>r.fieldPath==='defaultPlaceId');
  const place=ref?await tx.catalogContentVersion.findUnique({where:{sourceKind_sourceEntityId_number:{sourceKind:'PLACE',sourceEntityId:id,number:ref.referenceVersionNumber}}}):null;
  const c=place?.content as {name?:string;country?:string;placeRegions?:Array<{regionId:string}>}|undefined;
  locations.push({elementId:source.entityId,elementVersion:source.number,placeId:id,name:c?.name??'장소 근거 미확인',country:c?.country??null,regionIds:c?.placeRegions?.map(r=>r.regionId)??[],version:ref?.referenceVersionNumber??null});
 }
 return {scope:'CURRENT_TEMPLATE_HEADS',unresolvedOwners:[...unresolvedOwners.values()],valueStates,usages,locations,heads:heads.map(h=>({kind:h.kind,id:h.entityId,name:(h.currentVersion!.content as Record<string,unknown>).name,version:h.currentVersionNumber,updatedAt:h.updatedAt.toISOString()}))};
}
