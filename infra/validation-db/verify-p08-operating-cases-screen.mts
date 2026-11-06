import assert from 'node:assert/strict';
import fs from 'node:fs';
import {db} from './p02-test-client.mjs';
import {CatalogUseService} from '../../apps/api/src/modules/catalog/catalog-use.service';
import {CatalogCommandService} from '../../apps/api/src/modules/catalog/catalog-command.service';
import {previewJourneyAnalysis} from '../../apps/api/src/modules/catalog/catalog-journey-analysis.service';
if(process.env.P04_SCREEN_PREVIEW!=='enabled'||process.env.P02_TEST_DATABASE!=='leaders_validation_p04_preview')throw Error('Dedicated local preview only');
try {
 const f=JSON.parse(fs.readFileSync(new URL('../../tmp/artifacts/validation-db/p08-5-fixtures.json',import.meta.url),'utf8'));
 const employee=await db.employee.findFirstOrThrow({where:{name:'P04 synthetic admin',role:'ADMIN'}}),actor=await new CatalogCommandService(db,{employeeId:employee.id}).resolvedActor();
 for(const c of f.cases){
  const u=await new CatalogUseService(db).get(c.useId,undefined,actor),input=(u.revision.snapshot as any).input;
  assert.equal(u.currentRevisionNumber,c.revision+1,`${c.code} must have one UI save`);
  assert.ok(input.journeyDraft.name.includes(c.code));
  const r=await previewJourneyAnalysis(db,{journeyId:c.journey,version:u.revision.baseVersionNumber,useId:c.useId,expectedRevision:u.currentRevisionNumber,draft:input.journeyDraft,use:input},actor);
  if(c.code==='G01'){assert.equal(r.events.find(e=>e.name.includes('사전 숙박'))!.travelers!.length,2);assert.equal(r.events.find(e=>e.name.includes('05시 공동'))!.travelers!.length,6);}
  if(c.code==='G02'){assert.equal(r.events.find(e=>e.name.includes('ATV 60분'))!.travelers!.length,4);assert.equal(r.events.find(e=>e.name.includes('자유시간 80분'))!.travelers!.length,2);assert.equal(r.issues.some(i=>i.code==='PARTICIPATION'),false);}
  if(c.code==='G03'){
   assert.equal(r.state,'ERROR');assert.ok(r.issues.some(i=>i.code==='PARTICIPATION'&&i.state==='ERROR'));assert.equal(input.draftState,'DRAFT');
   assert.equal(r.events.find(e=>e.name.includes('야간열차 이동'))!.members!.length,5);
   const draft=structuredClone(input.journeyDraft),edit=draft.blockEdits[0],road=r.events.find(e=>e.name.includes('도로 이동'))!,event=edit.definition.events.find((e:any)=>e.placementKey===road.path[1]);
   edit.removedPlacementIds.push(road.path[1]);edit.placements=edit.placements.filter((p:any)=>(p.placementId??p.clientKey)!==road.path[1]);
   edit.definition.events=edit.definition.events.filter((e:any)=>e.executionId!==event.executionId);
   for(const key of ['targets','nonParticipants','locations'])edit.definition.groups[key]=edit.definition.groups[key].filter((e:any)=>e.executionId!==event.executionId);
   edit.definition.analysis.includedExecutionIds=edit.definition.analysis.includedExecutionIds.filter((id:string)=>id!==event.executionId);
   edit.definition.resources.assignments=edit.definition.resources.assignments.filter((e:any)=>e.executionId!==event.executionId);
   const changed=structuredClone(input);changed.journeyDraft=draft;changed.blockPlans.find((p:any)=>p.placementPath[0]===road.path[0]).definition=edit.definition;
   const missing=await previewJourneyAnalysis(db,{journeyId:c.journey,version:u.revision.baseVersionNumber,useId:c.useId,expectedRevision:u.currentRevisionNumber,draft,use:changed},actor);
   assert.ok(missing.issues.some(i=>i.message==='연속 참여 활동의 도착·출발 장소가 다릅니다. 빈 시간을 이동 완료로 처리하지 않습니다.'&&!r.issues.some(old=>old.message===i.message&&JSON.stringify(old.path)===JSON.stringify(i.path))),'missing car transfer must produce a new location issue');
   assert.deepEqual((await new CatalogUseService(db).get(c.useId,undefined,actor)).revision,u.revision);
  }
 }
 for(const s of [...f.sourceHeads,...f.sourceJourneys.map((j:any)=>({...j,kind:'JOURNEY'}))])assert.equal((await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:s.kind,entityId:s.id}}})).currentVersionNumber,s.version);
 console.log('PASS P08.5 UI saved all3 once, fresh service requery, G01 2+4/6, G02 4/2, G03 conflict DRAFT/5 train seats; missing car road produces location check without writes; source versions unchanged');
}finally{await db.$disconnect();}
