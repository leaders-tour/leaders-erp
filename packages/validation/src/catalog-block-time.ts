import {catalogSetApplicationSchema} from './catalog-set-values';
import {z} from 'zod';
import {blockAnalysisSchema} from './catalog-block-analysis-schema';
import {blockMovementSchema} from './catalog-block-movement-schema';
import {blockResourcePlanSchema} from './catalog-block-resources-schema';
import {blockGroupsSchema} from './catalog-block-groups-schema';
const id=z.string().min(1).max(191);
export const blockTimePointSchema=z.discriminatedUnion('mode',[
 z.object({mode:z.literal('UNSET')}).strict(),
 z.object({mode:z.literal('FIXED'),day:z.number().int().min(1).max(31),minute:z.number().int().min(0).max(1439).nullable()}).strict(),
 z.object({mode:z.literal('RELATIVE'),anchorExecutionId:z.string().uuid(),edge:z.enum(['START','END']),offsetMinutes:z.number().int().min(-43200).max(43200)}).strict(),
]);
export const blockTimeEventSchema=z.object({placementKey:id,executionId:z.string().uuid(),start:blockTimePointSchema,end:blockTimePointSchema,durationMinutes:z.number().int().min(0).max(43200).nullable(),previousTiming:z.object({start:blockTimePointSchema,end:blockTimePointSchema,durationMinutes:z.number().int().min(0).max(43200).nullable()}).strict().optional()}).strict();
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>{const d=new Date(s+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s;},'달력 날짜를 확인해주세요.');
export const blockTimeSchema=z.object({schemaVersion:z.literal(1),dayCount:z.number().int().min(1).max(30),timezone:z.string().min(1).max(80).refine(s=>{try{new Intl.DateTimeFormat('en',{timeZone:s});return true;}catch{return false;}},'IANA 시간대를 확인해주세요.'),baseDate:date.nullable(),events:z.array(blockTimeEventSchema).max(200),groups:blockGroupsSchema.optional(),resources:blockResourcePlanSchema.optional(),movement:blockMovementSchema.optional(),applications:z.record(catalogSetApplicationSchema).optional(),analysis:blockAnalysisSchema.optional()}).strict().superRefine((v,ctx)=>{
 for(const key of Object.keys(v.applications??{})){try{const path=z.array(id).min(2).max(20).parse(JSON.parse(key));if(!v.events.some(e=>e.placementKey===path[0]))throw Error();}catch{ctx.addIssue({code:'custom',path:['applications'],message:'하위 활동의 배치 경로를 확인해주세요.'});}}
 for(const key of ['placementKey','executionId'] as const)if(new Set(v.events.map(e=>e[key])).size!==v.events.length)ctx.addIssue({code:'custom',path:['events'],message:`${key==='executionId'?'실행':'배치'} 식별자가 중복되었습니다.`});
 if(v.groups){const ids=new Set(v.events.map(e=>e.executionId));if([...v.groups.targets,...v.groups.nonParticipants,...v.groups.locations].some(t=>!ids.has(t.executionId)))ctx.addIssue({code:'custom',path:['groups'],message:'참여 설정이 없는 실행을 참조합니다.'});if(v.groups.segments.some(s=>s.end>v.dayCount*1440))ctx.addIssue({code:'custom',path:['groups'],message:'조 구간이 블록 날짜 범위를 벗어났습니다.'});}
 if(v.resources){const ids=new Set(v.events.map(e=>e.executionId)),members=new Map(v.groups?.members.map(m=>[m.id,m])??[]),fail=(message:string)=>ctx.addIssue({code:'custom',path:['resources'],message});for(const a of v.resources.assignments){if(a.executionId&&!ids.has(a.executionId))fail('자원 배정이 없는 실행을 참조합니다.');if([a.start,a.end].some(n=>n!==null&&n>v.dayCount*1440))fail('자원 배정이 블록 날짜를 벗어났습니다.');if([...a.memberIds,...a.extraStaffIds].some(id=>!members.has(id)))fail('전체 팀에 없는 배정 멤버입니다.');if(a.extraStaffIds.some(id=>members.get(id)?.kind==='TRAVELER'))fail('추가 직원 좌석에 여행자를 넣을 수 없습니다.');}for(const r of v.resources.items){if(r.memberId&&(!members.has(r.memberId)||members.get(r.memberId)?.kind==='TRAVELER'||!['GUIDE','DRIVER'].includes(r.kind)))fail('가이드·기사 자원은 직원 슬롯과 연결해주세요.');if(r.kind==='GUIDE'&&r.memberId&&members.get(r.memberId)?.kind!=='GUIDE')fail('가이드 자원은 가이드 역할에 연결해주세요.');}for(const t of v.resources.transfers)if(!ids.has(t.fromExecutionId)||!ids.has(t.toExecutionId)||t.memberIds.some(id=>!members.has(id)))fail('이동 근거의 실행·멤버를 확인해주세요.');}
 if(v.movement){const ids=new Set(v.events.map(e=>e.executionId)),people=new Set(v.groups?.members.map(m=>m.id)??[]),resources=new Set(v.resources?.items.map(r=>r.id)??[]),fail=(message:string)=>ctx.addIssue({code:'custom',path:['movement'],message});if(v.movement.stopExecutionIds.some(id=>!ids.has(id)))fail('현재 블록에 없는 별도 정차입니다.');for(const l of v.movement.links){if([l.executionId,l.fromExecutionId,l.toExecutionId,...l.stopLinks.map(s=>s.executionId)].some(id=>!ids.has(id)))fail('연결 이동이 없는 실행을 참조합니다.');if(l.memberIds.some(id=>!people.has(id))||l.resourceIds.some(id=>!resources.has(id)))fail('이동 대상이 현재 팀·자원에 없습니다.');if(v.movement.stopExecutionIds.includes(l.executionId))fail('이동 자체를 별도 정차로 연결할 수 없습니다.');}}
 if(v.analysis){const ids=new Set(v.events.map(e=>e.executionId)),keys=new Set(v.events.map(e=>e.placementKey)),fail=(message:string)=>ctx.addIssue({code:'custom',path:['analysis'],message});if([...(v.analysis.includedExecutionIds??[]),...v.analysis.customer.map(c=>c.executionId),...v.analysis.commonCosts.map(c=>c.executionId)].some(id=>!ids.has(id)))fail('계산 설정이 현재 블록에 없는 실행을 참조합니다.');if(v.analysis.available.some(a=>a.day>v.dayCount))fail('가용시간의 일차가 블록을 벗어났습니다.');if(v.analysis.commonCosts.some(c=>!v.resources?.items.some(r=>r.id===c.resourceId&&r.kind==='COMMON_COST')))fail('공통비 발생 자원과 계산 근거를 연결해주세요.');if(v.analysis.relations.links.some(r=>!keys.has(r.mealPath[0]!)||r.movePath&&!keys.has(r.movePath[0]!)))fail('식사 관계가 현재 구성에 없습니다.');}
 const ids=new Set(v.events.map(e=>e.executionId));for(const [i,e]of v.events.entries())for(const edge of ['start','end']as const){const p=e[edge];if(p.mode==='RELATIVE'&&!ids.has(p.anchorExecutionId))ctx.addIssue({code:'custom',path:['events',i,edge],message:'같은 블록에 없는 기준 실행입니다.'});if(p.mode==='FIXED'&&(p.day>v.dayCount+(edge==='end'?1:0)||p.day===v.dayCount+1&&p.minute!==0))ctx.addIssue({code:'custom',path:['events',i,edge],message:'블록 날짜 범위를 벗어난 시각입니다.'});}
});
export type BlockTimePoint=z.infer<typeof blockTimePointSchema>;
export type BlockTimeEvent=z.infer<typeof blockTimeEventSchema>;
export type BlockTime=z.infer<typeof blockTimeSchema>;
export const newBlockTime=():BlockTime=>({schemaVersion:1,dayCount:1,timezone:'Asia/Ulaanbaatar',baseDate:null,events:[]});
export function blockClock(minute:number){return `${String(Math.floor(minute/60)).padStart(2,'0')}:${String(minute%60).padStart(2,'0')}`;}
const formatters=new Map<string,Intl.DateTimeFormat>();
function civil(epoch:number,timezone:string){let formatter=formatters.get(timezone);if(!formatter){formatter=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});if(formatters.size>=16)formatters.delete(formatters.keys().next().value!);formatters.set(timezone,formatter);}const p=Object.fromEntries(formatter.formatToParts(new Date(epoch*60000)).map(p=>[p.type,p.value]));return Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day),Number(p.hour),Number(p.minute))/60000;}
/** A repeated/missing civil time is review-required; never silently pick an offset. */
function fixedInstant(base:string,point:{day:number;minute:number},zone:string):number[]{
 const wall=Date.parse(base+'T00:00:00Z')/60000+(point.day-1)*1440+point.minute,offsets=new Set<number>();for(let h=-48;h<=48;h+=6){const t=wall+h*60;offsets.add(civil(t,zone)-t);}return [...offsets].map(o=>wall-o).filter(t=>civil(t,zone)===wall).sort((a,b)=>a-b);
}
export interface BlockTimeResult{placementKey:string;executionId:string;start:number|null;end:number|null;durationMinutes:number|null;startLabel:string;endLabel:string;startDay:number|null;endDay:number|null;status:'RESOLVED'|'UNSET'|'REVIEW_REQUIRED'|'INVALID';issues:string[]}
export function resolveBlockTime(raw:unknown):BlockTimeResult[]{
 const parsed=blockTimeSchema.safeParse(raw);if(!parsed.success)throw Error(parsed.error.issues.map(i=>i.message).join(' · '));const d=parsed.data,events=new Map(d.events.map(e=>[e.executionId,e]));
 const cache=new Map<string,number|null>(),pending=new Set<string>(),issues=new Map<string,string[]>(),review=new Set<string>();
 const issue=(id:string,text:string)=>issues.set(id,[...new Set([...(issues.get(id)??[]),text])]);
 function at(id:string,edge:'START'|'END'):number|null{
  const key=id+':'+edge;if(cache.has(key))return cache.get(key)!;if(pending.has(key)){for(const k of pending)issue(k.split(':')[0]!,'시각 의존 관계가 순환합니다.');return null;}pending.add(key);const e=events.get(id)!;let value:number|null=null;const p=edge==='START'?e.start:e.end;
  if(p.mode==='FIXED'&&p.minute!==null){if(d.baseDate){const candidates=fixedInstant(d.baseDate,{day:p.day,minute:p.minute},d.timezone);if(candidates.length===1)value=candidates[0]!;else{review.add(id);issue(id,candidates.length?'시간대 변경으로 같은 시각이 두 번 존재합니다. 기준 시각을 확인해주세요.':'시간대 변경으로 존재하지 않는 시각입니다.');}}else value=(p.day-1)*1440+p.minute;}
  else if(p.mode==='RELATIVE'){const anchor=at(p.anchorExecutionId,p.edge);if(anchor!==null)value=anchor+p.offsetMinutes;else issue(id,'기준 실행의 시각을 먼저 확인해주세요.');}
  else if(e.durationMinutes!==null){if(edge==='END'&&e.start.mode!=='UNSET'){const start=at(id,'START');if(start!==null)value=start+e.durationMinutes;}else if(edge==='START'&&e.end.mode!=='UNSET'){const end=at(id,'END');if(end!==null)value=end-e.durationMinutes;}}
  pending.delete(key);cache.set(key,value);return value;
 }
 const label=(value:number|null)=>{if(value===null)return '시각 미정';const local=d.baseDate?civil(value,d.timezone)-Date.parse(d.baseDate+'T00:00:00Z')/60000:value;const day=Math.floor(local/1440)+1,minute=((local%1440)+1440)%1440;return `${day}일차 ${blockClock(minute)}`;};
 const day=(value:number|null)=>value===null?null:Math.floor((d.baseDate?civil(value,d.timezone)-Date.parse(d.baseDate+'T00:00:00Z')/60000:value)/1440)+1;
 const rows=d.events.map(e=>{const start=at(e.executionId,'START'),end=at(e.executionId,'END');if(start!==null&&end!==null){if(end<start)issue(e.executionId,'종료가 시작보다 빠릅니다. 다음 날짜를 명시해주세요.');if(e.durationMinutes!==null&&end-start!==e.durationMinutes)issue(e.executionId,'시작·종료와 소요시간이 일치하지 않습니다.');}
  for(const [edge,value]of [['START',start],['END',end]]as const)if(value!==null){const local=d.baseDate?civil(value,d.timezone)-Date.parse(d.baseDate+'T00:00:00Z')/60000:value;if(local<0||local>d.dayCount*1440||edge==='START'&&local===d.dayCount*1440)issue(e.executionId,'계산한 시각이 블록 날짜 범위를 벗어납니다.');}
  return {e,start,end};});
 return rows.map(({e,start,end})=>{const messages=issues.get(e.executionId)??[],invalid=messages.some(m=>/순환|빠릅니다|일치하지|벗어/.test(m));return {placementKey:e.placementKey,executionId:e.executionId,start,end,durationMinutes:start!==null&&end!==null&&end>=start?end-start:e.durationMinutes,startLabel:label(start),endLabel:label(end),startDay:day(start),endDay:day(end),status:invalid?'INVALID':review.has(e.executionId)?'REVIEW_REQUIRED':start===null||end===null?'UNSET':'RESOLVED',issues:messages};});
}
/** Half-open [start,end): adjacent and zero-length events do not overlap. */
export function blockIntervalsOverlap(a:Pick<BlockTimeResult,'start'|'end'>,b:Pick<BlockTimeResult,'start'|'end'>){return a.start===null||a.end===null||b.start===null||b.end===null?null:a.start<a.end&&b.start<b.end&&a.start<b.end&&b.start<a.end;}

