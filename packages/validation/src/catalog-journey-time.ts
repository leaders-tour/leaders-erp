import {z} from 'zod';
import {blockTimeSchema,resolveBlockTime,blockCivilMinute,blockInstantAtMinute,blockDayIsRegular,blockClock,type BlockTime} from './catalog-block-time';
const key=z.string().min(1).max(191);
export const journeyTimingSchema=z.object({placementKey:key,mode:z.enum(['SOURCE','UNSET','FIXED','AFTER']),minute:z.number().int().min(0).max(1439).nullable(),anchorKey:key.nullable(),gap:z.number().int().min(-43200).max(43200)}).strict().superRefine((v,c)=>{
 if(v.mode==='FIXED'&&v.minute===null)c.addIssue({code:'custom',message:'지정 시작 시각을 입력해주세요.'});
 if(v.mode==='AFTER'&&!v.anchorKey)c.addIssue({code:'custom',message:'연결할 앞 배치를 선택해주세요.'});
 if(v.mode!=='AFTER'&&(v.anchorKey!==null||v.gap!==0))c.addIssue({code:'custom',message:'앞 배치 연결에서만 기준과 간격을 지정합니다.'});
 if(v.mode!=='FIXED'&&v.minute!==null)c.addIssue({code:'custom',message:'지정 시작 방식에서만 시각을 입력합니다.'});
});
export const journeyTimeSchema=z.object({schemaVersion:z.literal(1),timezone:z.string().min(1).max(80).refine(s=>{try{new Intl.DateTimeFormat('en',{timeZone:s});return true;}catch{return false;}},'시간대를 확인해주세요.'),totalDays:z.number().int().min(1).max(60),commonStartDay:z.number().int().min(1).max(60),commonEndDay:z.number().int().min(1).max(60),entries:z.array(journeyTimingSchema).max(200)}).strict().superRefine((v,c)=>{
 if(v.commonStartDay>v.commonEndDay||v.commonEndDay>v.totalDays)c.addIssue({code:'custom',message:'공통 기간은 전체 배치 날짜 범위 안에 지정해주세요.'});
 if(new Set(v.entries.map(e=>e.placementKey)).size!==v.entries.length)c.addIssue({code:'custom',message:'배치 시각 식별자가 중복되었습니다.'});
});
export type JourneyTime=z.infer<typeof journeyTimeSchema>;
export type JourneyTiming=z.infer<typeof journeyTimingSchema>;
export interface JourneyTimeBlock {key:string;name:string;dayOffset:number;dayCount:number;definition:BlockTime|null;clockLocked:boolean}
export function newJourneyTime(totalDays:number):JourneyTime{return {schemaVersion:1,timezone:'Asia/Ulaanbaatar',totalDays,commonStartDay:1,commonEndDay:totalDays,entries:[]};}
export const sourceJourneyTiming=(placementKey:string):JourneyTiming=>({placementKey,mode:'SOURCE',minute:null,anchorKey:null,gap:0});
export function journeyDayDate(base:string,offset:number){const d=new Date(base+'T00:00:00Z');if(!/^\d{4}-\d{2}-\d{2}$/.test(base)||!Number.isFinite(+d)||d.toISOString().slice(0,10)!==base)throw Error('달력 기준일을 확인해주세요.');d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10);}
export function journeyMinuteLabel(value:number|null){return value===null?'시각 미정':`${Math.floor(value/1440)+1}일차 ${blockClock(((value%1440)+1440)%1440)}`;}
/** Calendar date is a display/trial basis, never part of template-owned content. */
export function projectJourneyTime(raw:unknown,blocks:JourneyTimeBlock[],baseDate:string|null=null){
 const definition=journeyTimeSchema.parse(raw),errors:string[]=[],warnings:string[]=[],pending=new Set<string>(),cache=new Map<string,{key:string;name:string;start:number|null;end:number|null;dayOffset:number;spanDays:number;minutes:number|null;issues:string[];events:Array<{executionId:string;start:number|null;end:number|null}>}>(),map=new Map(blocks.map(b=>[b.key,b]));
 if(baseDate)journeyDayDate(baseDate,0);
 if(definition.entries.length!==blocks.length||definition.entries.some(e=>!map.has(e.placementKey)))errors.push('배치와 날짜·시각 설정을 함께 변경해주세요.');
 function visit(id:string):NonNullable<ReturnType<typeof cache.get>>{
  const found=cache.get(id);if(found)return found;
  const b=map.get(id),timing=definition.entries.find(e=>e.placementKey===id),empty={key:id,name:b?.name??'기준 배치 없음',start:null,end:null,dayOffset:b?.dayOffset??0,spanDays:b?.dayCount??1,minutes:null,issues:[] as string[],events:[] as Array<{executionId:string;start:number|null;end:number|null}>};
  if(!b||!timing){errors.push('시각 연결의 기준 배치가 없습니다.');return empty;}
  if(pending.has(id)){errors.push('블록 시각 연결이 순환합니다.');return empty;}pending.add(id);
  const parsed=blockTimeSchema.safeParse(b.definition);
  if(!parsed.success){empty.issues.push('구조화된 블록 시각 검토 필요');cache.set(id,empty);pending.delete(id);return empty;}
  const source=parsed.data;
  if(source.timezone!==definition.timezone){empty.issues.push('블록과 여정의 시간대가 다릅니다. 시간대 간 배치는 별도 검토해주세요.');cache.set(id,empty);pending.delete(id);return empty;}
  const relative={...source,baseDate:null},resolved=resolveBlockTime(relative),known=resolved.filter(e=>e.start!==null&&e.end!==null),first=known.length?Math.min(...known.map(e=>e.start!)):null;
  let shift=0,unset=timing.mode==='UNSET';
  if(timing.mode==='FIXED'){if(first===null){empty.issues.push('내부 시작 근거가 없어 시작 시각을 이동할 수 없습니다.');unset=true;}else shift=timing.minute!-first;}
  if(timing.mode==='AFTER'){
   const anchor=timing.anchorKey?visit(timing.anchorKey):null;
   if(anchor?.end===null||!anchor||first===null){unset=true;empty.issues.push('앞 블록 종료 또는 내부 시작이 미정입니다.');}
   else shift=anchor.end+timing.gap-b.dayOffset*1440-first;
  }
  if(b.clockLocked&&shift!==0)errors.push(b.name+': 고정 운행시각을 통째로 이동할 수 없습니다.');
  if(source.baseDate)empty.issues.push('원본의 시험 달력은 채택하지 않음 · 이 여정의 조회 기준일로 재시험');
  if(resolved.some(e=>e.status==='INVALID'||e.status==='REVIEW_REQUIRED'))errors.push(b.name+': 내부 블록 시각 검토 필요');
  const events=resolved.map(e=>({executionId:e.executionId,start:unset||e.start===null?null:b.dayOffset*1440+e.start+shift,end:unset||e.end===null?null:b.dayOffset*1440+e.end+shift}));
  if(baseDate&&!unset){const actual={...source,baseDate:journeyDayDate(baseDate,b.dayOffset)};try{
   if(Array.from({length:source.dayCount},(_,i)=>i+1).some(day=>!blockDayIsRegular(actual,day)))throw Error('시간대 전환 일자 검토');
   for(let i=0;i<events.length;i++){const event=events[i]!,origin=resolved[i]!;if(event.start===null||event.end===null)continue;const start=blockInstantAtMinute(actual,origin.start!+shift),end=blockInstantAtMinute(actual,origin.end!+shift);event.start=blockCivilMinute({...actual,baseDate},start);event.end=blockCivilMinute({...actual,baseDate},end);}
  }catch{empty.issues.push('시간대 전환으로 시각이 중복되거나 존재하지 않습니다.');for(const e of events)e.start=e.end=null;}}
  const complete=events.length>0&&events.every(e=>e.start!==null&&e.end!==null),start=complete?Math.min(...events.map(e=>e.start!)):null,end=complete?Math.max(...events.map(e=>e.end!)):null;
  if(!complete)empty.issues.push('내부 시각 미정 · 00:00이나 0분으로 계산하지 않음');
  if(events.some(e=>e.start!==null&&(e.start<0||e.start>=definition.totalDays*1440)||e.end!==null&&(e.end<0||e.end>definition.totalDays*1440)))errors.push(b.name+': 실제 시각이 전체 배치 날짜를 벗어납니다.');
  const dayOffset=timing.mode==='AFTER'&&start!==null?Math.floor(start/1440):b.dayOffset;
  if(dayOffset<0||dayOffset+b.dayCount>definition.totalDays)errors.push(b.name+': 블록의 날짜 수가 전체 배치 범위를 벗어납니다.');
  const result={...empty,events,start,end,dayOffset,minutes:start!==null&&end!==null?end-start:null};cache.set(id,result);pending.delete(id);return result;
 }
 const rows=blocks.map(b=>visit(b.key));
 for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){const a=rows[i]!,b=rows[j]!;if(a.start!==null&&a.end!==null&&b.start!==null&&b.end!==null&&a.start<a.end&&b.start<b.end&&a.start<b.end&&b.start<a.end)warnings.push(`${a.name} / ${b.name}: 외곽 시각 겹침 · 실제 참여·자원 충돌 확정은 통합 검토 필요`);}
 const sorted=[...rows].sort((a,b)=>(a.start??Infinity)-(b.start??Infinity));
 const gaps=sorted.slice(1).flatMap((b,i)=>{const a=sorted[i]!;return a.end!==null&&b.start!==null&&a.end<b.start?[{from:a.key,to:b.key,start:a.end,end:b.start,minutes:b.start-a.end}]:[];});
 return {definition,rows,errors:[...new Set(errors)],warnings,gaps,occupiedStart:rows.some(r=>r.start===null)?null:rows.length?Math.min(...rows.map(r=>r.start!)):null,occupiedEnd:rows.some(r=>r.end===null)?null:rows.length?Math.max(...rows.map(r=>r.end!)):null};
}
