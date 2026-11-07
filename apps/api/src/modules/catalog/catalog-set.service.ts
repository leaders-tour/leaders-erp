import {randomUUID} from 'node:crypto';
import type {Prisma} from '@prisma/client';
import {z} from 'zod';
import {catalogSetDefinitionSchema,setPathKey,calculateSet,effectiveSetApplications,type CatalogSetApplication} from '@tour/validation';
import {DomainError,createValidationError} from '../../lib/errors';
import {CatalogService} from './catalog.service';
import {CatalogVersionService,canonical,hash} from './catalog-version.service';
import {CatalogPlacementService,catalogPlacementInputSchema} from './catalog-placement.service';
import {CatalogPinnedService,pinnedPlacementInput} from './catalog-pinned.service';
import {retainedCatalogReferences,setApplicationReferences} from './catalog-reference';
const schema=z.object({kind:z.literal('ELEMENT'),entityId:z.string().min(1).max(191).nullable(),expectedVersionNumber:z.number().int().positive().nullable(),name:z.string().trim().min(1).max(120),customerText:z.string().max(2000).nullable(),definition:catalogSetDefinitionSchema,placements:z.array(catalogPlacementInputSchema).max(200),reason:z.string().trim().min(1).max(500),group:z.object({name:z.string().trim().min(1).max(120),keys:z.array(z.string()).min(2).max(200)}).strict().optional()}).strict();
export async function saveElementSet(tx:Prisma.TransactionClient,payload:unknown,applyValues=false, draftSelections:Array<{childEntityId:string;childVersionNumber:number}>=[]){
 const parsed=schema.safeParse(payload);if(!parsed.success)throw createValidationError('세트의 이름·권역·구성·기준 버전을 확인해주세요.',parsed.error);
 const input=parsed.data;
 if(input.placements.some(p=>p.role!=='SET_MEMBER'||p.childKind!=='ELEMENT'||p.dayOffset!==0||p.fromKey!==null||p.toKey!==null))throw new DomainError('VALIDATION_FAILED','일정요소 세트에는 같은 레이어의 요소·세트만 넣을 수 있습니다.');
 let source=input.entityId?await new CatalogVersionService(tx).getSource('ELEMENT',input.entityId):null;
 if(input.entityId&&(!source?.currentVersion||source.currentVersionNumber!==input.expectedVersionNumber)||!input.entityId&&input.expectedVersionNumber!==null)throw new DomainError('CONFLICT','세트 기준 버전이 바뀌었습니다. 초안을 유지하고 다시 비교해주세요.');
 const content=(source?.currentVersion?.content??{}) as Record<string,unknown>;
 if(content.setDefinition!==undefined&&!catalogSetDefinitionSchema.safeParse(content.setDefinition).success)throw new DomainError('REVIEW_REQUIRED','기존 세트 기본정보의 형식을 먼저 확인해주세요. 지원하지 않는 항목을 새 양식으로 덮어쓰지 않습니다.');
 if(source&&content.composition!=='SET')throw new DomainError('VALIDATION_FAILED','단일 요소를 구성 추가로 세트로 바꿀 수 없습니다. 새 세트를 명시적으로 등록해주세요.');
 if(source?.currentVersion?.schemaVersion===1&&Array.isArray(content.setItems)&&content.setItems.length)throw new DomainError('REVIEW_REQUIRED','기존 세트의 기준 구성을 먼저 검토·이관해주세요.');
 if(source)await new CatalogPinnedService(tx).resolve('ELEMENT',source.entityId,source.currentVersionNumber!);
 const old=source?await tx.catalogVersionPlacement.findMany({where:{ownerKind:'ELEMENT',ownerEntityId:source.entityId,parentVersionNumber:source.currentVersionNumber!},include:{fields:{orderBy:{fieldKey:'asc'}}},orderBy:{orderIndex:'asc'}}):[];
 const inputs=pinnedPlacementInput(old);
 for(const item of input.placements){
  const prior=inputs.find(p=>p.placementId===item.placementId&&item.placementId!==null);
  if(item.placementId&&!prior)throw new DomainError('VALIDATION_FAILED','현재 세트에 없는 배치 ID입니다. 새 구성은 새 배치로 추가해주세요.');
  if(prior&&(prior.childEntityId!==item.childEntityId||prior.childVersionNumber!==item.childVersionNumber))throw new DomainError('VALIDATION_FAILED','교체는 새 배치로 추가하고 이전 배치를 제외해야 합니다. 고정 버전을 조용히 바꾸지 않습니다.');
  if(hash(canonical(item.fields))!==hash(canonical(prior?.fields??[])))throw new DomainError('VALIDATION_FAILED','구성 편집에서 기존 개별값을 변경할 수 없습니다. 배치별 값 편집에서 별도로 확인해주세요.');
 }
 // Application paths start with this draft's client key and continue with pinned descendant IDs.
 const applications:Record<string,CatalogSetApplication>={};
 const actualIds=new Map<string,string>();
 const trees=new Map<string,Awaited<ReturnType<CatalogPinnedService['resolve']>>>();
 for(const item of input.placements){
  const tree=await new CatalogPinnedService(tx).resolve('ELEMENT',item.childEntityId,item.childVersionNumber);trees.set(item.clientKey,tree);
  const prior=inputs.find(p=>p.placementId===item.placementId&&item.placementId!==null);
  if(!prior){const child=await tx.catalogContentSource.findUnique({where:{kind_entityId:{kind:'ELEMENT',entityId:item.childEntityId}}});if(!draftSelections.some(s=>s.childEntityId===item.childEntityId&&s.childVersionNumber===item.childVersionNumber)&&(child?.usageStatus!=='ACTIVE'||child.draftCompleteness!=='READY'))throw new DomainError('VALIDATION_FAILED','새 구성에는 사용 준비된 원본만 선택할 수 있습니다.');}
  actualIds.set(item.clientKey,item.placementId??randomUUID());
 }
 for(const [key,value]of Object.entries(input.definition.applications??{})){
  let path:string[];try{path=z.array(z.string().min(1).max(191)).min(1).max(20).parse(JSON.parse(key));}catch{throw new DomainError('VALIDATION_FAILED','적용값의 배치 경로가 올바르지 않습니다.');}
  const tree=trees.get(path[0]!);const node=tree?.nodes.find(n=>setPathKey(n.placementPath)===setPathKey(path.slice(1)));
  if(!node)throw new DomainError('VALIDATION_FAILED','현재 부모의 고정 배치 경로에 없는 적용값입니다.');
  if(node.content.composition==='SET'&&(Object.hasOwn(value,'duration')||Object.hasOwn(value,'cost')||value.resetFields?.includes('duration')||value.resetFields?.includes('cost')||value.executionKey||value.sharedCostKey))throw new DomainError('VALIDATION_FAILED','세트 시간·원가는 하위 구성을 기준으로 계산합니다. 단일 구성의 값을 조정해주세요.');
  for(const field of ['startPlace','endPlace']as const){const place=value[field];if(!place)continue;const placeSource=await tx.catalogContentSource.findUnique({where:{kind_entityId:{kind:'PLACE',entityId:place.entityId}}});const priorDefinition=catalogSetDefinitionSchema.safeParse(content.setDefinition),previousPlace=priorDefinition.success?priorDefinition.data.applications?.[setPathKey([actualIds.get(path[0]!)!,...path.slice(1)])]?.[field]:null,retainedPlace=previousPlace?.entityId===place.entityId&&previousPlace?.version===place.version;if(placeSource?.usageStatus!=='ACTIVE'&&!retainedPlace)throw new DomainError('VALIDATION_FAILED','사용 중지된 장소를 새 적용값으로 선택할 수 없습니다.');const version=await tx.catalogContentVersion.findUnique({where:{sourceKind_sourceEntityId_number:{sourceKind:'PLACE',sourceEntityId:place.entityId,number:place.version}}});if(!version)throw new DomainError('VALIDATION_FAILED','적용 장소의 고정 버전이 없습니다.');}
  applications[setPathKey([actualIds.get(path[0]!)!,...path.slice(1)])]=value;
 }
 const priorApps=(content.setDefinition as {applications?:unknown}|undefined)?.applications??{};
 if(!applyValues&&(input.group||hash(canonical(applications))!==hash(canonical(priorApps))))throw new DomainError('VALIDATION_FAILED','배치별 값·묶기는 적용값 저장 명령으로 확인해주세요.');
 let placements=input.placements.map(item=>({...item,placementId:actualIds.get(item.clientKey)!}));
 let grouped:{id:string;number:number}|null=null;
 if(input.group){
  const keys=new Set(input.group.keys),indexes=placements.flatMap((p,i)=>keys.has(p.clientKey)?[i]:[]);
  if(keys.size!==input.group.keys.length||indexes.length!==keys.size||indexes.at(-1)!-indexes[0]!+1!==indexes.length)throw new DomainError('VALIDATION_FAILED','서로 이어진 구성 2개 이상을 선택해주세요. 떨어진 항목 사이의 구성을 임의로 재정렬하지 않습니다.');
  const selected=placements.filter(p=>keys.has(p.clientKey));
  // Parallel/shared identities crossing the boundary would change elapsed semantics: reject rather than guess.
  const selectedIds=new Set(selected.map(p=>p.placementId));
  for(const field of ['parallelKey','executionKey','sharedCostKey']as const){const inside=new Set(Object.entries(applications).filter(([k])=>selectedIds.has(JSON.parse(k)[0])).map(([,a])=>a[field]).filter(Boolean));if(Object.entries(applications).some(([k,a])=>!selectedIds.has(JSON.parse(k)[0])&&a[field]&&inside.has(a[field])))throw new DomainError('REVIEW_REQUIRED','묶기 경계를 가로지르는 동시 진행·동일 실행·공통 비용 관계를 먼저 확인해주세요.');}
  const row=await new CatalogService(tx).createElement({name:input.group.name,kind:'MIXED',composition:'SET',status:'INACTIVE',customerText:null});
  const childSource=await new CatalogVersionService(tx).capture({kind:'ELEMENT',entityId:row.id,expectedVersionNumber:null,reason:input.reason});
  const childApps:Record<string,CatalogSetApplication>={},childRows=selected.map(p=>({...p,placementId:randomUUID()}));
  for(const [i,p]of selected.entries())for(const [k,a]of Object.entries(applications)){const path=JSON.parse(k)as string[];if(path[0]===p.placementId){childApps[setPathKey([childRows[i]!.placementId,...path.slice(1)])]=a;delete applications[k];}}
  for(const p of childRows)await tx.catalogPlacementIdentity.create({data:{id:p.placementId,ownerKind:'ELEMENT',ownerEntityId:row.id,role:'SET_MEMBER'}});
  const child=await new CatalogPlacementService(tx).write({kind:'ELEMENT',entityId:row.id,expectedVersionNumber:childSource!.currentVersionNumber!,placements:childRows,reason:input.reason},{setDefinition:{schemaVersion:1,participation:'INHERIT',regionMode:'DEFERRED',regionId:null,applications:childApps}},'ELEMENT_SET_GROUP_CREATED',setApplicationReferences({setDefinition:{schemaVersion:1,participation:'INHERIT',regionMode:'DEFERRED',regionId:null,applications:childApps}}),selected);
  grouped={id:row.id,number:child!.currentVersionNumber!};
  const replacement={...selected[0]!,clientKey:randomUUID(),placementId:randomUUID(),childEntityId:row.id,childVersionNumber:grouped.number,fields:[]};
  placements=[...placements.slice(0,indexes[0]),replacement,...placements.slice(indexes.at(-1)!+1)];
 }
 const refs=source?await retainedCatalogReferences(tx,'ELEMENT',source.entityId,source.currentVersionNumber!):[];
 const regionPath='setDefinition.regionId',retained=refs.filter(r=>r.fieldPath!==regionPath&&!r.fieldPath.startsWith('setDefinition.applicationPlaces.'));
 if(input.definition.regionId){
  const prior=refs.find(r=>r.fieldPath===regionPath&&r.referenceKind==='REGION'&&r.referenceEntityId===input.definition.regionId);
  if(prior)retained.push(prior);else{
   const region=await tx.catalogContentSource.findUnique({where:{kind_entityId:{kind:'REGION',entityId:input.definition.regionId}},include:{currentVersion:true}});
   if(region?.usageStatus!=='ACTIVE'||!region.currentVersion)throw new DomainError('VALIDATION_FAILED','기준 버전이 있는 사용 중 권역을 선택해주세요.');
   retained.push({fieldPath:regionPath,referenceKind:'REGION',referenceEntityId:region.entityId,referenceVersionNumber:region.currentVersion.number});
  }
 }
 if(!source){
  const row=await new CatalogService(tx).createElement({name:input.name,kind:'MIXED',composition:'SET',status:'INACTIVE',customerText:input.customerText});
  source=await new CatalogVersionService(tx).capture({kind:'ELEMENT',entityId:row.id,expectedVersionNumber:null,reason:input.reason});
 }
 for(const item of placements)if(!inputs.some(p=>p.placementId===item.placementId))await tx.catalogPlacementIdentity.create({data:{id:item.placementId,ownerKind:'ELEMENT',ownerEntityId:source!.entityId,role:'SET_MEMBER'}});
 retained.push(...setApplicationReferences({setDefinition:{...input.definition,applications}}));
 const result=await new CatalogPlacementService(tx).write({kind:'ELEMENT',entityId:source!.entityId,expectedVersionNumber:source!.currentVersionNumber!,reason:input.reason,placements},{name:input.name,customerText:input.customerText,setDefinition:{...input.definition,applications}},applyValues?'ELEMENT_SET_VALUES_SAVED':'ELEMENT_SET_SAVED',retained,[...draftSelections,...(grouped?[{childEntityId:grouped.id,childVersionNumber:grouped.number}]:[])]);
 return {...result,...(grouped?{groupedEntityId:grouped.id}: {})};
}
export async function assertElementSetReady(tx:Prisma.TransactionClient,entityId:string,number:number,content:Record<string,unknown>){
 if(!catalogSetDefinitionSchema.safeParse(content.setDefinition).success)throw new DomainError('VALIDATION_FAILED','세트의 기본정보를 먼저 확인·저장해주세요.');
 const tree=await new CatalogPinnedService(tx).resolve('ELEMENT',entityId,number);
 const nodes=tree.nodes.map(n=>({path:n.placementPath,content:n.content,fields:n.fields})),calculation=calculateSet(nodes.filter(n=>n.path.length),effectiveSetApplications(nodes,{}));
 if(tree.nodes.length<2||!tree.complete||calculation.minutes===null||calculation.leaves===0||calculation.issues.length>0)throw new DomainError('VALIDATION_FAILED','구성을 1개 이상 추가하고 고정 참조·미정 적용값을 확인해주세요.');
}