/** Civil position is for display/editing, distinct from elapsed minutes at a basis date. */
export function blockCivilMinute(definition:BlockTime,value:number){return definition.baseDate?civil(value,definition.timezone)-Date.parse(definition.baseDate+'T00:00:00Z')/60000:value;}
export function blockInstantAtMinute(definition:Pick<BlockTime,'baseDate'|'timezone'>,minute:number){
 if(!definition.baseDate)return minute;const day=Math.floor(minute/1440)+1,clock=((minute%1440)+1440)%1440,candidates=fixedInstant(definition.baseDate,{day,minute:clock},definition.timezone);
 if(candidates.length!==1)throw Error('시간대 전환으로 시각을 확정할 수 없습니다. 정확한 시각을 확인해주세요.');return candidates[0]!;
}
export function blockDayIsRegular(definition:BlockTime,day:number){try{return blockInstantAtMinute(definition,day*1440)-blockInstantAtMinute(definition,(day-1)*1440)===1440;}catch{return false;}}
export function blockSourceClockLocked(content:Record<string,unknown>){const d=content.elementDefinition as {type?:string;action?:string;fields?:Record<string,unknown>}|undefined;return d?.type==='MOVEMENT'&&['TRAIN','FLIGHT','VESSEL'].includes(d.action??'')&&['departureClock','arrivalClock'].some(key=>typeof d.fields?.[key]==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(String(d.fields[key])));}
