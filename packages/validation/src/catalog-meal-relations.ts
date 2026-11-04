import {z} from 'zod';
import {setPathKey,type SetCalculationNode} from './catalog-set-values';
import {phraseContextFromNode,type PhraseContext} from './catalog-phrase-rules';
const path=z.array(z.string().min(1).max(191)).min(1).max(20);
export const MEAL_RELATION_MODES={IN_VEHICLE:'이동 중 · 차내 식사',STOP:'이동 중 · 정차 식사',AFTER:'이동 도착 후 식사',INDEPENDENT:'독립 식사'} as const;
export const mealRelationSchema=z.object({id:z.string().min(1).max(80),mealPath:path,movePath:path.nullable(),mode:z.enum(['IN_VEHICLE','STOP','AFTER','INDEPENDENT']),participation:z.enum(['SAME','SUBSET'])}).strict();
export const mealRelationsDraftSchema=z.object({schemaVersion:z.literal(1),links:z.array(mealRelationSchema).max(500)}).strict();
export const mealRelationsSchema=mealRelationsDraftSchema.superRefine((v,ctx)=>{const ids=new Set<string>(),meals=new Set<string>();for(const [i,r]of v.links.entries()){const k=setPathKey(r.mealPath);if(ids.has(r.id)||meals.has(k))ctx.addIssue({code:'custom',path:['links',i],message:'같은 식사 배치의 관계나 ID가 중복되었습니다.'});ids.add(r.id);meals.add(k);if((r.mode==='INDEPENDENT')!==(r.movePath===null))ctx.addIssue({code:'custom',path:['links',i],message:'독립 식사는 이동 없이, 나머지 식사는 특정 이동에 연결해주세요.'});}});
export type MealRelation=z.infer<typeof mealRelationSchema>;
export type MealRelations=z.infer<typeof mealRelationsSchema>;
export const emptyMealRelations=():MealRelations=>({schemaVersion:1,links:[]});
const place=z.object({id:z.string().min(1).max(191),version:z.number().int().positive(),name:z.string().trim().min(1).max(200)}).strict();
const time=z.number().finite().min(0).max(100000).nullable();
const binding=z.object({path,participants:z.array(z.string().trim().min(1).max(80)).min(1).max(1000).nullable(),start:time,end:time,startPlace:place.nullable(),endPlace:place.nullable()}).strict();
export const mealRelationTrialSchema=z.object({kind:z.enum(['TRIAL','EXECUTION']),bindings:z.array(binding).max(1000)}).strict().superRefine((v,ctx)=>{const keys=new Set<string>();for(const [i,b]of v.bindings.entries()){const k=setPathKey(b.path);if(keys.has(k))ctx.addIssue({code:'custom',path:['bindings',i],message:'시험 배치 경로가 중복되었습니다.'});keys.add(k);if(b.participants&&new Set(b.participants).size!==b.participants.length)ctx.addIssue({code:'custom',path:['bindings',i],message:'참여자 식별자가 중복되었습니다.'});if(b.start!==null&&b.end!==null&&b.end<b.start)ctx.addIssue({code:'custom',path:['bindings',i],message:'종료 시각이 시작보다 빠릅니다. 같은 기준일의 분으로 입력해주세요.'});}});
export type MealRelationTrial=z.infer<typeof mealRelationTrialSchema>;
export function mealRelationProblem(r:MealRelation,nodes:SetCalculationNode[]):string|null{
 const find=(p:string[])=>nodes.find(n=>setPathKey(n.path)===setPathKey(p)),meal=find(r.mealPath),move=r.movePath?find(r.movePath):null;
 const type=(n:SetCalculationNode|undefined|null)=>(n?.content.elementDefinition as {type?:string}|undefined)?.type;
 if(!meal||meal.content.composition!=='SINGLE'||type(meal)!=='MEAL')return '선택한 식사 배치가 현재 고정 구성에 없습니다.';
 if(r.mode!=='INDEPENDENT'&&(!move||move.content.composition!=='SINGLE'||type(move)!=='MOVEMENT'))return '선택한 이동 배치가 현재 고정 구성에 없습니다.';
 return null;
}
export function evaluateMealRelation(raw:unknown,nodes:SetCalculationNode[],input:unknown){
 const r=mealRelationSchema.safeParse(raw),t=mealRelationTrialSchema.safeParse(input),issues:string[]=[];
 const empty={relation:null,participants:null,destination:null,arrival:null,start:null,end:null} satisfies PhraseContext;
 if(!r.success||!t.success)return {status:'ERROR' as const,context:empty,issues:['관계 또는 시험 입력 형식을 확인해주세요.'],elapsed:null as number|null,proof:[] as string[]};
 if((r.data.mode==='INDEPENDENT')!==(r.data.movePath===null))return {status:'ERROR' as const,context:empty,issues:['독립 식사는 이동 없이, 연결 식사는 특정 이동을 선택해주세요.'],elapsed:null as number|null,proof:[] as string[]};
 const link=r.data,problem=mealRelationProblem(link,nodes);if(problem)return {status:'UNKNOWN' as const,context:empty,issues:[problem],elapsed:null as number|null,proof:[] as string[]};
 const node=nodes.find(n=>setPathKey(n.path)===setPathKey(link.mealPath))!,meal=t.data.bindings.find(b=>setPathKey(b.path)===setPathKey(link.mealPath)),move=link.movePath?t.data.bindings.find(b=>setPathKey(b.path)===setPathKey(link.movePath!)):null;
 const context:PhraseContext={...phraseContextFromNode(node,nodes),...empty};
 const proof=[`${t.data.kind==='TRIAL'?'시험 문맥':'실행 문맥'} · 식사 ${setPathKey(link.mealPath)} → 이동 ${link.movePath?setPathKey(link.movePath):'연결 없음'}`,MEAL_RELATION_MODES[link.mode]];
 let elapsed:number|null=null;
 if(!meal)issues.push('선택 식사의 시험 근거가 없습니다.');
 if(link.mode==='INDEPENDENT'){context.relation='INDEPENDENT';return {status:issues.length?'UNKNOWN' as const:'READY' as const,context,issues,elapsed,proof};}
 if(!move)issues.push('명시적으로 연결한 이동의 근거가 없습니다. 다른 이동으로 대체하지 않습니다.');
 if(!meal||!move)return {status:'UNKNOWN' as const,context,issues,elapsed,proof};
 const a=move.participants,b=meal.participants;
 if(!a||!b)issues.push('실제 참여자 식별자 근거가 미정입니다. 인원수·조 이름으로 동일 판정하지 않습니다.');
 else{const same=a.length===b.length&&b.every(id=>a.includes(id)),subset=b.every(id=>a.includes(id));context.participants=same?'SAME':subset?'PARTIAL':'DIFFERENT';proof.push(`참여자: 이동 ${a.length}명 / 식사 ${b.length}명 · ${context.participants}`);if(!subset||link.participation==='SAME'&&!same)issues.push('선언한 참여 범위와 실제 참여자 연결이 충돌합니다.');}
 const {start:ms,end:me}=move,{start:fs,end:fe}=meal;context.arrival=me;context.start=fs;context.end=fe;
 if(ms===null||me===null||fs===null||fe===null)issues.push('연결 이동·식사의 시각 근거가 미정입니다.');
 else{
  if(link.mode==='AFTER'&&fs<me)issues.push('도착 후 식사가 이동 도착보다 빠릅니다.');
  if(link.mode==='IN_VEHICLE'&&(fs<ms||fe>me))issues.push('차내 식사 구간이 연결 이동 구간 안에 있지 않습니다.');
  if(link.mode==='STOP'&&(fs<ms||fe>me))issues.push('정차 식사 구간이 연결 이동 구간 안에 있지 않습니다.');
  context.duration=fe-fs;
  // The linked travel interval includes its declared stop. Never add it a second time.
  elapsed=link.mode==='AFTER'?fe-ms:me-ms;
  proof.push(`이동 ${ms}~${me}분 / 식사 ${fs}~${fe}분 · 같은 기준일`,link.mode==='STOP'?`정차 식사 ${fe-fs}분은 이동 구간 안의 정차시간이며 운행과 동시로 보지 않습니다.`:link.mode==='IN_VEHICLE'?`차내 식사 ${fe-fs}분은 운행과 동시 진행합니다.`:'도착 후 식사 구간을 별도로 유지합니다.');
 }
 if(link.mode==='STOP'&&!meal.startPlace)issues.push('정차 식사 장소의 고정 참조가 없습니다.');
 if(link.mode==='STOP'&&meal.startPlace)proof.push(`정차 장소 ${meal.startPlace.name} · ${meal.startPlace.id} v${meal.startPlace.version}`);
 if(link.mode==='AFTER'){
  if(!move.endPlace||!meal.startPlace)issues.push('도착지 또는 식사 장소의 고정 참조가 없습니다.');
  else if(move.endPlace.id!==meal.startPlace.id)issues.push('이동 도착지와 식사 장소가 다릅니다. 추가 이동 관계를 확인해주세요.');
 }
 if(move.endPlace){context.destination=move.endPlace.name;proof.push(`연결 이동 도착지 ${move.endPlace.name} · ${move.endPlace.id} v${move.endPlace.version}`);}
 else if(link.mode==='AFTER')context.destination=null;
 context.relation=link.mode==='AFTER'?'AFTER':'DURING';
 return {status:issues.length?'UNKNOWN' as const:'READY' as const,context,issues,elapsed:issues.length?null:elapsed,proof};
}
