import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs';
import {db} from './p02-test-client.mjs';
import {CatalogTelemetryService} from '../../apps/api/src/modules/catalog/catalog-telemetry.service';
import {catalogPerformance} from '../../apps/api/src/modules/catalog/catalog-performance.service';
import {canonical,hash,CatalogVersionService} from '../../apps/api/src/modules/catalog/catalog-version.service';
import type {CatalogResolvedActor} from '../../apps/api/src/modules/catalog/catalog-command.types';

if(process.env.P04_SCREEN_PREVIEW!=='enabled'||process.env.P02_TEST_DATABASE!=='leaders_validation_p04_preview')throw Error('Isolated local preview DB required');
const rollback=new Error('P11_PERFORMANCE_ROLLBACK');
try{
 const counts=()=>Promise.all([db.catalogContentVersion.count(),db.catalogUseRevision.count(),db.confirmationDocument.count(),db.catalogCommandAudit.count(),db.catalogTelemetryOccurrence.count(),db.contractDocumentStatus.count(),db.planVersion.count(),db.catalogTelemetrySegmentVersion.count()]);
 const before=await counts();
 await assert.rejects(db.$transaction(async tx=>{
  async function staff():Promise<CatalogResolvedActor>{
   const row=await tx.employee.create({data:{email:`p11-${randomUUID()}@example.invalid`,passwordHash:'synthetic',name:'P11 fixture staff',role:'STAFF'}});
   return {key:row.id,employeeId:row.id,systemActor:null,role:'STAFF'};
  }
  const actor=await staff(),other=await staff();
  const name='[합성 P11.1] 동일 이름 요소';
  async function element(){
   const native=await tx.catalogElement.create({data:{code:'p11-'+randomUUID(),name,kind:'MIXED'}});
   await new CatalogVersionService(tx).capture({kind:'ELEMENT',entityId:native.id,expectedVersionNumber:null,reason:'P11.1 로컬 검증'});
   return native.id;
  }
  const entityId=await element(),sameName=await element();
  const first=await tx.catalogContentVersion.findFirstOrThrow({where:{sourceKind:'ELEMENT',sourceEntityId:entityId}});
  await tx.catalogElement.update({where:{id:entityId},data:{name:name+' 개정'}});
  const second=await new CatalogVersionService(tx).capture({kind:'ELEMENT',entityId,expectedVersionNumber:first.number,reason:'P11.1 다음 원본 버전'});
  assert(second?.currentVersionNumber&&second.currentVersionNumber!==first.number);
  const v2=second.currentVersionNumber;
  const source=await tx.catalogContentSource.findFirstOrThrow({where:{kind:'BLOCK',currentVersionNumber:{not:null}}});
  const createdAt=new Date('2026-09-16T23:30:00Z');
  const firstQuery=await catalogPerformance(tx,{entityId},actor);
  assert.equal(firstQuery.usage.metric.state,'MISSING_DATA');
  assert.equal(firstQuery.documents.metric.state,'MISSING_DATA');
  assert(firstQuery.usage.metric.count===null);
  assert.equal(firstQuery.external.estimate.state,'MISSING_DATA');
  assert.equal(firstQuery.external.contract.state,'MISSING_DATA');
  assert(Object.values(firstQuery.external).every(m=>m.count===null));
  async function use(employeeId:string){
   return tx.catalogRootUse.create({data:{ownerEmployeeId:employeeId,sourceKind:'BLOCK',sourceEntityId:source.entityId,createdAt}});
  }
  const u=await use(actor.employeeId!),hidden=await use(other.employeeId!);
  const makeNode=(id:string,versionNumber:number,placementPath:string[])=>({kind:'ELEMENT',entityId:id,versionNumber,placementPath,content:{name}});
  async function revision(useId:string,number:number,nodes:unknown[],validHash=true,execution?:{input:unknown;executions:unknown[];blockTime:unknown}){
   const snapshot=canonical({...(execution?{input:execution.input,executions:execution.executions}:{}),tree:{nodes:[{kind:'BLOCK',entityId:source.entityId,versionNumber:source.currentVersionNumber,placementPath:[],content:{name:'P11 실제 저장 구조 시험',...(execution?{blockTime:execution.blockTime}:{})}},...nodes],issues:[]}});
   await tx.catalogUseRevision.create({data:{useId,number,sourceKind:'BLOCK',sourceEntityId:source.entityId,baseVersionNumber:source.currentVersionNumber!,snapshot,contentHash:validHash?hash(snapshot):'0'.repeat(64)}});
   await tx.catalogRootUse.update({where:{id:useId},data:{currentRevisionNumber:number}});
  }
  await revision(u.id,1,[makeNode(entityId,first.number,['first'])]);
  await revision(u.id,2,[makeNode(entityId,first.number,['first']),makeNode(entityId,first.number,['repeat'])]);
  await revision(u.id,3,[makeNode(entityId,v2,['first'])]);
  await revision(hidden.id,1,[makeNode(entityId,first.number,['hidden'])]);

  const input={entityId,version:first.number,from:'2026-09-17',to:'2026-09-17'};
  const user=await tx.user.create({data:{name:'P11 local fixture'}});
  const trip=await tx.confirmedTrip.create({data:{userId:user.id,travelStart:createdAt}});
  const trace={schemaVersion:1,source:{kind:'BLOCK',entityId:source.entityId,version:source.currentVersionNumber},use:{id:u.id,revision:2}};
  const proof=await tx.confirmationDocument.create({data:{confirmedTripId:trip.id,versionNumber:1,status:'PUBLISHED',publishedAt:createdAt,createdByEmployeeId:actor.employeeId,snapshot:{catalogTrace:trace}}});
  await tx.confirmationDocument.create({data:{confirmedTripId:trip.id,versionNumber:2,status:'ARCHIVED',publishedAt:createdAt,createdByEmployeeId:actor.employeeId,snapshot:{text:name}}});
  await tx.confirmationDocument.create({data:{confirmedTripId:trip.id,versionNumber:3,status:'PUBLISHED',publishedAt:createdAt,createdByEmployeeId:actor.employeeId,snapshot:{catalogTrace:{...trace,source:{...trace.source,version:999999}}}}});
  await tx.confirmationDocument.create({data:{confirmedTripId:trip.id,versionNumber:4,status:'DRAFT',createdByEmployeeId:actor.employeeId,snapshot:{catalogTrace:trace}}});
  const result=await catalogPerformance(tx,input,actor);
  assert.equal(result.usage.metric.count,1);
  assert.deepEqual(result.usage.rows.map(row=>[row.id,row.revision,row.placements,row.matchingRevisions]),[[u.id,2,2,2]]);
  assert.deepEqual(result.documents.rows.map(row=>row.id),[proof.id]);
  assert.deepEqual([result.documents.metric.count,result.documents.unlinked,result.documents.unchecked],[1,1,1]);
  assert.equal(result.external.departure.state,'UNINTEGRATED');
  const filtered=await catalogPerformance(tx,{...input,zone:'UTC'},actor);
  assert.equal(filtered.usage.metric.state,'FILTER_EMPTY');
  assert.equal(filtered.usage.metric.count,null);
  assert.equal(filtered.documents.metric.state,'FILTER_EMPTY');
  assert.deepEqual((await catalogPerformance(tx,{entityId,version:v2},actor)).usage.rows.map(row=>row.revision),[3]);
  const zero=(await catalogPerformance(tx,{entityId:sameName},actor)).usage.metric;
  assert.equal(zero.state,'ZERO');assert.equal(zero.count,0);
  await assert.rejects(()=>catalogPerformance(tx,{entityId,version:999999},actor),/버전이 없습니다/);
  await assert.rejects(()=>catalogPerformance(tx,{entityId,from:'2026-02-30'},actor),/조회 기간/);
  const regionSet=await tx.regionSet.create({data:{name:'P11 local set',signature:randomUUID()}});
  const plan=await tx.plan.create({data:{userId:user.id,regionSetId:regionSet.id,title:'P11 local plan',documentNumberBase:randomUUID()}});
  const estimate=await tx.planVersion.create({data:{planId:plan.id,regionSetId:regionSet.id,versionNumber:1,variantType:'basic',totalDays:1}});
  await tx.confirmationDocument.update({where:{id:proof.id},data:{planVersionId:estimate.id}});
  await tx.confirmationDocument.create({data:{confirmedTripId:trip.id,versionNumber:5,status:'ARCHIVED',
   publishedAt:createdAt,createdByEmployeeId:actor.employeeId,planVersionId:estimate.id,snapshot:{catalogTrace:trace}}});
  const auto=await tx.contractDocumentStatus.create({data:{documentNumberNorm:randomUUID(),matchedPlanVersionId:estimate.id,
   status:'COMPLETED',submittedCount:1}});
  const noManual=await catalogPerformance(tx,input,actor);
  assert.equal(noManual.external.estimate.count,1);
  assert.equal(noManual.external.contract.state,'UNINTEGRATED');
  const manual=await tx.contractDocumentStatus.create({data:{documentNumberNorm:randomUUID(),manualMatchedPlanVersionId:estimate.id,
   manualMatchedAt:createdAt,manualMatchedByEmployeeId:actor.employeeId,status:'IN_PROGRESS',submittedCount:1}});
  assert.equal((await catalogPerformance(tx,input,actor)).external.contract.state,'ZERO');
  await tx.contractDocumentStatus.update({where:{id:manual.id},data:{status:'COMPLETED'}});
  await tx.contractDocumentStatus.update({where:{id:manual.id},data:{manualMatchedAt:new Date('2030-01-01T00:00:00Z')}});
  assert.equal((await catalogPerformance(tx,input,actor)).external.contract.state,'MISSING_DATA');
  await tx.contractDocumentStatus.update({where:{id:manual.id},data:{manualMatchedAt:createdAt}});
  const linked=await catalogPerformance(tx,input,actor);
  assert.equal(linked.external.contract.count,1);
  assert.deepEqual(linked.linkedEvidence.contracts.map(row=>row.id),[manual.id]);
  assert(!linked.linkedEvidence.contracts.some(row=>row.id===auto.id));
  assert.deepEqual(linked.linkedEvidence.estimates.map(row=>row.id),[estimate.id]);
  const hiddenEvidence=await catalogPerformance(tx,input,other);
  assert.equal(hiddenEvidence.linkedEvidence.estimates.length,0);
  assert.equal(hiddenEvidence.linkedEvidence.contracts.length,0);
  const paths=['first','repeat'];
  const planNodes=paths.map((path,i)=>({...makeNode(entityId,v2,[path]),
   content:{name,elementDefinition:{type:i===0?'EXPERIENCE':'MEAL'}},
   references:i===0?[{fieldPath:'elementDefinition.fields.startLocation',referenceKind:'PLACE',referenceEntityId:'frozen-place',
    referenceVersionNumber:2,content:{name:'고정 장소'}}]:[],
  }));
  await revision(u.id,4,planNodes,true,{
   input:{mode:'LIVE',draftState:'READY',basisDate:'2026-10-03',timeZone:'Asia/Seoul'},
   executions:paths.map(placement=>({placementPath:[placement],executionId:hash(placement)})),
   blockTime:{schemaVersion:1,dayCount:2,timezone:'Asia/Seoul',baseDate:null,
    events:paths.map(placementKey=>({placementKey,executionId:randomUUID(),
     start:{mode:'FIXED',day:1,minute:1410},end:{mode:'UNSET'},durationMinutes:60}))},
  });
  const scheduled=await catalogPerformance(tx,{entityId,version:v2,from:'2026-10-03',to:'2026-10-03',zone:'Asia/Seoul'},actor);
  assert.equal(scheduled.usage.metric.state,'FILTER_EMPTY');
  assert.deepEqual([scheduled.execution.planned,scheduled.execution.statuses.AWAITING_SOURCE,scheduled.execution.statuses.MISSING],[2,2,0]);
  assert.equal(scheduled.execution.sourceState,'UNINTEGRATED');
  assert.equal(scheduled.execution.actualAverage,null);
  const scopedInput={entityId,version:v2,from:'2026-10-03',to:'2026-10-03',zone:'Asia/Seoul'};
  const selected=await catalogPerformance(tx,{...scopedInput,executionType:'EXPERIENCE',placeId:'frozen-place',participation:'UNKNOWN'},actor);
  assert.equal(selected.execution.planned,1);
  const row=selected.execution.records.rows[0]!;
  assert.deepEqual([row.useId,row.revision,row.elementVersion,row.placementPath,row.actual,row.plannedMinutes],
   [u.id,4,v2,['first'],null,60]);
  assert.deepEqual(row.places,[{id:'frozen-place',name:'고정 장소',version:2}]);
  assert.deepEqual(selected.execution.options.types,['EXPERIENCE','MEAL']);
  const outcomeOnly=await catalogPerformance(tx,{...scopedInput,evidenceSource:'OUTCOME'},actor);
  assert.deepEqual([outcomeOnly.execution.planned,outcomeOnly.execution.sourceState],[0,'UNINTEGRATED']);
  assert.deepEqual(outcomeOnly.usage,scheduled.usage);
  const list=await catalogPerformance(tx,{...scopedInput,executionList:'UNABLE'},actor);
  assert.equal(list.execution.records.total,0);
  assert.equal(list.execution.planned,2);
  const publishedBefore=await tx.confirmationDocument.findUniqueOrThrow({where:{id:proof.id}});
  await tx.catalogElement.update({where:{id:entityId},data:{customerText:'새 원본 문구',durationText:'75분'}});
  await new CatalogVersionService(tx).capture({kind:'ELEMENT',entityId,expectedVersionNumber:v2,reason:'P11.3 기존 근거 보호 검증'});
  const rerun=await catalogPerformance(tx,scopedInput,actor);
  assert.deepEqual(rerun.execution,scheduled.execution);
  assert.deepEqual(await tx.confirmationDocument.findUniqueOrThrow({where:{id:proof.id}}),publishedBefore);
  const nextDay=await catalogPerformance(tx,{entityId,version:v2,from:'2026-10-04',to:'2026-10-04',zone:'Asia/Seoul'},actor);
  assert.equal(nextDay.execution.planned,0);
  const policy=await tx.catalogTelemetryPolicy.findFirstOrThrow({where:{status:'APPROVED'},orderBy:{version:'desc'}});
  const place=(await new CatalogTelemetryService(tx).places()).find(p=>p.usageStatus==='ACTIVE')!;
  assert(place?.factHash);
  const fieldScope={rootUseId:u.id,rootRevision:4};
  const projectId=randomUUID();
  async function endpoint(){
   const occurrence=await tx.catalogTelemetryOccurrence.create({data:{projectId,physicalKey:hash(randomUUID()),context:fieldScope}});
   const content=canonical({});
   await tx.catalogTelemetryEvidence.create({data:{occurrenceId:occurrence.id,generation:1,content,contentHash:hash(content)}});
   await tx.catalogTelemetryOccurrence.update({where:{id:occurrence.id},data:{latestEvidence:1}});
   await tx.catalogTelemetryDecision.create({data:{occurrenceId:occurrence.id,number:1,evidenceGeneration:1,
    policyVersion:policy.version,employeeId:actor.employeeId!,content,contentHash:hash(content)}});
   await tx.catalogTelemetryOccurrence.update({where:{id:occurrence.id},data:{latestDecision:1}});
   return {id:occurrence.id,evidence:1,decision:1,placeId:place.id,placeFactHash:place.factHash};
  }
  const from=await endpoint(),to=await endpoint();
  const segment=await tx.catalogTelemetrySegment.create({data:{fromOccurrenceId:from.id,toOccurrenceId:to.id,pairKey:hash(randomUUID())}});
  const start=Date.parse(row.plannedStart);
  const fieldContent=canonical({scope:fieldScope,from,to,policyVersion:policy.version,stopAssessment:{fromEvidence:1,toEvidence:1},
   stops:[
    {id:'confirmed',executionId:row.executionId,confirmed:true,start,end:start+600000,reason:'SIGHTSEEING'},
    {id:'unconfirmed',executionId:row.executionId,confirmed:false,start,end:start+600000,reason:'OTHER'},
    {id:'other-execution',executionId:'wrong-id',confirmed:true,start,end:start+600000,reason:'OTHER'},
   ]});
  await tx.catalogTelemetrySegmentVersion.create({data:{segmentId:segment.id,number:1,content:fieldContent,contentHash:hash(fieldContent)}});
  await tx.catalogTelemetrySegment.update({where:{id:segment.id},data:{latestRevision:1}});
  const withField=await catalogPerformance(tx,scopedInput,actor);
  assert.equal(withField.linkedEvidence.field.state,'VALUE');
  assert.deepEqual(Object.values(withField.linkedEvidence.field.stops).flat().map(stop=>stop.stopId),['confirmed']);
  assert.equal(withField.execution.sourceState,'UNINTEGRATED');
  assert.equal(withField.execution.timeSamples,0);
  assert.equal(withField.execution.outcomeSamples,0);
  assert.equal(withField.execution.actualAverage,null);
  const held=canonical({manual:{hold:{value:true}}});
  await tx.catalogTelemetryDecision.create({data:{occurrenceId:from.id,number:2,evidenceGeneration:1,
   policyVersion:policy.version,employeeId:actor.employeeId!,content:held,contentHash:hash(held)}});
  await tx.catalogTelemetryOccurrence.update({where:{id:from.id},data:{latestDecision:2}});
  assert.equal((await catalogPerformance(tx,scopedInput,actor)).linkedEvidence.field.state,'MISSING_DATA');
  await revision(u.id,5,[makeNode(entityId,v2,['first'])],false);
  const damaged=await catalogPerformance(tx,input,actor);
  assert.equal(damaged.usage.metric.state,'FAILED');
  assert.equal(damaged.usage.metric.count,null);
  assert.equal(damaged.documents.metric.count,2);
  throw rollback;
 },{isolationLevel:'RepeatableRead',timeout:60000}),error=>error===rollback);
 const employee=await db.employee.findFirstOrThrow({where:{name:'P04 synthetic admin',role:'ADMIN'}});
 const fixture=JSON.parse(fs.readFileSync(new URL('../../tmp/artifacts/validation-db/p08-6-fixtures.json',import.meta.url),'utf8'));
 const saved=await db.catalogRootUse.findUniqueOrThrow({where:{id:fixture.useId},include:{currentRevision:true}});
 const tree=(saved.currentRevision!.snapshot as unknown as {tree:{nodes:Array<{kind:string;entityId:string;versionNumber:number}>}}).tree;
 const example=tree.nodes.find(n=>n.kind==='ELEMENT')!;
 const result=await db.$transaction(tx=>catalogPerformance(tx,{entityId:example.entityId,version:example.versionNumber},{key:employee.id,employeeId:employee.id,systemActor:null,role:'ADMIN'}),{isolationLevel:'RepeatableRead',timeout:60000});
 assert(result.usage.rows.some(row=>row.id===saved.id),JSON.stringify(result.usage.metric));
 assert.notEqual(result.documents.metric.state,'FAILED',JSON.stringify(result.documents.metric));
 assert.deepEqual(await counts(),before);
 console.log(JSON.stringify({fixtureElementId:example.entityId,fixtureVersion:example.versionNumber,fixtureName:result.target.name,uses:result.usage.metric,documents:result.documents.metric}));
 console.log('PASS historical revisions, repeated placements, authorized scope, date boundaries, exact IDs, document trace, planned execution date, detail filters and frozen evidence, explicit quote and contract links, scoped stop evidence, distinct metric states and rollback');
}finally{await db.$disconnect();}
