import {blockTimeSchema,resolveBlockTime,blockCivilMinute,blockInstantAtMinute,blockDayIsRegular,type BlockTime,type BlockTimeEvent,type BlockTimePoint} from './catalog-block-time';
export const BLOCK_SNAP_STEPS=[1,5,10,15,30] as const;
export type BlockDragKind='MOVE'|'START'|'END';
const point=(minute:number):BlockTimePoint=>({mode:'FIXED',day:Math.floor(minute/1440)+1,minute:((minute%1440)+1440)%1440});
export function retainBlockTiming(event:BlockTimeEvent):BlockTimeEvent['previousTiming']{return event.previousTiming??{start:event.start,end:event.end,durationMinutes:event.durationMinutes};}
export function changeBlockTimeByDrag(definition:BlockTime,id:string,day:number,minute:number,kind:BlockDragKind,step:number=15,locked=false):BlockTime{
 if(locked)throw Error('운행편의 고정 시각은 이동·늘이기로 변경할 수 없습니다. 기준 원본을 검토해주세요.');
 if(!BLOCK_SNAP_STEPS.includes(step as 1)||!Number.isFinite(minute)||!Number.isInteger(day)||day<1||day>definition.dayCount)throw Error('드래그 날짜·맞춤 간격을 확인해주세요.');
 if(!blockDayIsRegular(definition,day))throw Error('시간대 전환일은 시간바 대신 정확한 시각 입력으로 확인해주세요.');
 const event=definition.events.find(e=>e.executionId===id),row=resolveBlockTime(definition).find(e=>e.executionId===id);if(!event||!row)throw Error('현재 블록에 없는 실행입니다.');
 const civil=(day-1)*1440+Math.round(minute/step)*step,instant=blockInstantAtMinute(definition,civil);
 let next:BlockTimeEvent;
 if(kind==='MOVE'){
  if(row.durationMinutes===null||row.status==='INVALID'||row.status==='REVIEW_REQUIRED')throw Error('소요시간을 확인한 뒤 이동해주세요.');
  next={...event,start:point(civil),end:{mode:'UNSET'},durationMinutes:row.durationMinutes,previousTiming:retainBlockTiming(event)};
 }else{
  if(row.start===null||row.end===null)throw Error('시작·종료를 확인한 뒤 끝점을 조정해주세요.');
  const start=kind==='START'?instant:row.start,end=kind==='END'?instant:row.end;
  if(end<start)throw Error('끝점을 반대편 시각보다 넘겨 이동할 수 없습니다.');
  const startCivil=kind==='START'?civil:blockCivilMinute(definition,start),endCivil=kind==='END'?civil:blockCivilMinute(definition,end);
  next={...event,start:point(startCivil),end:point(endCivil),durationMinutes:end-start,previousTiming:retainBlockTiming(event)};
 }
 const result={...definition,events:definition.events.map(e=>e.executionId===id?next:e)},parsed=blockTimeSchema.safeParse(result);if(!parsed.success)throw Error(parsed.error.issues.map(i=>i.message).join(' · '));
 const invalid=resolveBlockTime(result).filter(r=>r.status==='INVALID'||r.status==='REVIEW_REQUIRED');if(invalid.length)throw Error(invalid.flatMap(r=>r.issues).join(' · '));return result;
}
export function restoreBlockTiming(definition:BlockTime,id:string){const event=definition.events.find(e=>e.executionId===id);if(!event?.previousTiming)throw Error('되돌릴 시각 기준이 없습니다.');const {previousTiming,...rest}=event;const result={...definition,events:definition.events.map(e=>e.executionId===id?{...rest,...previousTiming}:e)};blockTimeSchema.parse(result);if(resolveBlockTime(result).some(r=>r.status==='INVALID'||r.status==='REVIEW_REQUIRED'))throw Error('기존 연결을 현재 블록에 복원할 수 없습니다. 기준 실행을 확인해주세요.');return result;}
export interface BlockTimelineSegment{executionId:string;placementKey:string;start:number;end:number;lane:number;lanes:number;continuesBefore:boolean;continuesAfter:boolean}
export function blockTimelineSegments(definition:BlockTime,day:number):BlockTimelineSegment[]{
 const rows=resolveBlockTime(definition).flatMap(r=>{if(r.start===null||r.end===null||r.status!=='RESOLVED')return [];const s=blockCivilMinute(definition,r.start)-(day-1)*1440,e=blockCivilMinute(definition,r.end)-(day-1)*1440;if(s>=1440||e<0||e===0&&s<0||e<s)return [];return [{executionId:r.executionId,placementKey:r.placementKey,start:Math.max(0,s),end:Math.min(1440,e),lane:0,lanes:1,continuesBefore:s<0,continuesAfter:e>1440}];}).sort((a,b)=>a.start-b.start||a.end-b.end||a.executionId.localeCompare(b.executionId));
 const ends:number[]=[];for(const row of rows){let lane=ends.findIndex(e=>e<=row.start);if(lane<0)lane=ends.length;row.lane=lane;ends[lane]=row.end;}return rows.map(r=>({...r,lanes:Math.max(1,ends.length)}));
}
export function blockTimelineGaps(definition:BlockTime,day:number){const rows=blockTimelineSegments(definition,day).filter(r=>r.end>r.start),gaps:Array<{start:number;end:number}>=[];let end:number|null=null;for(const row of rows){if(end!==null&&row.start>end)gaps.push({start:end,end:row.start});end=Math.max(end??row.end,row.end);}return gaps;}
export function removeBlockEvents(definition:BlockTime,ids:string[]){const set=new Set(ids),removed=definition.events.filter(e=>set.has(e.executionId));if(removed.length!==set.size)throw Error('제외할 실행을 다시 확인해주세요.');if(definition.movement?.links.some(l=>!set.has(l.executionId)&&[l.fromExecutionId,l.toExecutionId,...l.stopLinks.map(s=>s.executionId)].some(id=>set.has(id))))throw Error('연결 이동이 이 활동을 참조합니다. 이동을 먼저 명시적으로 제외해주세요.');if(definition.events.some(e=>!set.has(e.executionId)&&[e.start,e.end].some(p=>p.mode==='RELATIVE'&&set.has(p.anchorExecutionId))))throw Error('다른 활동이 이 실행의 시각을 참조합니다. 연결을 먼저 변경해주세요.');return {...definition,events:definition.events.filter(e=>!set.has(e.executionId)),...(definition.analysis?{analysis:{...definition.analysis,includedExecutionIds:definition.analysis.includedExecutionIds?.filter(id=>!set.has(id))??null,customer:definition.analysis.customer.filter(c=>!set.has(c.executionId)),commonCosts:definition.analysis.commonCosts.filter(c=>!set.has(c.executionId)),relations:{schemaVersion:1 as const,links:definition.analysis.relations.links.filter(l=>!removed.some(e=>l.mealPath[0]===e.placementKey||l.movePath?.[0]===e.placementKey))}}}:{}),...(definition.movement?{movement:{...definition.movement,stopExecutionIds:definition.movement.stopExecutionIds.filter(id=>!set.has(id)),links:definition.movement.links.filter(l=>!set.has(l.executionId))}}:{}),...(definition.resources?{resources:{...definition.resources,assignments:definition.resources.assignments.filter(a=>a.executionId===null||!set.has(a.executionId)),transfers:definition.resources.transfers.filter(t=>!set.has(t.fromExecutionId)&&!set.has(t.toExecutionId))}}:{}),...(definition.groups?{groups:{...definition.groups,targets:definition.groups.targets.filter(t=>!set.has(t.executionId)),nonParticipants:definition.groups.nonParticipants.filter(t=>!set.has(t.executionId)),locations:definition.groups.locations.filter(t=>!set.has(t.executionId))}}:{})};}
export function trimBlockLastDay(definition:BlockTime){if(definition.dayCount<=1)throw Error('블록에는 최소 하루가 필요합니다.');const next={...definition,dayCount:definition.dayCount-1};if(!blockTimeSchema.safeParse(next).success||resolveBlockTime(next).some(r=>r.status==='INVALID'||r.status==='REVIEW_REQUIRED'))throw Error('마지막 날짜에 걸친 활동이 있습니다. 날짜를 줄이지 않습니다.');return next;}
