import {blockCivilMinute,blockDayIsRegular,blockTimeSchema,resolveBlockTime,retainBlockTiming,type BlockTime} from '@tour/validation';
/** Insert at an activity boundary; only push the following occupied time that overlaps. */
export function insertTimelineActivity(d:BlockTime,id:string,target:number,locked:Set<string>=new Set()):BlockTime {
 const rows=resolveBlockTime(d),moving=rows.find(r=>r.executionId===id);
 if(!moving||moving.durationMinutes===null||moving.start===null||moving.end===null)throw Error('활동 시간을 먼저 정해주세요.');
 const timed=rows.filter(r=>r.executionId!==id&&r.start!==null&&r.end!==null).map(r=>({...r,s:blockCivilMinute(d,r.start!),e:blockCivilMinute(d,r.end!)})).sort((a,b)=>a.s-b.s);
 if(timed.some(r=>r.s<target&&r.e>target))throw Error('활동이 끝나는 경계에 놓아주세요. 겹쳐 배치하려면 Alt를 누르세요.');
 const changes=new Map<string,{start:number;duration:number}>([[id,{start:target,duration:moving.durationMinutes}]]);
 let cursor=target+moving.durationMinutes;
 const following=timed.filter(r=>r.s>=target);
 for(let i=0;i<following.length;){const first=following[i]!;if(first.s>=cursor)break;let end=first.e,j=i+1;
  while(j<following.length&&following[j]!.s<end){end=Math.max(end,following[j]!.e);j++;}
  const shift=cursor-first.s;for(const row of following.slice(i,j))changes.set(row.executionId,{start:row.s+shift,duration:row.durationMinutes!});cursor=end+shift;i=j;
 }
 let dayCount=d.dayCount;
 const events=d.events.map(e=>{const next=changes.get(e.executionId);if(!next)return e;if(locked.has(e.placementKey))throw Error('뒤 활동에 고정 시각이 있어 끼워 넣을 수 없어요.');
  const end=next.start+next.duration;for(let day=Math.floor(next.start/1440)+1;day<=Math.floor(Math.max(next.start,end-1)/1440)+1;day++)if(!blockDayIsRegular(d,day))throw Error('시간대 전환일은 직접 시각을 확인해주세요.');
  dayCount=Math.max(dayCount,Math.floor(Math.max(next.start,end-1)/1440)+1);
  return {...e,start:{mode:'FIXED' as const,day:Math.floor(next.start/1440)+1,minute:next.start%1440},end:{mode:'UNSET' as const},durationMinutes:next.duration,previousTiming:retainBlockTiming(e)};
 });
 const next=blockTimeSchema.parse({...d,dayCount,events});if(resolveBlockTime(next).some(r=>r.status==='INVALID'||r.status==='REVIEW_REQUIRED'))throw Error('연결된 활동의 시간을 확인해주세요.');return next;
}
