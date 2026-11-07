import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {db} from './p02-test-client.mjs';
import {CatalogCommandService} from '../../apps/api/src/modules/catalog/catalog-command.service';
import {CatalogJobService} from '../../apps/api/src/modules/catalog/catalog-job.service';
import {compositionPlan,compositionExport,compositionJob} from '../../apps/api/src/modules/catalog/catalog-composition.service';
import {compositionColumns,csvWrite,parseCatalogCsv} from '../../packages/validation/src/index';
if(process.env.P04_SCREEN_PREVIEW!=='enabled'||process.env.P02_TEST_DATABASE!=='leaders_validation_p04_preview')throw Error('Fixed local validation DB only');
try{await(async()=>{
const e=await db.employee.findFirstOrThrow({where:{name:'P04 synthetic admin'}}),c=new CatalogCommandService(db,{employeeId:e.id}),actor=await c.resolvedActor(),jobs=new CatalogJobService(db,{employeeId:e.id}),tag='[합성 P10.4 경계 '+randomUUID().slice(0,6)+']',reason='P10.4 경계 검증';
const csv=(rows:Record<string,unknown>[])=>csvWrite([compositionColumns as unknown as string[],...rows.map(r=>compositionColumns.map(k=>({formatVersion:'COMPOSITION1',...r})[k]??''))]);
const input=(rows:Record<string,unknown>[])=>({filename:'boundaries.csv',text:csv(rows),reason,excluded:[]});
const definition={schemaVersion:1,type:'FREE_REST',action:'REST',participation:'INHERIT',note:'',fields:{duration:{mode:'FIXED',amount:30,unit:'MIN'}}};
const leaf=(key='leaf')=>({record:'SOURCE',key,kind:'ELEMENT',mode:'NEW',name:tag+key,definition:JSON.stringify(definition)});
const parent={record:'PARENT',key:'set',kind:'SET',mode:'NEW',name:tag+' 반복 세트'};
const add=(key:string)=>({record:'PLACEMENT',key,parentKey:'set',action:'ADD',childKey:'leaf'});
async function plan(rows:Record<string,unknown>[]){return compositionPlan(db,input(rows),actor) as Promise<any>;}
async function apply(rows:Record<string,unknown>[]){const p=await plan(rows);assert.equal(p.counts.errors,0,JSON.stringify(p.results));const r=await c.execute({requestId:randomUUID(),operation:'COMPOSITION_CREATE_JOB',payload:{input:input(rows),planHash:p.planHash,reason}});assert.equal(r.status,'SUCCEEDED',r.errorMessage??'');const id=(r.result as any).id;await jobs.run(id);const result=await compositionJob(db,id,actor);assert.equal(result.status,'SUCCEEDED',JSON.stringify(result));return (result.result as any).results;}
const denied=await plan([leaf(),parent,add('first'),add('second')]);assert.equal(denied.counts.errors,1);assert.match(denied.results.at(-1).message,/반복/);
const created=await apply([leaf(),parent,add('first'),{...add('second'),repeatAccepted:'YES'}]),set=created.find((r:any)=>r.key==='set');
async function exported(){const data=await db.$transaction(tx=>compositionExport(tx,{kind:'SET',id:set.id},actor)),p=parseCatalogCsv(data.text);return p.rows.slice(1).map(row=>Object.fromEntries(p.rows[0]!.map((k,i)=>[k,row[i]??''])));}
const duplicateName=await plan([leaf(),{...parent,name:tag+' 별도 세트'}]);assert.equal(duplicateName.results[0].status,'ERROR');assert.match(duplicateName.results[0].message,/중복|같은 이름/);const acknowledged=await plan([{...leaf(),duplicateAccepted:'YES'},{...parent,name:tag+' 별도 세트'}]);assert.equal(acknowledged.counts.errors,0);
const before=await exported(),ids=before.slice(1).map(r=>r.placementId);assert.notEqual(ids[0],ids[1]);
const sorted=await apply([before[0]!,{...before[1],action:'REORDER',position:2},{...before[2],action:'REORDER',position:1}]);assert.equal(sorted[0].status,'UPDATE');let current=await exported();assert.deepEqual(current.slice(1).map(r=>r.placementId),[ids[1],ids[0]]);
const row=current[1]!,replace={record:'PLACEMENT',key:'replace',parentKey:'parent',action:'REPLACE',placementId:row.placementId,path:row.path,childKey:'replacement'};await apply([leaf('replacement'),current[0]!,replace]);current=await exported();assert(!current.some(r=>r.placementId===row.placementId));assert.equal(current.length,3);
const exclude={record:'PLACEMENT',key:'remove',parentKey:'parent',action:'EXCLUDE',placementId:current[2]!.placementId,path:current[2]!.path};await apply([current[0]!,exclude]);current=await exported();assert.equal(current.length,2);
// Missing placement rows never clear the parent; removed operations can be skipped without deleting any placement.
const same=await plan([current[0]!]);assert.equal(same.counts.unchanged,1);const skip=await compositionPlan(db,{...input([current[0]!,{...exclude,placementId:current[1]!.placementId,path:current[1]!.path}]),excluded:[3]},actor) as any;assert.equal(skip.counts.unchanged,1);assert.equal(skip.counts.excluded,1);
// Wrong owner path and stale content/management version cannot save.
const wrong=await plan([current[0]!,{...current[1],action:'UPDATE',path:'["someone-else"]'}]);assert.equal(wrong.counts.errors,1);
const oldInput=input([current[0]!,{...current[1],action:'REORDER',position:1}]),oldPlan=await compositionPlan(db,oldInput,actor) as any;const queued=await c.execute({requestId:randomUUID(),operation:'COMPOSITION_CREATE_JOB',payload:{input:oldInput,planHash:oldPlan.planHash,reason}});assert.equal(queued.status,'SUCCEEDED');const h=await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'ELEMENT',entityId:set.id}}});const changed=await c.execute({requestId:randomUUID(),operation:'CONTENT',payload:{kind:'ELEMENT',entityId:set.id,expectedVersionNumber:h.currentVersionNumber,values:{name:tag+' 최신 이름'},reason}});assert.notEqual(changed.status,'FAILED');const stale=await c.execute({requestId:randomUUID(),operation:'COMPOSITION_CREATE_JOB',payload:{input:oldInput,planHash:oldPlan.planHash,reason}});assert.equal(stale.status,'FAILED');assert.equal(stale.errorCode,'STALE_PREVIEW');const frozen=await db.catalogContentVersion.count();await jobs.run((queued.result as any).id);const late=await compositionJob(db,(queued.result as any).id,actor);assert.equal(late.status,'FAILED');assert.equal(await db.catalogContentVersion.count(),frozen);
// A malicious direct apply containing a later invalid parent rolls all earlier source creations back.
const brokenRows=[leaf('rollback'),{...parent,key:'broken',name:tag+' broken',definition:'{}'}],brokenInput=input(brokenRows),broken=await compositionPlan(db,brokenInput,actor) as any,n=await db.catalogContentSource.count(),versions=await db.catalogContentVersion.count(),failed=await c.execute({requestId:randomUUID(),operation:'COMPOSITION_APPLY',payload:{input:brokenInput,planHash:broken.planHash,reason}});assert.equal(failed.status,'FAILED');assert.equal(await db.catalogContentSource.count(),n);assert.equal(await db.catalogContentVersion.count(),versions);
const staff=await db.employee.findFirst({where:{isActive:true,role:'STAFF'}});if(staff){const s=new CatalogCommandService(db,{employeeId:staff.id});await assert.rejects(()=>s.execute({requestId:randomUUID(),operation:'COMPOSITION_APPLY',payload:{input:brokenInput,planHash:broken.planHash,reason}}),/관리자/);}
console.log('PASS deliberate repeats, distinct placement identities, actual reorder/replace/exclude, missing/skip preserve, wrong path/stale heads denied, entire batch rollback, admin boundary');
})();}finally{await db.$disconnect();}
