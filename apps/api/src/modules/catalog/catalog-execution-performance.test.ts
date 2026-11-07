import {describe,expect,it} from 'vitest';
import {readExecutionPlans,summarizeExecutionPerformance} from './catalog-execution-performance';

const minute=(iso:string)=>Date.parse(iso)/60000;
const start=minute('2026-09-17T23:30:00Z');
const end=start+60;
const now=end+1;
const plan=(i:number)=>({useId:'use',revision:2,executionId:String(i),start,end,memberIds:['A'],plannedNonParticipants:0});
const outcome=(i:number,kind='COMPLETED')=>({...plan(i),kind:'OUTCOME',outcome:kind});
const iso=(value:number)=>new Date(value*60000).toISOString();

describe('실행 결과와 집계 분모',()=>{
 it('기획 예시의 수행 9건, 불가 1건, 기록 누락 2건과 두 분모를 재현한다',()=>{
  const records=[75,60,50,55,60,65,70,85].map((duration,i)=>({
   ...outcome(i),actualStart:iso(start+5),actualEnd:iso(start+5+duration),
  }));
  const result=summarizeExecutionPerformance(Array.from({length:12},(_,i)=>plan(i)),end+90,
   [...records,{...records[0],actualStart:'2026-09-18T08:35:00+09:00'},outcome(8),
    {...outcome(9,'UNABLE'),reason:'현장 폐쇄'},{...plan(10),kind:'VISIT'}],0,0);
  expect(result.statuses).toMatchObject({COMPLETED:9,UNABLE:1,MISSING:2});
  expect(result).toMatchObject({planned:12,actualAverage:65,plannedAverage:60,timeSamples:8,overruns:4,
   lateStarts:8,outcomeSamples:10,unable:1,participantExecutions:9,participantSamples:9});
  expect(result.exclusions).toMatchObject({duplicateRecords:1,visitOnlyRecords:1,missingTime:1});
 });

 it('계획 개정·다른 조·결과 충돌을 배제하고 예정과 미연동을 누락과 구분한다',()=>{
  const plans=[plan(0),plan(1),plan(2),plan(3),{...plan(4),end:now+1},
   {...plan(5),memberIds:[],plannedNonParticipants:2},plan(6),plan(7)];
  const report=summarizeExecutionPerformance(plans,now,[
   {...outcome(0),revision:3},{...outcome(1),memberIds:['B']},
   outcome(2),{...outcome(2,'UNABLE'),reason:'현장 폐쇄'},outcome(3,'PARTIAL'),
   {...outcome(6),actualStart:iso(start+1),actualEnd:iso(end+1)},outcome(7,'IN_PROGRESS'),
  ],2,3);
  expect(report.statuses).toMatchObject({MISSING:2,UPCOMING:1,REVIEW:1,PARTIAL:1,PLANNED_NON_PARTICIPATION:1,IN_PROGRESS:1});
  expect(report.exclusions).toMatchObject({unconfirmedPlan:2,reviewOrDraft:3,invalidLink:1,invalidParticipantScope:1,conflictingOutcome:1});
  expect(report).toMatchObject({overruns:0,unable:0,timeSamples:1,outcomeSamples:1,lateStarts:1});
  const missingFeed=summarizeExecutionPerformance(plans,now,null,0,0);
  expect(missingFeed).toMatchObject({sourceState:'UNINTEGRATED',overruns:null,unable:null,statuses:{MISSING:0,AWAITING_SOURCE:6}});
 });

 it('기록 필터와 페이지는 분모를 유지하고 실행 조건은 집계를 좁힌다',()=>{
  const places=[{id:'p1',name:'고정 장소',version:2}];
  const plans=Array.from({length:8},(_,i)=>({...plan(i),metadata:{elementVersion:2,placementPath:[String(i)],
   useName:'고정 사용본',type:i===7?'MEAL':'EXPERIENCE',places:i===7?[]:places}}));
  const feed=[{...outcome(0),actualStart:iso(start+5),actualEnd:iso(end+20)},
   {...outcome(7,'UNABLE'),reason:'시설 운영 중단'}];
  const second=summarizeExecutionPerformance(plans,now,feed,0,0,{executionPage:2});
  expect(second.records).toMatchObject({total:8,page:2,pages:2});
  expect(second.records.rows).toHaveLength(2);
  const delay=summarizeExecutionPerformance(plans,now,feed,0,0,{executionList:'DELAY'});
  expect(delay).toMatchObject({planned:8,outcomeSamples:2,timeSamples:1,unable:1,records:{total:1}});
  expect(delay.records.rows[0]).toMatchObject({executionId:'0',placementPath:['0'],durationDelta:15,startDelta:5,
   places,actual:{minutes:75,participants:1}});
  const activity=summarizeExecutionPerformance(plans,now,feed,0,0,{executionType:'EXPERIENCE',placeId:'p1',participation:'ASSIGNED',evidenceSource:'OUTCOME'});
  expect(activity).toMatchObject({planned:1,outcomeSamples:1,unable:0,records:{total:1}});
  const disconnected=summarizeExecutionPerformance(plans,now,null,0,0,{evidenceSource:'OUTCOME'});
  expect(disconnected).toMatchObject({planned:0,sourceState:'UNINTEGRATED',actualAverage:null,records:{total:0}});
 });

 it('예정 종료가 미정이어도 확인된 수행은 불가율 분모에 포함한다',()=>{
  const report=summarizeExecutionPerformance([{...plan(0),end:null},{...plan(1),end:null}],now,[
   {...outcome(0),actualStart:iso(start),actualEnd:iso(end)},
  ],0,0);
  expect(report).toMatchObject({outcomeSamples:1,timeSamples:0,unable:0,overruns:null,
   statuses:{PLAN_END_UNKNOWN:1,MISSING:0},exclusions:{missingTime:1}});
 });

 it('저장 여정은 고정 실행 경로와 실제 예정일을 쓰고 내부 배치와 미확정 개별값을 제외한다',()=>{
  const paths=[['block','element'],['block','element','child'],['block','other']];
  const snapshot={input:{mode:'LIVE',draftState:'READY',basisDate:'2026-09-17',timeZone:'Asia/Seoul',
   overrides:[{placementPath:paths[2],startAt:null}]},
   executions:paths.map((placementPath,i)=>({placementPath,executionId:String(i)})),
   journeyAnalysis:{events:[{path:paths[0],start:2010,end:2070,members:['A']},{path:paths[2],start:0,end:20,members:[]}]}};
  expect(readExecutionPlans(snapshot,'use',2,'JOURNEY',paths)).toEqual({
   plans:[{...plan(0),start:minute('2026-09-18T00:30:00Z'),end:minute('2026-09-18T01:30:00Z')}],unconfirmed:2,excluded:0,
  });
  expect(readExecutionPlans({...snapshot,input:{...snapshot.input,mode:'REVIEW'}},'use',2,'JOURNEY',paths))
   .toEqual({plans:[],unconfirmed:0,excluded:3});
 });
});
