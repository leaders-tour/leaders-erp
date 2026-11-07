import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {db} from './p02-test-client.mjs';
import {CatalogCommandService} from '../../apps/api/src/modules/catalog/catalog-command.service';
import {CatalogJobService} from '../../apps/api/src/modules/catalog/catalog-job.service';
import {managedJobResult,managedJobCsv,managedRetryPlan,managedRetryOptions} from '../../apps/api/src/modules/catalog/catalog-job-result.service';
import {fieldJobPlan} from '../../apps/api/src/modules/catalog/catalog-field-jobs.service';
import {bulkPlan} from '../../apps/api/src/modules/catalog/catalog-bulk.service';
import {csvPlan} from '../../apps/api/src/modules/catalog/catalog-csv.service';
import {compositionPlan} from '../../apps/api/src/modules/catalog/catalog-composition.service';
import {csvFields,csvWrite,parseCatalogCsv,compositionColumns} from '../../packages/validation/src/index';
if(process.env.P04_SCREEN_PREVIEW!=='enabled'||process.env.P02_TEST_DATABASE!=='leaders_validation_p04_preview')throw Error('Fixed local validation DB only');
const tag='[합성 P10.5 '+randomUUID().slice(0,6)+']',reason='P10.5 격리 검증';
try{
 const employee=await db.employee.findFirstOrThrow({where:{name:'P04 synthetic admin',role:'ADMIN',isActive:true}}),auth={employeeId:employee.id},bus=new CatalogCommandService(db,auth),actor=await bus.resolvedActor(),jobs=new CatalogJobService(db,auth);
 const protectedCounts=await Promise.all([db.confirmationDocument.count(),db.contractSubmission.count(),db.catalogRootUse.count()]);
 const run=(operation:string,payload:any,requestId=randomUUID())=>bus.execute({operation,payload:{reason,...payload},requestId});
 async function ok(operation:string,payload:any,requestId?:string){const r=await run(operation,payload,requestId);assert.notEqual(r.status,'FAILED',r.errorMessage??operation);return r.result as any;}
 const result=(id:string)=>db.$transaction(tx=>managedJobResult(tx,id,actor)), retryPlan=(input:any)=>db.$transaction(tx=>managedRetryPlan(tx,input,actor));
 async function retry(id:string,edits:Array<{rowKey:string;values?:Record<string,unknown>}>){const input={jobId:id,edits,reason},p=await retryPlan(input),req=randomUUID(),next=await ok('JOB_RESULT_RETRY',{input,planHash:p.planHash},req);assert.equal((await ok('JOB_RESULT_RETRY',{input,planHash:p.planHash},req)).id,next.id);const duplicate=await run('JOB_RESULT_RETRY',{input,planHash:p.planHash});assert.equal(duplicate.status,'FAILED');await jobs.run(next.id);return result(next.id);}
 const point={latitude:47.9,longitude:106.9},placeValues=(name:string)=>({name,placeType:'MEETING',otherTypeLabel:null,country:'몽골',parentPlaceId:null,regionIds:[],accommodationId:null,lodgingRole:null,...point,displayName:null,internalNote:null,coordinateProvenance:{origin:'MANUAL',sourceId:null,note:null},classification:{mode:'DIRECT',parentId:null,parentVersion:null},countryOrigin:'DIRECT'});
 async function place(name:string){return ok('PLACE_SAVE',{kind:'PLACE',entityId:null,expectedVersionNumber:null,values:placeValues(name)});}
 const save=(p:any,name:string)=>ok('PLACE_SAVE',{kind:'PLACE',entityId:p.entityId,expectedVersionNumber:p.currentVersionNumber,values:placeValues(name)});
 const a=await place(tag+' A'),b=await place(tag+' B'),bulk={kind:'PLACE',scope:'SOURCE_DEFAULTS',action:'UPDATE',targets:[a,b].map(p=>({id:p.entityId,version:p.currentVersionNumber,revision:p.revision})),changes:[{key:'name',value:tag+' 일괄'}],reason};
 const plan=await bulkPlan(db,bulk,actor),bulkJob=await ok('BULK_CREATE_JOB',{input:bulk,planHash:plan.planHash});await save(b,tag+' 동시 변경 B');await jobs.run(bulkJob.id);
 let original=await result(bulkJob.id);assert.equal(original.status,'PARTIAL',JSON.stringify(original));assert.equal(original.counts.SUCCEEDED,1);assert.equal(original.counts.FAILED,1);
 const success=original.rows.find(r=>r.status==='SUCCEEDED')!,failed=original.rows.find(r=>r.status==='FAILED')!;
 const stored=await db.catalogJobRow.findUniqueOrThrow({where:{jobId_rowKey:{jobId:bulkJob.id,rowKey:success.rowKey}}});
 await db.catalogJobRow.update({where:{id:stored.id},data:{status:'RUNNING',commandId:null}});
 await db.catalogJob.update({where:{id:bulkJob.id},data:{status:'PENDING',leaseToken:null,leaseExpiresAt:null}});
 const noWrite=await db.catalogContentVersion.count();original=await result(bulkJob.id);assert.equal(original.rows.find(r=>r.rowKey===success.rowKey)?.commandId,stored.commandId);assert.equal(await db.catalogContentVersion.count(),noWrite);
 assert.equal((await db.catalogJobRow.findUnique({where:{id:stored.id}}))?.status,'RUNNING');
 const all=await db.$transaction(tx=>managedJobCsv(tx,bulkJob.id,actor,false)),review=await db.$transaction(tx=>managedJobCsv(tx,bulkJob.id,actor,true));
 assert.equal(parseCatalogCsv(all.text).rows.length,3);assert.equal(parseCatalogCsv(review.text).rows.length,2);
 await assert.rejects(()=>db.$transaction(tx=>managedJobResult(tx,bulkJob.id,{...actor,key:'foreign'})));
 await jobs.run(bulkJob.id);assert.equal(await db.catalogContentVersion.count(),noWrite);
 await assert.rejects(()=>retryPlan({jobId:bulkJob.id,edits:[{rowKey:success.rowKey}],reason}));
 await assert.rejects(()=>retryPlan({jobId:bulkJob.id,edits:[{rowKey:failed.rowKey,values:{entityId:a.entityId}}],reason}));
 if(process.argv.includes('--screen')){fs.writeFileSync(new URL('../../tmp/artifacts/validation-db/p10-5-screen.json',import.meta.url),JSON.stringify({id:bulkJob.id,successId:a.entityId,failedId:b.entityId,successVersion:success.version}));console.log('SCREEN_JOB',bulkJob.id);await db.$disconnect();process.exit(0);}
 const re=await retry(bulkJob.id,[{rowKey:failed.rowKey,values:{name:tag+' 정정 B'}}]);assert.equal(re.status,'SUCCEEDED');assert.equal(re.rows.find(r=>r.rowKey===success.rowKey)?.commandId,stored.commandId);assert.equal(re.rows.find(r=>r.rowKey===success.rowKey)?.version,success.version);assert.equal((await result(bulkJob.id)).nextId,re.id);
 // Response-unknown without a receipt cannot be retried or represented as saved.
 const unknown=await ok('BULK_CREATE_JOB',{input:{...bulk,targets:[{id:a.entityId,version:success.version,revision:(await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'PLACE',entityId:a.entityId}}})).revision}],changes:[{key:'name',value:tag+' 미확정'}]},planHash:(await bulkPlan(db,{...bulk,targets:[{id:a.entityId,version:success.version,revision:(await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'PLACE',entityId:a.entityId}}})).revision}],changes:[{key:'name',value:tag+' 미확정'}]},actor)).planHash});
 await db.catalogJobRow.updateMany({where:{jobId:unknown.id},data:{status:'RESULT_UNKNOWN'}});
 const unknownResult=await result(unknown.id);assert.equal(unknownResult.canRetry,false);assert.equal(unknownResult.rows[0]?.id,null);assert.equal(unknownResult.counts.RESULT_UNKNOWN,1);
 await jobs.run(unknown.id);assert.equal((await result(unknown.id)).status,'SUCCEEDED');
 // CSV version conflict, then rebase only the failed row.
 const cp=await place(tag+' CSV'),fields=csvFields('PLACE'),cells={formatVersion:'CSV1',kind:'PLACE',mode:'UPDATE',id:cp.entityId,version:cp.currentVersionNumber,revision:cp.revision,name:tag+' CSV 변경'};
 const csv=await csvPlan(db,{formatVersion:'CSV1',kind:'PLACE',filename:'p105.csv',text:csvWrite([fields,fields.map(k=>cells[k as keyof typeof cells]??'')]),mapping:fields,reason},actor);
 assert.equal(csv.counts.errors,0,JSON.stringify(csv.rows));
 const cj=await ok('CSV_CREATE_JOB',{input:csv.input,planHash:csv.planHash});await save(cp,tag+' CSV 선행 변경');await jobs.run(cj.id);
 assert.equal((await result(cj.id)).status,'FAILED');
 const cr=await retry(cj.id,[{rowKey:(await result(cj.id)).rows[0]!.rowKey,values:{name:tag+' CSV 정정'}}]);assert.equal(cr.rows[0]?.id,cp.entityId);
 // Adjacent project routes must not skip a failed B. Reusing the fixed real place results reconnects only A→B and B→C.
 const middle=await place(tag+' 중간'),ready=await ok('LIFECYCLE',{kind:'PLACE',entityId:middle.entityId,expectedRevision:middle.revision,usageStatus:'ACTIVE',draftCompleteness:'READY'});
 const field={family:'VISIT',projectId:tag,reason,rows:['A','B','C'].map((n,i)=>({sourceKey:randomUUID(),name:tag+' 현장 '+n,startedAt:new Date(Date.UTC(2026,10,7,0,i)).toISOString(),placeId:i===1?middle.entityId:null,version:i===1?middle.currentVersionNumber:null,reuse:i===1,values:i===1?{}:{...point,placeType:'MEETING',country:'몽골'}}))};
 const fp=await fieldJobPlan(db,field,actor),fj=await ok('FIELD_JOB_CREATE',{input:field,planHash:fp.planHash});const stopped=await ok('LIFECYCLE',{kind:'PLACE',entityId:middle.entityId,expectedRevision:ready.revision,usageStatus:'INACTIVE'});await jobs.run(fj.id);
 const fr=await result(fj.id);assert.equal(fr.counts.DEPENDENCY_BLOCKED,2,JSON.stringify(fr));assert.equal(fr.counts.SUCCEEDED,2);assert.equal(fr.rows.filter(r=>r.kind==='ROUTE'&&r.id).length,0);
 await assert.rejects(()=>retryPlan({jobId:fj.id,edits:[{rowKey:'route-1'}],reason}));
 await ok('LIFECYCLE',{kind:'PLACE',entityId:middle.entityId,expectedRevision:stopped.revision,usageStatus:'ACTIVE',draftCompleteness:'READY'});
 const first=await retry(fj.id,[{rowKey:'place-2'}]);assert.equal(first.counts.DEPENDENCY_BLOCKED,2);
 const second=await retry(first.id,[{rowKey:'route-1'},{rowKey:'route-2'}]);assert.equal(second.status,'SUCCEEDED',JSON.stringify(second));
 const firstPlace=fr.rows.find(r=>r.rowKey==='place-1')!.id,lastPlace=fr.rows.find(r=>r.rowKey==='place-3')!.id;
 const routes=await db.catalogRoute.findMany({where:{id:{in:second.rows.filter(r=>r.kind==='ROUTE').map(r=>r.id!)}}});
 assert.deepEqual(routes.map(r=>[r.fromPlaceId,r.toPlaceId]).sort(),[[firstPlace,middle.entityId],[middle.entityId,lastPlace]].sort());
 // Sample correction retains other place fields, and remains repeat-safe on the same job.
 const sample={family:'SAMPLE',projectId:null,reason,rows:[{sourceKey:randomUUID(),name:tag+' 표본',placeId:middle.entityId,version:middle.currentVersionNumber,values:{latitude:47.95,longitude:106.93,internalNote:'로컬 합성 표본'}}]};
 const sp=await fieldJobPlan(db,sample,actor),sj=await ok('FIELD_JOB_CREATE',{input:sample,planHash:sp.planHash});await jobs.run(sj.id);const sr=await result(sj.id);assert.equal(sr.status,'SUCCEEDED',JSON.stringify(sr));
 const sv=await db.catalogContentVersion.findUniqueOrThrow({where:{sourceKind_sourceEntityId_number:{sourceKind:'PLACE',sourceEntityId:middle.entityId,number:sr.rows[0]!.version!}}});assert.equal((sv.content as any).name,tag+' 중간');assert.equal((sv.content as any).latitude,47.95);assert.equal((sv.content as any).coordinateProvenance.origin,'SAMPLE');
 const beforeReRun=await db.catalogContentVersion.count();await jobs.run(sj.id);assert.equal(await db.catalogContentVersion.count(),beforeReRun);
 // Atomic composition fails on a stale parent and is revalidated without changing its identity.
 const composition=(row:Record<string,unknown>)=>({filename:'retry-composition.csv',text:csvWrite([compositionColumns as unknown as string[],compositionColumns.map(k=>row[k]??'')]),reason,excluded:[]});
 const parent={formatVersion:'COMPOSITION1',record:'PARENT',key:'parent',kind:'SET'};
 const newSet=composition({...parent,mode:'NEW',name:tag+' 세트'}),sp0=await compositionPlan(db,newSet,actor),sj0=await ok('COMPOSITION_CREATE_JOB',{input:newSet,planHash:sp0.planHash});await jobs.run(sj0.id);
 const setRow=(await result(sj0.id)).rows[0]!;assert.ok(setRow.id);
 const set=await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'ELEMENT',entityId:setRow.id!}}});
 const ci=composition({...parent,mode:'UPDATE',id:set.entityId,version:set.currentVersionNumber,revision:set.revision});
 const c=await compositionPlan(db,ci,actor);assert.equal((c.counts as any).errors,0);
 const j=await ok('COMPOSITION_CREATE_JOB',{input:ci,planHash:c.planHash});await ok('CONTENT',{kind:'ELEMENT',entityId:set.entityId,expectedVersionNumber:set.currentVersionNumber,values:{name:tag+' 세트 선행 변경'}});await jobs.run(j.id);assert.equal((await result(j.id)).status,'FAILED');
 const r=await retry(j.id,[{rowKey:'composition-batch'}]);assert.equal(r.status,'SUCCEEDED');assert.equal(r.rows[0]?.id,set.entityId);
 // Retained GPS source and a sample correction use the same durable result contract.
 const time=Date.UTC(2026,10,7,4),eventId=randomUUID(),pointId=randomUUID(),context={rootUseId:null,rootRevision:null,memberScope:null,resourceScope:null,vehicle:null,variant:null,grouping:'SOURCE_EVENT',primary:null};
 const event={source:'SYNTHETIC_TEST',eventId,raw:{synthetic:true},startedAt:time,endedAt:time+60000,lat:point.latitude,lng:point.longitude,deviceId:null,sourceUserId:null,sourceCreatedAt:null,sourceReceivedAt:null,points:[{eventId:pointId,at:time,lat:point.latitude,lng:point.longitude,accuracyM:null,deviceId:null,sourceUserId:null}]};
 const importInput={rows:[{projectId:tag,context,groupKey:null,expectedGeneration:0,event}]};
 const ij=await ok('TELEMETRY_JOB_CREATE',{operation:'GPS_IMPORT',input:importInput});await jobs.run(ij.id);const ir=await result(ij.id);assert.equal(ir.rows[0]?.version,1);
 const repeat=await ok('TELEMETRY_JOB_CREATE',{operation:'GPS_IMPORT',input:importInput});await jobs.run(repeat.id);assert.equal((await result(repeat.id)).counts.UNCHANGED,1);
 const sampleTarget=await place(tag+' 실제 표본'),tj=await ok('TELEMETRY_JOB_CREATE',{operation:'GPS_SAMPLE_PLACE',input:{occurrenceId:ir.rows[0]?.id,expectedEvidence:1,pointId,placeId:sampleTarget.entityId,expectedPlaceVersion:sampleTarget.currentVersionNumber,values:placeValues(tag+' 실제 표본')}});
 await save(sampleTarget,tag+' 새 이름 유지');await jobs.run(tj.id);assert.equal((await result(tj.id)).status,'FAILED');const tr=await retry(tj.id,[{rowKey:'sample-place'}]);assert.equal(tr.status,'SUCCEEDED');
 const latest=await db.catalogContentVersion.findUniqueOrThrow({where:{sourceKind_sourceEntityId_number:{sourceKind:'PLACE',sourceEntityId:sampleTarget.entityId,number:tr.rows[0]!.version!}}});
 assert.equal((latest.content as any).name,tag+' 새 이름 유지');assert.equal((latest.content as any).coordinateProvenance.sourceId,pointId);
 assert.deepEqual(await Promise.all([db.confirmationDocument.count(),db.contractSubmission.count(),db.catalogRootUse.count()]),protectedCounts);
 assert.deepEqual(await db.$transaction(tx=>managedRetryOptions(tx,bulkJob.id,actor)),[]);
 console.log('PASS P10.5 managed result/download, receipt recovery and unknown guard, selective retry/idempotency, CSV rebase, field dependencies and sample preservation');
}finally{await db.$disconnect();}
