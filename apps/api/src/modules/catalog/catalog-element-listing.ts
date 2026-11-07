import type {CatalogContentVersion,CatalogVersionReference,Prisma} from '@prisma/client';
import {evaluateElementVersion} from './catalog-element-values';
import {catalogPolicy} from './catalog-policy';
import {verifyPinnedPlacementRows} from './catalog-pinned.service';
import {DomainError} from '../../lib/errors';

/** Read-only template usage index. Paths identify occurrences, never just the child ID. */
export async function elementListContext(tx:Prisma.TransactionClient){
 const policy=await catalogPolicy(tx),limit=policy.maxReadNodes;
 const budget=limit*policy.maxDepth,pageSize=Math.min(250,limit);
 let work=0;
 const spend=()=>{
  if(++work>budget)throw new DomainError('LIMIT_EXCEEDED','전체 사용 경로 조회 한도를 초과했습니다.');
 };
 const heads=[];
 for(let offset=0;;offset+=pageSize){
  const page=await tx.catalogContentSource.findMany({
   where:{kind:{in:['ELEMENT','BLOCK','JOURNEY']},currentVersionNumber:{not:null}},
   include:{currentVersion:true},orderBy:[{kind:'asc'},{entityId:'asc'}],take:pageSize,skip:offset,
  });
  for(const head of page){spend();heads.push(head);}
  if(page.length<pageSize)break;
 }
 const latest=new Map(heads.map(h=>[`${h.kind}:${h.entityId}`,h])),cache=new Map<string,Awaited<ReturnType<typeof load>>>();
 async function load(version:CatalogContentVersion){const rows=await tx.catalogVersionPlacement.findMany({where:{ownerKind:version.sourceKind,ownerEntityId:version.sourceEntityId,parentVersionNumber:version.number},include:{fields:{orderBy:{fieldKey:'asc'}},childVersion:true},orderBy:{orderIndex:'asc'},take:limit+1});if(rows.length>limit)throw new DomainError('LIMIT_EXCEEDED','사용 경로 한도를 초과했습니다.');verifyPinnedPlacementRows(version,rows);return rows;}
 const usages:Array<{key:string;ownerKind:string;ownerId:string;ownerName:string;ownerVersion:number;parentKind:string;parentId:string;parentVersion:number;placementId:string;path:string[];pathLabels:string[];elementId:string;version:number;latestVersion:number|null;differentVersion:boolean;hasOverride:boolean;fields:unknown[];content:unknown}> = [];
 const versionKey=(id:string,number:number)=>JSON.stringify([id,number]);
 const elementVersions=new Map<string,CatalogContentVersion>();
 const keepElement=(version:CatalogContentVersion)=>elementVersions.set(versionKey(version.sourceEntityId,version.number),version);
 for(const head of heads){if(head.kind==='ELEMENT')keepElement(head.currentVersion!);}
 const unresolvedOwners=new Map<string,{kind:string;id:string;name:string}>();
 for(const root of heads){
  let visited=0;
  const raw=root.currentVersion!.content as Record<string,unknown>;
  if(root.currentVersion!.schemaVersion===1&&['setItems','placements'].some(key=>Array.isArray(raw[key])&&(raw[key] as unknown[]).length))unresolvedOwners.set(`${root.kind}:${root.entityId}`,{kind:root.kind,id:root.entityId,name:String(raw.name??root.entityId)});
  const visit=async(version:CatalogContentVersion,path:string[],labels:string[],override:boolean,ancestors:Set<string>):Promise<void>=>{
   const {sourceKind:kind,sourceEntityId:id,number}=version;
   if(path.length>policy.maxDepth)throw new DomainError('LIMIT_EXCEEDED','사용 경로 조회 깊이를 초과했습니다.');
   const key=`${kind}:${id}:${number}`;if(ancestors.has(key))throw new DomainError('INTEGRITY_ERROR','사용 경로에 순환이 있습니다.');
   let rows=cache.get(key);if(!rows){rows=await load(version);cache.set(key,rows);}
   if(rows.length>limit)throw new DomainError('LIMIT_EXCEEDED','사용본 조회 한도를 초과했습니다.');
   const next=new Set(ancestors);next.add(key);
   for(const row of rows){
    if(++visited>limit)throw new DomainError('LIMIT_EXCEEDED','한 원본의 사용 경로 조회 한도를 초과했습니다.');
    spend();
    const content=row.childVersion.content as Record<string,unknown>;
    if(row.childVersion.schemaVersion===1&&['setItems','placements'].some(key=>Array.isArray(content[key])&&(content[key] as unknown[]).length))unresolvedOwners.set(`${root.kind}:${root.entityId}`,{kind:root.kind,id:root.entityId,name:String((root.currentVersion!.content as Record<string,unknown>).name??root.entityId)});
    const childPath=[...path,row.placementId],childLabels=[...labels,String(content.name??row.childEntityId)],hasOverride=override||row.fields.some(f=>f.hasOverride);
    if(row.childKind==='ELEMENT'){
     keepElement(row.childVersion);
     const head=latest.get(`ELEMENT:${row.childEntityId}`);
     usages.push({key:JSON.stringify([root.kind,root.entityId,root.currentVersionNumber,childPath]),ownerKind:root.kind,ownerId:root.entityId,ownerName:String((root.currentVersion!.content as Record<string,unknown>).name??root.entityId),ownerVersion:root.currentVersionNumber!,parentKind:kind,parentId:id,parentVersion:number,placementId:row.placementId,path:childPath,pathLabels:childLabels,elementId:row.childEntityId,version:row.childVersionNumber,latestVersion:head?.currentVersionNumber??null,differentVersion:head?.currentVersionNumber!==row.childVersionNumber,hasOverride,fields:row.fields.map(f=>({key:f.fieldKey,hasOverride:f.hasOverride,value:f.hasOverride?f.overrideValue:f.adoptedValue,state:f.adoptionState,adoptedVersion:f.adoptedVersionNumber})),content});
    }
    await visit(row.childVersion,childPath,childLabels,hasOverride,next);
   }
  };
  await visit(root.currentVersion!,[],[],false,new Set());
 }
 const locations=[],valueStates=[];
 const versions=[...elementVersions.values()],references=new Map<string,CatalogVersionReference[]>();
 for(let offset=0;offset<versions.length;offset+=pageSize){
  const pairs=versions.slice(offset,offset+pageSize).map(version=>({ownerEntityId:version.sourceEntityId,ownerVersionNumber:version.number}));
  for(const ref of await tx.catalogVersionReference.findMany({where:{ownerKind:'ELEMENT',OR:pairs}})){
   const key=versionKey(ref.ownerEntityId,ref.ownerVersionNumber);
   if(!references.has(key))references.set(key,[]);
   references.get(key)!.push(ref);
  }
 }
 for(const source of versions){
  const definition=(source.content as {elementDefinition?:unknown}).elementDefinition;
  const refs=references.get(versionKey(source.sourceEntityId,source.number))??[];
  const analysis=await evaluateElementVersion(tx,definition??null,source,refs);
  valueStates.push({elementId:source.sourceEntityId,version:source.number,rows:analysis.rows.map(r=>({key:r.key,state:r.state,amount:r.amount,unit:r.unit,message:r.message}))});
  const content=source.content as {defaultPlaceId?:string;elementDefinition?:{fields?:{startLocation?:{id?:string;mode?:string}}}};
  const position=content.elementDefinition?.fields?.startLocation,id=position?.mode==='FIXED'?position.id:content.defaultPlaceId;
  if(!id)continue;
  const fixedPlace=refs.filter(r=>r.referenceKind==='PLACE'&&r.referenceEntityId===id);
  const ref=fixedPlace.find(r=>r.fieldPath==='elementDefinition.fields.startLocation')??fixedPlace.find(r=>r.fieldPath==='defaultPlaceId');
  const place=ref?await tx.catalogContentVersion.findUnique({where:{sourceKind_sourceEntityId_number:{sourceKind:'PLACE',sourceEntityId:id,number:ref.referenceVersionNumber}}}):null;
  const c=place?.content as {name?:string;country?:string;placeRegions?:Array<{regionId:string}>}|undefined;
  locations.push({elementId:source.sourceEntityId,elementVersion:source.number,placeId:id,name:c?.name??'장소 근거 미확인',country:c?.country??null,regionIds:c?.placeRegions?.map(r=>r.regionId)??[],version:ref?.referenceVersionNumber??null});
 }
 return {scope:'CURRENT_TEMPLATE_HEADS',unresolvedOwners:[...unresolvedOwners.values()],valueStates,usages,locations,heads:heads.map(h=>({kind:h.kind,id:h.entityId,name:(h.currentVersion!.content as Record<string,unknown>).name,version:h.currentVersionNumber,updatedAt:h.updatedAt.toISOString()}))};
}
