import type {Prisma} from '@prisma/client';
import {blockTimeSchema,resolveBlockTime,blockSourceClockLocked,journeyBlockEditsSchema} from '@tour/validation';
import {CatalogPinnedService,effectivePinnedField,type PinnedNode} from './catalog-pinned.service';
import {CatalogPlacementService,catalogPlacementInputSchema} from './catalog-placement.service';
import {hash,canonical} from './catalog-version.service';
import {assertBlockGroupPlaces,assertBlockResourceRoutes} from './catalog-block-groups.service';
import {assertBlockMovements} from './catalog-block-movement.service';
import {DomainError} from '../../lib/errors';
type Tree=Awaited<ReturnType<CatalogPinnedService['resolve']>>;
const fail=(message:string):never=>{throw new DomainError('VALIDATION_FAILED',message);};
export async function applyJourneyEdits(db:Prisma.TransactionClient,tree:Tree,raw:unknown,validate=false,previous?:Tree):Promise<Tree>{
 const edits=journeyBlockEditsSchema.parse(raw);let nodes=[...tree.nodes],issues=[...tree.issues];
 for(const edit of edits){
  const root=nodes.find(n=>n.kind==='BLOCK'&&n.placementPath.length===1&&n.placementId===edit.placementKey);if(!root||root.versionNumber!==edit.baseVersionNumber||root.entityId!==edit.baseEntityId)fail('현재 여정의 고정 블록 배치와 내부 편집 기준이 다릅니다.');
  const prior=(previous??tree).nodes.filter(n=>n.placementPath[0]===edit.placementKey),oldRoot=prior.find(n=>n.placementPath.length===1),oldTime=blockTimeSchema.parse(oldRoot?.content.blockTime??root!.content.blockTime),oldChildren=prior.filter(n=>n.placementPath.length===2),keys=new Set(edit.placements.map(p=>p.clientKey));
  if(keys.size!==edit.placements.length||edit.definition.events.length!==keys.size||edit.definition.events.some(e=>!keys.has(e.placementKey)))fail('블록 내부 실행과 배치를 정확히 연결해주세요.');
  if(validate){
   const removed=oldChildren.filter(n=>!edit.placements.some(p=>p.placementId===n.placementId)).map(n=>n.placementId!);if(removed.some(id=>!edit.removedPlacementIds.includes(id)))fail('블록 내부에서 제외할 배치를 명시적으로 확인해주세요.');
   if(edit.definition.baseDate!==null)fail('여정 원본 내부에는 실제 날짜를 저장하지 않습니다. 사용본의 기준일을 사용해주세요.');
   await assertBlockGroupPlaces(db,edit.definition);await assertBlockResourceRoutes(db,edit.definition);await assertBlockMovements(db,edit.definition,oldTime,undefined,edit.placements);
   if(resolveBlockTime(edit.definition).some(r=>['INVALID','REVIEW_REQUIRED'].includes(r.status)))fail('블록 내부 시각과 고정 실행을 검토해주세요.');
  }
  issues=issues.filter(i=>i.placementPath[0]!==edit.placementKey);
  const locations=[...new Set([...(edit.definition.groups?.locations??[]).flatMap(l=>[l.startPlaceId,l.endPlaceId].filter((id):id is string=>id!==null)),...(edit.definition.groups?.segments??[]).flatMap(s=>s.meetingPlaceId?[s.meetingPlaceId]:[])])];
  const placeReferences:Array<{fieldPath:string;referenceKind:string;referenceEntityId:string;referenceVersionNumber:number;content:Record<string,unknown>;references:unknown[]}>=[];
  for(const id of locations){let fact=edit.placeFacts.find(f=>f.id===id);if(!fact){if(!validate)fail('내부 편집 장소의 고정 근거가 없습니다.');const source=await db.catalogContentSource.findUnique({where:{kind_entityId:{kind:'PLACE',entityId:id}}});if(!source?.currentVersionNumber)fail('선택 장소의 버전을 먼저 기록해주세요.');fact={id,version:source!.currentVersionNumber!};edit.placeFacts.push(fact);}const place=await new CatalogPinnedService(db).resolve('PLACE',id,fact.version);placeReferences.push({fieldPath:'journeyBlockEdit.location.'+id,referenceKind:'PLACE',referenceEntityId:id,referenceVersionNumber:fact.version,content:place.nodes[0]!.content,references:place.nodes[0]!.references});}
  for(const link of edit.connections){const route=await new CatalogPinnedService(db).resolve('ROUTE',link.estimate.routeId,link.estimate.routeVersion);placeReferences.push({fieldPath:'journeyConnection.route.'+link.id,referenceKind:'ROUTE',referenceEntityId:link.estimate.routeId,referenceVersionNumber:link.estimate.routeVersion,content:route.nodes[0]!.content,references:route.nodes[0]!.references});}
  const children:PinnedNode[]=[];
  for(const [index,value] of edit.placements.entries()){
   const item=catalogPlacementInputSchema.parse(value),id=item.placementId??item.clientKey,priorNode=oldChildren.find(n=>n.placementId===item.placementId),changed=priorNode&&(priorNode.entityId!==item.childEntityId||priorNode.versionNumber!==item.childVersionNumber);
   if(item.placementId&&item.placementId!==item.clientKey)fail('내부 배치의 저장 ID와 초안 키를 함께 유지해주세요.');
   if(validate&&item.placementId&&!priorNode)fail('다른 블록 배치의 내부 ID를 재사용할 수 없습니다.');
   const subtree=await new CatalogPinnedService(db).resolve('ELEMENT',item.childEntityId,item.childVersionNumber),locked=subtree.nodes.some(n=>blockSourceClockLocked(n.content)),event=edit.definition.events.find(e=>e.placementKey===item.clientKey)!,priorEvent=oldTime.events.find(e=>e.placementKey===priorNode?.placementId);
   const fields=(await new CatalogPlacementService(db).previewFields(item)).map(effectivePinnedField);
   if(validate){
    if(priorNode&&(changed||hash(canonical(fields))!==hash(canonical(priorNode.fields)))&&!edit.editedPlacementIds.includes(item.placementId!))fail('교체·개별값을 변경한 내부 배치를 확인해주세요.');
    if(!priorNode||changed){const source=await db.catalogContentSource.findUnique({where:{kind_entityId:{kind:'ELEMENT',entityId:item.childEntityId}}});if(source?.usageStatus!=='ACTIVE'||source.draftCompleteness!=='READY')fail('새 내부 배치는 준비된 사용 중 요소를 선택해주세요.');if(locked)fail('새 고정 운행편의 내부 배치는 기준 검토가 필요합니다.');}
    if(priorEvent&&priorEvent.executionId!==event.executionId)fail('같은 내부 배치의 실행 ID는 유지해주세요.');
    if(locked&&priorEvent&&(hash(canonical({start:priorEvent.start,end:priorEvent.end,durationMinutes:priorEvent.durationMinutes}))!==hash(canonical({start:event.start,end:event.end,durationMinutes:event.durationMinutes}))||oldTime.timezone!==edit.definition.timezone))fail('고정 운행시각을 내부 사용값으로 덮어쓸 수 없습니다.');
    if(changed&&prior.filter(n=>n.placementPath[1]===priorNode!.placementId).some(n=>blockSourceClockLocked(n.content)))fail('고정 운행편 교체 전 기준을 검토해주세요.');
   }
   const result=resolveBlockTime(edit.definition).find(e=>e.placementKey===item.clientKey)!,offset=result.startDay===null?item.dayOffset:result.startDay-1;
   item.dayOffset=offset;value.dayOffset=offset;value.placementId=id;
   const path=[edit.placementKey,id];
   for(const child of subtree.nodes){const localPath=[...path,...child.placementPath],parent=child.placementPath.length?localPath.slice(0,-1):[edit.placementKey];children.push({...child,nodeKey:JSON.stringify([tree.entityId,localPath]),parentNodeKey:JSON.stringify([tree.entityId,parent]),placementPath:localPath,placementId:child.placementPath.length?child.placementId:id,role:child.placementPath.length?child.role:'BLOCK_ELEMENT',orderIndex:child.placementPath.length?child.orderIndex:index,dayOffset:child.placementPath.length?child.dayOffset:offset,absoluteDayOffset:root!.absoluteDayOffset+offset+child.absoluteDayOffset,fields:child.placementPath.length?child.fields:fields});}
   issues.push(...fields.filter(f=>f.state==='UNRESOLVED').map(f=>({code:'UNRESOLVED_FIELD',message:'내부 배치의 적용값이 미정입니다.',placementPath:path,fieldPath:f.fieldKey})));
   issues.push(...subtree.issues.map(i=>({...i,placementPath:[...path,...i.placementPath]})));
  }
  nodes=nodes.filter(n=>n.placementPath[0]!==edit.placementKey||n.placementPath.length===1).map(n=>n===root?{...n,content:{...n.content,name:edit.name,dayCount:edit.definition.dayCount,blockTime:edit.definition,journeyLocal:true,journeyConnections:edit.connections},dayCount:edit.definition.dayCount,references:[...n.references,...placeReferences],contentHash:hash(canonical({base:n.contentHash,edit}))}:n);nodes.push(...children);
 }
 if(nodes.length>2000)fail('여정 내부 편집 조회 범위를 초과했습니다.');
 nodes=nodes.map(n=>!n.placementPath.length?{...n,content:{...n.content,journeyBlockEdits:edits}}:n);
 return {...tree,nodes,issues,complete:issues.length===0};
}

