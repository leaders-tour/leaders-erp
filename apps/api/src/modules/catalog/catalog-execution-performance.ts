import {
 blockInstantAtMinute,blockTimeSchema,resolveBlockTime,type CatalogExecutionPerformance,
} from '@tour/validation';
import {z} from 'zod';

const path=z.array(z.string()).min(1);
const members=z.array(z.string());
const storedPlan=z.object({
 input:z.object({
  mode:z.string(),draftState:z.string(),basisDate:z.string().date(),timeZone:z.string(),
  blockPlans:z.array(z.object({placementPath:z.array(z.string()),definition:z.unknown(),bindings:z.array(z.object({slotId:z.string(),memberId:z.string()})).default([])})).default([]),
  overrides:z.array(z.object({placementPath:path,startAt:z.unknown(),memberIds:z.unknown()})).default([]),
 }),
 executions:z.array(z.object({placementPath:path,executionId:z.string().min(1)})),
 blockContexts:z.array(z.object({slices:z.array(z.object({executionId:z.string(),memberIds:members}))})).default([]),
 journeyAnalysis:z.object({events:z.array(z.object({
  path,start:z.number().int().nullable(),end:z.number().int().nullable(),members:members.nullable(),
 }))}).optional(),
});

type Plan = {
 useId:string; revision:number; executionId:string; start:number; end:number|null; memberIds:string[]|null; plannedNonParticipants:number;
};
const outcomeTypes=['COMPLETED','UNABLE','PLANNED_NON_PARTICIPATION','PARTIAL','IN_PROGRESS','REMOVED','SUBSTITUTED'] as const;
const evidence=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('VISIT'),useId:z.string(),revision:z.number().int(),executionId:z.string()}),
 z.object({
  kind:z.literal('OUTCOME'),useId:z.string(),revision:z.number().int(),executionId:z.string(),
  outcome:z.enum(outcomeTypes),memberIds:members,reason:z.string().trim().min(1).optional(),
  actualStart:z.string().datetime({offset:true}).optional(),actualEnd:z.string().datetime({offset:true}).optional(),
 }),
]);
type Outcome=Extract<z.output<typeof evidence>,{kind:'OUTCOME'}>;
const key=(value:Pick<Plan,'useId'|'executionId'>)=>JSON.stringify([value.useId,value.executionId]);
const pathKey=(value:string[])=>JSON.stringify(value);

/** Current saved plans are candidates only. A result must cite the exact frozen revision. */
export function readExecutionPlans(snapshot:unknown,useId:string,revision:number,sourceKind:string,paths:string[][]){
 const parsed=storedPlan.safeParse(snapshot);
 if(!parsed.success)return {plans:[],unconfirmed:paths.length,excluded:0};
 const {input,executions,blockContexts,journeyAnalysis}=parsed.data;
 if(input.mode!=='LIVE'||input.draftState!=='READY')return {plans:[],unconfirmed:0,excluded:paths.length};

 const byPath=new Map(executions.map(row=>[pathKey(row.placementPath),row.executionId]));
 const overrides=new Set(input.overrides.filter(row=>row.startAt!==undefined||row.memberIds!==undefined).map(row=>pathKey(row.placementPath)));
 const bound=new Map<string,Set<string>>();
 for(const {slices} of blockContexts)for(const slice of slices){
  const ids=bound.get(slice.executionId)??new Set<string>();
  for(const id of slice.memberIds)ids.add(id);
  bound.set(slice.executionId,ids);
 }
 const nonParticipants=new Map<string,number>();
 for(const plan of input.blockPlans){
  const definition=blockTimeSchema.safeParse(plan.definition);
  if(!definition.success)continue;
  const bindings=new Map(plan.bindings.map(binding=>[binding.slotId,binding.memberId]));
  const events=new Map(definition.data.events.map(event=>[event.executionId,event.placementKey]));
  for(const row of definition.data.groups?.nonParticipants??[]){
   if(row.memberIds.every(id=>bindings.has(id))){
    nonParticipants.set(pathKey([...plan.placementPath,events.get(row.executionId)!]),row.memberIds.length);
   }
  }
 }
 const times=new Map<string,{start:number;end:number|null;memberIds:string[]|null}>();
 const clock={baseDate:input.basisDate,timezone:input.timeZone};
 if(sourceKind==='JOURNEY'){
  for(const event of journeyAnalysis?.events??[]){
   if(event.start===null)continue;
   try{
    times.set(pathKey(event.path),{start:blockInstantAtMinute(clock,event.start),end:event.end===null?null:blockInstantAtMinute(clock,event.end),memberIds:event.members});
   }catch{ /* Ambiguous civil time has no confirmed plan basis. */ }
  }
 }else if(sourceKind==='BLOCK'){
  const root=z.object({tree:z.object({nodes:z.tuple([z.object({content:z.object({blockTime:z.unknown()})})]).rest(z.unknown())})}).safeParse(snapshot);
  const definition=blockTimeSchema.safeParse(input.blockPlans.find(plan=>!plan.placementPath.length)?.definition
   ??(root.success?root.data.tree.nodes[0].content.blockTime:undefined));
  if(definition.success)for(const event of resolveBlockTime({...definition.data,...clock})){
   if(event.start===null||event.status==='INVALID'||event.status==='REVIEW_REQUIRED')continue;
   const path=pathKey([event.placementKey]),ids=bound.get(byPath.get(path)??'');
   times.set(path,{start:event.start,end:event.end,memberIds:ids?[...ids]:null});
  }
 }
 const plans:Plan[]=[];
 for(const placementPath of paths){
  const path=pathKey(placementPath),executionId=byPath.get(path),at=times.get(path);
  if(!executionId||!at||(at.end!==null&&at.end<at.start)||placementPath.some((_,i)=>overrides.has(pathKey(placementPath.slice(0,i+1)))))continue;
  plans.push({useId,revision,executionId,...at,plannedNonParticipants:nonParticipants.get(path)??0});
 }
 return {plans,unconfirmed:paths.length-plans.length,excluded:0};
}

