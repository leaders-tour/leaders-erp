import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs';
import {db} from './p02-test-client.mjs';
import {CatalogCommandService} from '../../apps/api/src/modules/catalog/catalog-command.service';
import {CatalogJobService} from '../../apps/api/src/modules/catalog/catalog-job.service';
import {bulkPlan} from '../../apps/api/src/modules/catalog/catalog-bulk.service';
import {catalogPolicy} from '../../apps/api/src/modules/catalog/catalog-policy';
import {catalogUsageReport} from '../../apps/api/src/modules/catalog/catalog-usage.service';
import {catalogHistory} from '../../apps/api/src/modules/catalog/catalog-history.service';
import {compositionExport,compositionJob,compositionPlan,retryCompositionPayload} from '../../apps/api/src/modules/catalog/catalog-composition.service';
import {compositionColumns,compositionInputSchema,compositionScopeSchema,compositionRecords,csvWrite,type CompositionInput} from '../../packages/validation/src/index';

if(process.env.P04_SCREEN_PREVIEW!=='enabled'||process.env.P02_TEST_DATABASE!=='leaders_validation_p04_preview')throw Error('Fixed local preview database required');

try {
 const employee=await db.employee.findFirstOrThrow({where:{name:'P04 synthetic admin',role:'ADMIN'}});
 const commands=new CatalogCommandService(db,{employeeId:employee.id}),actor=await commands.resolvedActor();
 const jobs=new CatalogJobService(db,{employeeId:employee.id}),tag='[합성 P10.6 '+randomUUID().slice(0,8)+']',reason='P10.6 선택 부모 구성 검증';
 const csv=(rows:Record<string,unknown>[])=>csvWrite([Array.from(compositionColumns),...rows.map(r=>compositionColumns.map(k=>({formatVersion:'COMPOSITION1',...r})[k]??''))]);
 const input=(rows:Record<string,unknown>[])=>compositionInputSchema.parse({filename:'p10-6.csv',text:csv(rows),reason});
 const plan=(i:CompositionInput)=>compositionPlan(db,i,actor);
 async function command(operation:string,payload:Record<string,unknown>){
  const r=await commands.execute({requestId:randomUUID(),operation,payload:{...payload,reason}});
  assert.equal(r.status,'SUCCEEDED',r.errorMessage??'');
  return r;
 }
 async function apply(i:CompositionInput,planHash:string){
  const r=await command('COMPOSITION_CREATE_JOB',{input:i,planHash}),id=String((r.result as {id:string}).id);
  await jobs.run(id);
  const result=await compositionJob(db,id,actor);
  assert.equal(result.status,'SUCCEEDED',JSON.stringify(result));
  return result as typeof result & {result:{results:Array<{key:string;id:string;version:number}>}};
 }
 const leaf=(key:string,minutes:number)=>({record:'SOURCE',mode:'NEW',kind:'ELEMENT',key,name:tag+' '+key,definition:JSON.stringify({schemaVersion:1,type:'EXPERIENCE',action:'CAMEL',participation:'INHERIT',note:'',fields:{startLocation:{mode:'DEFERRED'},endLocation:{mode:'SAME_START'},countryRule:'DEFERRED',timezoneRule:'DEFERRED',provision:'PROVIDED',customerCharge:'INCLUDED',costMode:'DEFERRED',locationShape:'FIXED',sessionMode:'SINGLE',duration:{mode:'FIXED',amount:minutes,unit:'MIN'}}})});
 const setKeys=['set-a','set-b','set-c'];
 const fixture=input([
  leaf('original',30),leaf('replacement',45),
  ...setKeys.flatMap(key=>[{record:'PARENT',mode:'NEW',kind:'SET',key,name:tag+' '+key},
   {record:'PLACEMENT',key:key+'-p',parentKey:key,action:'ADD',childKey:'original'}]),
  {record:'PARENT',mode:'NEW',kind:'BLOCK',key:'block',name:tag+' block',dayCount:1},
  {record:'PLACEMENT',key:'block-p',parentKey:'block',action:'ADD',childKey:'set-a',startDay:1,startTime:'09:00',durationMinutes:30},
  {record:'PARENT',mode:'NEW',kind:'JOURNEY',key:'journey',name:tag+' journey',dayCount:1},
  {record:'PLACEMENT',key:'journey-p',parentKey:'journey',action:'ADD',childKey:'block'},
 ]);
 const initialPlan=await plan(fixture);
 assert.equal(initialPlan.counts.errors,0,JSON.stringify(initialPlan.results));
 const seeded=(await apply(fixture,initialPlan.planHash)).result.results;
 const result=(key:string)=>seeded.find(r=>r.key===key)!;
 const head=(kind:'ELEMENT'|'BLOCK'|'JOURNEY',id:string)=>db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind,entityId:id}},include:{currentVersion:true}});
 const child=result('replacement'),childHead=await head('ELEMENT',child.id);
 await command('PHRASE_RULES_SAVE',{kind:'ELEMENT',entityId:child.id,expectedVersionNumber:childHead.currentVersionNumber,defaultText:'기존 고객 문구',rules:{schemaVersion:1,priority:'FIRST_MATCH',rules:[{id:'rest-phrase',name:'휴식',enabled:true,scope:null,when:{kind:'ROW',field:'duration',op:'GTE',value:40},template:'여유 있게 휴식'}]}});
 const childUpdated=await head('ELEMENT',child.id);
 await command('LIFECYCLE',{kind:'ELEMENT',entityId:child.id,expectedRevision:childUpdated.revision,usageStatus:'ACTIVE',draftCompleteness:'READY'});

 const basis=async(kind:'ELEMENT'|'BLOCK'|'JOURNEY',key:string)=>{
  const h=await head(kind,result(key).id);
  return {id:h.entityId,version:h.currentVersionNumber!,revision:h.revision};
 };
 const scope={kind:'SET' as const,parents:await Promise.all(setKeys.slice(0,2).map(key=>basis('ELEMENT',key)))};
 const exportFor=(scope:NonNullable<CompositionInput['scope']>)=>db.$transaction(tx=>compositionExport(tx,{scope},actor));
 const exported=await exportFor(scope);
 await assert.rejects(()=>compositionPlan(db,fixture,{...actor,role:'STAFF'}),/관리자 권한/);
 const targets=Array.from({length:11},(_,i)=>({id:String(i),version:1,revision:1}));
 assert(compositionScopeSchema.safeParse({kind:'SET',parents:targets.slice(0,10)}).success);
 assert(!compositionScopeSchema.safeParse({kind:'SET',parents:targets}).success);

 assert.equal(exported.count,2);
 const exportedRecords=compositionRecords({filename:exported.filename,text:exported.text,reason,scope}).rows;
 const rows=exportedRecords.map(r=>r.values);
 const keepPlan=await plan({...input(rows),scope});
 assert.equal(keepPlan.counts.unchanged,2,JSON.stringify(keepPlan.results));

 const protectedParent=await head('ELEMENT',result('set-c').id);
 const protectedFile=await db.$transaction(tx=>compositionExport(tx,{kind:'SET',id:protectedParent.entityId},actor));
 const foreign=compositionRecords({filename:protectedFile.filename,text:protectedFile.text,reason}).placements[0]!.values;
 const replacements=rows.map(r=>r.record==='PLACEMENT'?{...r,action:'REPLACE',childKind:'ELEMENT',childId:child.id,childVersion:childUpdated.currentVersionNumber}:r);
 await assert.rejects(()=>plan({...input([...replacements,leaf('foreign-source',10)]),scope}),/선택한 부모/);
 await assert.rejects(()=>plan({...input(replacements.map(r=>r.key==='parent-2'?{...r,id:protectedParent.entityId}:r)),scope}),/선택한 부모/);
 await assert.rejects(()=>plan({...input(replacements),scope,excluded:[2]}),/선언된 부모|선택한 부모/);
 const invalid=await plan({...input(replacements.map(r=>r.key==='parent-2-p1'?{...r,placementId:foreign.placementId,path:foreign.path}:r)),scope});
 assert.equal(invalid.counts.errors,1,JSON.stringify(invalid.results));
 assert.match(invalid.results.find(r=>r.status==='ERROR')!.message!,/현재 부모에 없는 배치/);

 const protectedState=async()=>({
  sibling:await head('ELEMENT',protectedParent.entityId),child:await head('ELEMENT',child.id),original:await head('ELEMENT',result('original').id),
  otherBlock:await head('BLOCK',result('block').id),otherJourney:await head('JOURNEY',result('journey').id),
  uses:await db.catalogRootUse.findMany(),docs:await db.confirmationDocument.findMany(),contracts:await db.contractSubmission.findMany(),
 });
 const before=await protectedState(),versionsBefore=await db.catalogContentVersion.count();
 const scoped={...input(replacements),scope};
 const comparison=await plan(scoped);
 assert.equal(comparison.counts.update,2,JSON.stringify(comparison.results));
 assert(comparison.results.every(r=>r.review?.minutes===45&&r.review.candidates.some(c=>c.proposal==='여유 있게 휴식')),JSON.stringify(comparison.results));
 assert.deepEqual(await protectedState(),before);
 assert.equal(await db.catalogContentVersion.count(),versionsBefore);
 const applied=await apply(scoped,comparison.planHash);
 assert.equal(await db.catalogContentVersion.count(),versionsBefore+2);
 assert.deepEqual(await protectedState(),before);
 for(const target of scope.parents){
  const updated=await head('ELEMENT',target.id);
  const rows=await db.catalogVersionPlacement.findMany({where:{ownerKind:'ELEMENT',ownerEntityId:target.id,parentVersionNumber:updated.currentVersionNumber!}});
  assert.equal(rows[0]?.childEntityId,child.id);
  assert.equal(rows[0]?.childVersionNumber,childUpdated.currentVersionNumber);
  const history=await catalogHistory(db,{kind:'ELEMENT',entityId:target.id},actor);
  assert(history.rows.some(r=>r.id===applied.commandId),JSON.stringify(history));
 }
 await assert.rejects(()=>exportFor(scope),/기준이 바뀌었습니다/);
 const stale=await commands.execute({operation:'COMPOSITION_CREATE_JOB',requestId:randomUUID(),payload:{input:scoped,planHash:comparison.planHash,reason}});
 assert.equal(stale.status,'FAILED');
 const retry=await db.$transaction(tx=>retryCompositionPayload(tx,{input:scoped},undefined,reason,actor));
 assert.deepEqual(retry.payload.input.scope?.parents.map(p=>[p.id,p.version]),scope.parents.map(p=>[p.id,p.version+1]));
 await assert.rejects(()=>db.$transaction(tx=>retryCompositionPayload(tx,{input:scoped},protectedFile.text,reason,actor)),/선택한 부모|범위를 변경/);

 for(const kind of ['BLOCK','JOURNEY'] as const){
  const scope={kind,parents:[await basis(kind,kind.toLowerCase())]};
  const file=await exportFor(scope);
  const rows=compositionRecords({filename:file.filename,text:file.text,reason,scope}).rows.map(r=>r.values);
  const draft={...input(rows.map(r=>r.record==='PLACEMENT'?{...r,action:'UPDATE',...(kind==='BLOCK'?{durationMinutes:40}:{startTime:'10:00'})}:r)),scope};
  const p=await plan(draft);
  assert.equal(p.counts.update,1,JSON.stringify(p.results));
  assert(p.results[0]?.review,JSON.stringify(p.results));
  await apply(draft,p.planHash);
 }
 const policy=await catalogPolicy(db),limit=policy.maxBatchRows;
 const createRows=Array.from({length:limit+1},(_,i)=>({rowKey:'scale-'+i,name:tag+' scale '+i}));
 const scale={kind:'JOURNEY',scope:'SOURCE_DEFAULTS',action:'CREATE',creates:createRows.slice(0,limit),createValues:{dayCount:1,nightCount:0}};
 const started=performance.now(),batch=await bulkPlan(db,scale,actor),batchMs=Math.round(performance.now()-started);
 assert.equal(batch.counts.change,limit);
 await assert.rejects(()=>bulkPlan(db,{...scale,creates:createRows},actor));
 const original=result('original'),sourceCount=await db.catalogContentSource.count({where:{currentVersionNumber:{not:null}}});
 const usageStarted=performance.now();
 const usage=await db.$transaction(tx=>catalogUsageReport(tx,{kind:'ELEMENT',entityId:original.id},actor),{isolationLevel:'RepeatableRead',timeout:60000});
 assert(usage.owners.some(o=>o.id===protectedParent.entityId));
 assert(!usage.owners.some(o=>scope.parents.some(p=>p.id===o.id)));
 const usageMs=Math.round(performance.now()-usageStarted);
 const impact=await db.$transaction(tx=>catalogUsageReport(tx,{kind:'ELEMENT',entityId:scope.parents[0]!.id},actor),{isolationLevel:'RepeatableRead',timeout:60000});
 assert.deepEqual(impact.target.composition,{added:1,removed:1,changed:0});
 console.log(JSON.stringify({batchLimit:limit,batchPreviewMs:batchMs,sourceCount,usageMs}));

 const refreshed={...scope,parents:await Promise.all(setKeys.slice(0,2).map(key=>basis('ELEMENT',key)))};
 const screen=new URLSearchParams({scope:JSON.stringify(refreshed)});
 fs.writeFileSync(new URL('../../tmp/artifacts/validation-db/p10-6-scope.json',import.meta.url),JSON.stringify({url:'/dataset/composition-import?'+screen,parents:refreshed.parents,tag}));
 console.log('PASS selected SET parents only, existing child versions, sibling + downstream + documents/contracts unchanged, stale selection, foreign parent/placement, audited job, retry scope, recomputed SET/BLOCK/JOURNEY reviews');
}finally{await db.$disconnect();}
