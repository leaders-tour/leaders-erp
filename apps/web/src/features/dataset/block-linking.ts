import {blockTimeSchema,resolveBlockTime,retainBlockTiming,blockCivilMinute,blockDayIsRegular,blockInstantAtMinute,changeBlockTimeByDrag,type BlockTime} from '@tour/validation';
/** Keep current times while making selected activities follow the preceding end. */
export function linkTimelineActivities(d:BlockTime,ids:string[],locked:Set<string>):BlockTime {
 const rows=resolveBlockTime(d).filter(r=>ids.includes(r.executionId));
 if(rows.length<2)throw Error('연결할 활동을 두 개 이상 선택해주세요.');
 if(rows.some(r=>r.start===null||r.end===null||r.durationMinutes===null))throw Error('활동 시간을 먼저 정해주세요.');
 rows.sort((a,b)=>a.start!-b.start!||d.events.findIndex(e=>e.executionId===a.executionId)-d.events.findIndex(e=>e.executionId===b.executionId));
 const events=d.events.map(e=>{const i=rows.findIndex(r=>r.executionId===e.executionId);if(i<=0)return e;
 if(locked.has(e.placementKey))throw Error('고정 시각 활동은 다른 활동에 연결할 수 없어요.');
 return {...e,start:{mode:'RELATIVE' as const,anchorExecutionId:rows[i-1]!.executionId,edge:'END' as const,offsetMinutes:rows[i]!.start!-rows[i-1]!.end!},end:{mode:'UNSET' as const},durationMinutes:rows[i]!.durationMinutes,previousTiming:retainBlockTiming(e)};
 });
 const next=blockTimeSchema.parse({...d,events});const resolved=resolveBlockTime(next);
 if(resolved.some(r=>r.status==='INVALID'||r.status==='REVIEW_REQUIRED'))throw Error('기존 시간 연결과 충돌합니다. 연결 기준을 확인해주세요.');
 if(rows.some(r=>{const n=resolved.find(n=>n.executionId===r.executionId);return n?.start!==r.start||n?.end!==r.end;}))throw Error('현재 시간을 유지할 수 없어 연결하지 않았어요.');
 return next;
}

export function linkedActivityIds(d:BlockTime,id:string):Set<string>{
 const ids=new Set([id]);let changed=true;
 while(changed){changed=false;for(const e of d.events)for(const p of [e.start,e.end])if(p.mode==='RELATIVE'&&(ids.has(e.executionId)||ids.has(p.anchorExecutionId))){for(const key of [e.executionId,p.anchorExecutionId])if(!ids.has(key)){ids.add(key);changed=true;}}}
 return ids;
}
export function moveLinkedActivities(d:BlockTime,id:string,day:number,minute:number,step:number,locked:Set<string>):BlockTime{
 const ids=linkedActivityIds(d,id),rows=resolveBlockTime(d),row=rows.find(r=>r.executionId===id);
 if(ids.size===1)return changeBlockTimeByDrag(d,id,day,minute,'MOVE',step,locked.has(row?.placementKey??''));
 if(!row||row.start===null)throw Error('연결된 활동의 시간을 먼저 정해주세요.');
 const delta=(day-1)*1440+Math.round(minute/step)*step-blockCivilMinute(d,row.start);
 let dayCount=d.dayCount;
 for(const r of rows.filter(r=>ids.has(r.executionId))){
  if(locked.has(r.placementKey))throw Error('연결된 활동에 고정 시각이 있어 함께 이동할 수 없어요.');
  if(r.start===null||r.end===null||r.durationMinutes===null)throw Error('연결된 활동의 시간을 먼저 정해주세요.');
  const start=blockCivilMinute(d,r.start)+delta,end=blockCivilMinute(d,r.end)+delta;
  if(start<0)throw Error('첫날 00:00 이전으로 이동할 수 없어요.');
  for(let n=Math.floor(Math.min(start,start-delta)/1440)+1;n<=Math.floor(Math.max(end,end-delta)/1440)+1;n++)if(!blockDayIsRegular(d,n))throw Error('시간대 전환일은 직접 시각을 확인해주세요.');
  dayCount=Math.max(dayCount,Math.floor(Math.max(start,end-1)/1440)+1);
 }
 const next=blockTimeSchema.parse({...d,dayCount,events:d.events.map(e=>{
  if(!ids.has(e.executionId))return e;
  const shift=(p:typeof e.start):typeof e.start=>{if(p.mode!=='FIXED'||p.minute===null)return p;const at=(p.day-1)*1440+p.minute+delta;return {...p,day:Math.floor(at/1440)+1,minute:at%1440};};
  return {...e,start:shift(e.start),end:shift(e.end),previousTiming:retainBlockTiming(e)};
 })});
 const resolved=resolveBlockTime(next);if(resolved.some(r=>r.status==='INVALID'||r.status==='REVIEW_REQUIRED'))throw Error('연결된 활동의 시간을 확인해주세요.');
 for(const old of rows.filter(r=>ids.has(r.executionId))){const r=resolved.find(r=>r.executionId===old.executionId)!;if(r.start===null||r.end===null||blockCivilMinute(next,r.start)!==blockCivilMinute(d,old.start!)+delta||r.durationMinutes!==old.durationMinutes)throw Error('연결된 활동의 간격을 유지할 수 없어요.');}
 return next;
}

