import {blockTimeSchema,resolveBlockTime} from '@tour/validation';
import type {ElementUsageRow,ElementListContext} from './element-list';
import type {BlockListRow} from './block-list';
export function blockLocationSummary(row:BlockListRow,context:ElementListContext|null,placeNames:Map<string,string>){
 const parsed=blockTimeSchema.safeParse(row.content.blockTime);
 if(!parsed.success)return {start:typeof row.content.fromLabel==='string'?row.content.fromLabel:'장소 확인 필요',end:typeof row.content.toLabel==='string'?row.content.toLabel:'장소 확인 필요',note:'이전 자료의 요약'};
 const d=parsed.data,rows=resolveBlockTime(d),locations=d.groups?.locations??[];
 if(!rows.length)return {start:'활동 없음',end:'활동 없음',note:''};
 if(rows.some(r=>r.start===null||r.end===null||r.status!=='RESOLVED'))return {start:'시작·종료 순서 확인 필요',end:locations.length?`장소 연결 ${locations.length}개 활동`:'장소 확인 필요',note:'시각 미정 활동 포함'};
 const first=Math.min(...rows.map(r=>r.start!)),last=Math.max(...rows.map(r=>r.end!));
 const usages=context?.usages.filter(u=>u.ownerKind==='BLOCK'&&u.ownerId===row.id&&u.ownerVersion===row.source?.currentVersionNumber)??[];
 function label(r:typeof rows[number],edge:'start'|'end'){
  const own=locations.find(l=>l.executionId===r.executionId);if(own){const id=edge==='start'?own.startPlaceId:own.endPlaceId;return id?{id,label:placeNames.get(id)??'연결 장소 조회 필요'}:{id:'unknown',label:'장소 미정'};}
  const use=usages.find(u=>u.path.length===1&&u.path[0]===r.placementKey);if(!use)return {id:'unknown',label:context?'장소 확인 필요':'장소 근거 조회 중'};
  const content=use.content as {defaultPlaceId?:string;elementDefinition?:{type?:string;fields?:Record<string,unknown>}},fields=content.elementDefinition?.fields??{};
  const position=(fields[edge==='start'?'startLocation':'endLocation']??(edge==='end'&&content.elementDefinition?.type!=='MOVEMENT'?fields.startLocation:undefined)) as {mode?:string;id?:string}|undefined;
  if(position?.mode&&position.mode!=='FIXED')return {id:position.mode,label:position.mode==='DEFERRED'?'일정에 넣을 때 결정':'연결 규칙 사용'};
  const id=position?.id??content.defaultPlaceId,fact=context?.locations.find(l=>l.elementId===use.elementId&&l.elementVersion===use.version&&l.placeId===id);
  return {id:id??'unknown',label:fact?.name??(id?placeNames.get(id)??'연결 장소 조회 필요':'장소 확인 필요')};
 }
 function edgeLabel(items:typeof rows,edge:'start'|'end'){const places=items.map(r=>label(r,edge));return new Set(places.map(p=>p.id)).size>1?'동시 활동·조별로 다름':places[0]?.label??'장소 확인 필요';}
 return {start:edgeLabel(rows.filter(r=>r.start===first),'start'),end:edgeLabel(rows.filter(r=>r.end===last),'end'),note:'현재 버전의 첫 시작·마지막 종료'};
}
export function matchesBlockActivity(row:BlockListRow,usages:ElementUsageRow[],id:string,scope:'ALL'|'DIRECT'|'NESTED'){
 return !id||usages.some(u=>u.ownerKind==='BLOCK'&&u.ownerId===row.id&&u.ownerVersion===row.source?.currentVersionNumber&&u.elementId===id&&(scope==='ALL'||(scope==='DIRECT'?u.path.length===1:u.path.length>1)));
}