/** A null feed has no result coverage. A loaded feed may still contain missing records. */
export function summarizeExecutionPerformance(
 plans:Plan[],now:number,feed:readonly unknown[]|null,unconfirmed:number,excluded:number,
):CatalogExecutionPerformance{
 const groups=new Map<string,Plan>();
 const outcomes=new Map<string,Map<string,Outcome>>();
 const exclusions={unconfirmedPlan:unconfirmed,reviewOrDraft:excluded,duplicateRecords:0,invalidLink:0,
  visitOnlyRecords:0,invalidParticipantScope:0,conflictingOutcome:0,missingTime:0};
 for(const plan of plans){
  if(groups.has(key(plan)))throw Error('Each execution needs one frozen plan revision');
  groups.set(key(plan),plan);
 }
 for(const raw of feed??[]){
  const parsed=evidence.safeParse(raw);
  if(!parsed.success){exclusions.invalidLink++;continue;}
  const row=parsed.data,plan=groups.get(key(row));
  if(!plan||row.revision!==plan.revision){exclusions.invalidLink++;continue;}
  if(row.kind==='VISIT'){exclusions.visitOnlyRecords++;continue;}
  const ids=[...new Set(row.memberIds)].sort();
  const needsMembers=['COMPLETED','UNABLE','PARTIAL','IN_PROGRESS'].includes(row.outcome);
  if((needsMembers&&!ids.length)||ids.some(id=>!plan.memberIds?.includes(id))){
   exclusions.invalidParticipantScope++;continue;
  }
  if(row.outcome==='UNABLE'&&!row.reason){exclusions.invalidLink++;continue;}
  const set=outcomes.get(key(row))??new Map<string,Outcome>();
  const signature=JSON.stringify([row.outcome,ids,row.reason??null,row.actualStart?Date.parse(row.actualStart):null,row.actualEnd?Date.parse(row.actualEnd):null]);
  if(set.has(signature))exclusions.duplicateRecords++;
  else set.set(signature,row);
  outcomes.set(key(row),set);
 }
 const statuses={COMPLETED:0,UNABLE:0,PLANNED_NON_PARTICIPATION:0,PARTIAL:0,IN_PROGRESS:0,REMOVED:0,SUBSTITUTED:0,MISSING:0,UPCOMING:0,AWAITING_SOURCE:0,PLAN_END_UNKNOWN:0,REVIEW:0};
 let timeSamples=0,actualTotal=0,plannedTotal=0,overruns=0,startSamples=0,lateStarts=0,participantExecutions=0,participantSamples=0;
 for(const [id,plan] of groups){
  const set=outcomes.get(id);
  if(set&&set.size>1){exclusions.conflictingOutcome++;statuses.REVIEW++;continue;}
  const row=set?.values().next().value;
  if(!row&&plan.memberIds?.length===0&&plan.plannedNonParticipants>0){statuses.PLANNED_NON_PARTICIPATION++;continue;}
  if(!row){
   if(plan.start>now||plan.end!==null&&plan.end>now)statuses.UPCOMING++;
   else if(feed===null)statuses.AWAITING_SOURCE++;
   else if(plan.end===null)statuses.PLAN_END_UNKNOWN++;
   else statuses.MISSING++;
   continue;
  }
  statuses[row.outcome]++;
  if(row.outcome!=='COMPLETED')continue;
  participantExecutions++;
  participantSamples+=new Set(row.memberIds).size;
  const start=row.actualStart?Date.parse(row.actualStart)/60000:null;
  const end=row.actualEnd?Date.parse(row.actualEnd)/60000:null;
  if(start!==null&&(end===null||end>=start)){startSamples++;if(start>plan.start)lateStarts++;}
  if(plan.end===null||start===null||end===null||end<start){exclusions.missingTime++;continue;}
  const actual=end-start,planned=plan.end-plan.start;
  timeSamples++;
  actualTotal+=actual;
  plannedTotal+=planned;
  if(actual>planned)overruns++;
 }
 const outcomeSamples=statuses.COMPLETED+statuses.UNABLE;
 return {
  planState:groups.size?'VALUE':unconfirmed?'MISSING_DATA':'FILTER_EMPTY',
  sourceState:feed===null?'UNINTEGRATED':outcomeSamples||outcomes.size?'VALUE':'MISSING_DATA',
  planned:groups.size,plansWithNonParticipants:plans.filter(plan=>plan.plannedNonParticipants>0).length,statuses,exclusions,participantExecutions,participantSamples,
  outcomeSamples,timeSamples,startSamples,
  actualAverage:timeSamples?actualTotal/timeSamples:null,plannedAverage:timeSamples?plannedTotal/timeSamples:null,
  overruns:timeSamples?overruns:null,lateStarts:startSamples?lateStarts:null,unable:outcomeSamples?statuses.UNABLE:null,
 };
}