/** Detach selected activities on either side of a time link, without moving any activity. */
export function unlinkTimelineActivities(d:BlockTime,ids:string[]):BlockTime {
 const selected=new Set(ids),before=resolveBlockTime(d);
 const events=d.events.map(e=>{
  let changed=false;
  const freeze=(p:typeof e.start,edge:'start'|'end'):typeof e.start=>{
   if(p.mode!=='RELATIVE'||(!selected.has(e.executionId)&&!selected.has(p.anchorExecutionId)))return p;
   const row=before.find(r=>r.executionId===e.executionId),instant=row?.[edge];
   if(instant==null)throw Error('현재 시각을 확인할 수 없어 연결을 해제하지 않았어요.');
   const at=blockCivilMinute(d,instant);changed=true;return {mode:'FIXED',day:Math.floor(at/1440)+1,minute:at%1440};
  };
  const start=freeze(e.start,'start'),end=freeze(e.end,'end');
  return changed?{...e,start,end,previousTiming:retainBlockTiming(e)}:e;
 });
 const next=blockTimeSchema.parse({...d,events}),after=resolveBlockTime(next);
 if(after.some((r,i)=>r.status==='INVALID'||r.status==='REVIEW_REQUIRED'||r.start!==before[i]?.start||r.end!==before[i]?.end))throw Error('현재 시간을 유지할 수 없어 연결을 해제하지 않았어요.');
 return next;
}

/** Resize one activity while retaining all relative anchors and downstream offsets. */
export function resizeLinkedActivity(d:BlockTime,id:string,day:number,minute:number,kind:'START'|'END',step:number,locked:Set<string>):BlockTime {
 const before=resolveBlockTime(d),row=before.find(r=>r.executionId===id),event=d.events.find(e=>e.executionId===id);
 if(!row||!event||row.start===null||row.end===null)throw Error('시작·종료 시각을 먼저 확인해주세요.');
 if(locked.has(event.placementKey))throw Error('고정 시각 활동의 길이는 변경할 수 없어요.');
 if(!Number.isFinite(minute)||![1,5,10,15,30].includes(step)||!Number.isInteger(day)||day<1)throw Error('변경할 시각을 확인해주세요.');
 const civil=(day-1)*1440+Math.round(minute/step)*step;
 if(civil<0)throw Error('첫날 00:00 이전으로 이동할 수 없어요.');
 if(!blockDayIsRegular(d,day)||!blockDayIsRegular(d,Math.floor(civil/1440)+1))throw Error('시간대 전환일은 직접 시각을 확인해주세요.');
 const instant=blockInstantAtMinute(d,civil),start=kind==='START'?instant:row.start,end=kind==='END'?instant:row.end;
 if(end<start)throw Error('끝점을 반대편 시각보다 넘겨 이동할 수 없습니다.');
 const changePoint=(point:typeof event.start,old:number):typeof event.start=>point.mode==='RELATIVE'?{...point,offsetMinutes:point.offsetMinutes+instant-old}:{mode:'FIXED',day:Math.floor(civil/1440)+1,minute:civil%1440};
 const nextEvent={...event,durationMinutes:end-start,previousTiming:retainBlockTiming(event),...(kind==='START'?{start:changePoint(event.start,row.start)}:{end:event.end.mode==='UNSET'?event.end:changePoint(event.end,row.end)})};
 // An unset start derives from the end, so pin its existing value when resizing the end.
 if(kind==='END'&&event.start.mode==='UNSET'){const at=blockCivilMinute(d,row.start);nextEvent.start={mode:'FIXED',day:Math.floor(at/1440)+1,minute:at%1440};}
 let next={...d,events:d.events.map(e=>e.executionId===id?nextEvent:e)};
 let resolved=resolveBlockTime(next);
 for(const r of resolved){const old=before.find(o=>o.executionId===r.executionId);if(old&&locked.has(r.placementKey)&&(old.start!==r.start||old.end!==r.end))throw Error('뒤에 연결된 고정 시각 활동이 있어 길이를 바꿀 수 없어요.');}
 const ends=resolved.flatMap(r=>r.end===null?[]:[blockCivilMinute(next,r.end)]);
 next={...next,dayCount:Math.max(d.dayCount,...ends.map(end=>Math.floor(Math.max(0,end-1)/1440)+1))};
 const parsed=blockTimeSchema.parse(next);resolved=resolveBlockTime(parsed);
 if(resolved.some(r=>r.status==='INVALID'||r.status==='REVIEW_REQUIRED'))throw Error('연결된 활동의 시간을 확인해주세요.');
 return parsed;
}