/** Materialize a root-use draft without inserting any shared source or placement row. */
export async function journeyDraftTree(db:Prisma.TransactionClient,journeyId:string,version:number,raw:unknown,previousTree?:Tree):Promise<{tree:Tree;draft:Record<string,unknown>}>{
 const {previewJourneyTime}=await import('./catalog-journey-time.service');
 const {data,report}=await previewJourneyTime(db,{...(raw as object),kind:'JOURNEY',entityId:journeyId,expectedVersionNumber:version,reason:'사용본 내부 배치 검증'},{pinned:true,previousTree});if(report.errors.length)fail(report.errors.join(' · '));
 const original=await new CatalogPinnedService(db).resolve('JOURNEY',journeyId,version),root=original.nodes[0]!,nodes:PinnedNode[]=[{...root,content:{...root.content,name:data.name,dayCount:data.dayCount,nightCount:data.nightCount,journeyAnalysis:data.analysis}}],issues:Tree['issues']=[];
 const aliases=new Map<string,string>();
 for(const p of data.placements){const id=p.placementId??p.clientKey;aliases.set(p.clientKey,id);if(p.placementId)aliases.set(p.placementId,id);const offset=report.rows.find(r=>r.key===p.clientKey)!.dayOffset,sub=await new CatalogPinnedService(db).resolve('BLOCK',p.childEntityId,p.childVersionNumber),fields=(await new CatalogPlacementService(db).previewFields(p)).map(effectivePinnedField);
  for(const child of sub.nodes){const path=[id,...child.placementPath];nodes.push({...child,nodeKey:JSON.stringify([journeyId,path]),parentNodeKey:JSON.stringify([journeyId,path.slice(0,-1)]),placementPath:path,placementId:child.placementPath.length?child.placementId:id,role:child.placementPath.length?child.role:'JOURNEY_BLOCK',orderIndex:child.placementPath.length?child.orderIndex:data.placements.indexOf(p),dayOffset:child.placementPath.length?child.dayOffset:offset,absoluteDayOffset:offset+child.absoluteDayOffset,fields:child.placementPath.length?child.fields:fields});}
  issues.push(...sub.issues.map(i=>({...i,placementPath:[id,...i.placementPath]})));
 }
 for(const edit of data.blockEdits??[])edit.connections=edit.connections.map(l=>({...l,fromPath:[aliases.get(l.fromPath[0])??l.fromPath[0],l.fromPath[1]],toPath:[aliases.get(l.toPath[0])??l.toPath[0],l.toPath[1]]}));
 const analysis=data.analysis?{...data.analysis,customer:data.analysis.customer.map(c=>({...c,path:[aliases.get(c.path[0]!)??c.path[0]!,...c.path.slice(1)]})),commonCosts:data.analysis.commonCosts.map(c=>({...c,rows:c.rows.map(r=>({...r,path:[aliases.get(r.path[0]!)??r.path[0]!,...r.path.slice(1)]}))}))}:undefined;
 const definition={...data.definition,entries:data.definition.entries.map(e=>({...e,placementKey:aliases.get(e.placementKey)!,anchorKey:e.anchorKey?aliases.get(e.anchorKey)!:null}))},edits=(data.blockEdits??[]).map(e=>({...e,placementKey:aliases.get(e.placementKey)??e.placementKey}));nodes[0]!.content={...nodes[0]!.content,journeyTime:definition,journeyBlockEdits:edits,journeyAnalysis:analysis};
 let tree=await applyJourneyEdits(db,{...original,nodes,issues,complete:issues.length===0},edits);if(root.content.usageReferenceEdits){const {applyAdoptionReferences}=await import('./catalog-adoption-branches');tree=await applyAdoptionReferences(db,tree,root.content.usageReferenceEdits);}if(root.content.usageFieldEdits){const {applyUsageFieldEdits}=await import('./catalog-adoption-tree');tree=await applyUsageFieldEdits(db,tree,root.content.usageFieldEdits);}
 for(const path of [...(analysis?.customer.map(c=>c.path)??[]),...(analysis?.commonCosts.flatMap(c=>c.rows.map(r=>r.path))??[])])if(!tree.nodes.some(n=>JSON.stringify(n.placementPath)===JSON.stringify(path)))fail('여정 계산·문구가 현재 구성에 없는 경로를 참조합니다.');
 const {kind:_kind,entityId:_id,expectedVersionNumber:_number,reason:_reason,...draft}=data;
 return {tree,draft:{...draft,analysis,definition,blockEdits:edits,placements:data.placements.map(p=>({...p,clientKey:aliases.get(p.clientKey)!,placementId:aliases.get(p.clientKey)!,dayOffset:report.rows.find(r=>r.key===p.clientKey)!.dayOffset}))}};
}
