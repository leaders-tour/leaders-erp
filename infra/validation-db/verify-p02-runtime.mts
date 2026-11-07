import assert from 'node:assert/strict';import {randomUUID}from'node:crypto';
import {db}from'./p02-test-client.mjs';
import {CatalogCommandService}from'../../apps/api/src/modules/catalog/catalog-command.service';
import {CatalogJobService}from'../../apps/api/src/modules/catalog/catalog-job.service';
import {CatalogService}from'../../apps/api/src/modules/catalog/catalog.service';
const id=()=>randomUUID();
try{
 const admin=await db.employee.create({data:{name:'P02 admin',email:id()+'@example.invalid',passwordHash:'synthetic',role:'ADMIN'}});
 const staff=await db.employee.create({data:{name:'P02 staff',email:id()+'@example.invalid',passwordHash:'synthetic',role:'STAFF'}});
 const other=await db.employee.create({data:{name:'P02 other',email:id()+'@example.invalid',passwordHash:'synthetic',role:'STAFF'}});
 const a=new CatalogCommandService(db,{employeeId:admin.id}),s=new CatalogCommandService(db,{employeeId:staff.id}),o=new CatalogCommandService(db,{employeeId:other.id});
 const leaf=await new CatalogService(db).createElement({name:'runtime leaf',kind:'MEETING',durationText:'60분'});
 const capture={kind:'ELEMENT',entityId:leaf.id,expectedVersionNumber:null,reason:'baseline'};
 const requestId=id();const same=await Promise.all([s.execute({requestId,operation:'CAPTURE',payload:capture}),s.execute({requestId,operation:'CAPTURE',payload:capture})]);
 assert.equal(same[0].id,same[1].id);assert.equal(same[0].status,'SUCCEEDED');
 assert.equal(await db.catalogContentVersion.count({where:{sourceEntityId:leaf.id}}),1);
 await assert.rejects(s.execute({requestId,operation:'CAPTURE',payload:{...capture,reason:'changed'}}),(e:any)=>e.code==='REQUEST_ID_REUSED');
 assert.equal((await s.request(requestId))?.id,same[0].id);assert.equal(await o.request(requestId),null);
 const payload={kind:'ELEMENT',entityId:leaf.id,expectedVersionNumber:1,reason:'content',values:{durationText:'45분'}};
 const raced=await Promise.all([s.execute({requestId:id(),operation:'CONTENT',payload}),o.execute({requestId:id(),operation:'CONTENT',payload:{...payload,values:{durationText:'50분'}}})]);
 assert.equal(raced.filter(r=>r.status==='SUCCEEDED').length,1);assert.equal(raced.filter(r=>r.errorCode==='CONFLICT').length,1);
 const current=await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'ELEMENT',entityId:leaf.id}},include:{currentVersion:true}});
 assert.equal(current.currentVersionNumber,2);const value=current.currentVersion.content.durationText;
 const auditCount=await db.catalogCommandAudit.count();
 const noChange=await s.execute({requestId:id(),operation:'CONTENT',payload:{...payload,expectedVersionNumber:2,values:{durationText:value}}});
 assert.equal(noChange.status,'UNCHANGED');assert.equal(await db.catalogCommandAudit.count(),auditCount);
 const planned={...payload,expectedVersionNumber:2,values:{name:'previewed'}};
 const preview=await s.preview('CONTENT',planned);
 await o.execute({requestId:id(),operation:'CONTENT',payload:{...planned,values:{name:'other change'}}});
 const stale=await s.execute({requestId:id(),operation:'CONTENT',payload:planned,previewId:preview.id});assert.equal(stale.errorCode,'STALE_PREVIEW');
 await assert.rejects(s.execute({requestId:id(),operation:'LIFECYCLE',payload:{kind:'ELEMENT',entityId:leaf.id,expectedRevision:3,reason:'forged approval',draftCompleteness:'READY'}}),(e:any)=>e.code==='FORBIDDEN');
 await db.employee.update({where:{id:staff.id},data:{role:'OPS_STAFF'}});
 await assert.rejects(s.execute({requestId:id(),operation:'CONTENT',payload:planned}),(e:any)=>e.code==='FORBIDDEN');
 await db.employee.update({where:{id:staff.id},data:{role:'STAFF'}});
 const before=await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'ELEMENT',entityId:leaf.id}}});
 const failureDb=db.$extends({query:{catalogCommandAudit:{async create(){throw Error('DO_NOT_EXPOSE_INTERNAL_SQL')}}}});
 const failed=await new CatalogCommandService(failureDb,{employeeId:staff.id}).execute({requestId:id(),operation:'CONTENT',payload:{...payload,expectedVersionNumber:3,values:{name:'rolled back'}}});
 assert.equal(failed.status,'FAILED');assert.ok(!failed.errorMessage.includes('DO_NOT_EXPOSE'));
 assert.deepEqual(await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'ELEMENT',entityId:leaf.id}}}),before);
 const retry=await s.execute({requestId:id(),operation:'CONTENT',retryOfId:failed.id,payload:{...payload,expectedVersionNumber:3,values:{name:'retry success'}}});assert.equal(retry.status,'SUCCEEDED');assert.equal(retry.retryOfId,failed.id);
 assert.equal((await db.catalogCommandAudit.findUniqueOrThrow({where:{commandId:retry.id}})).employeeId,staff.id);
 // A lost commit acknowledgment must return the committed receipt, not repeat the change.
 let lose=true;const lostClient=new Proxy(db,{get(target,key){if(key==='$transaction')return async(...args:any[])=>{const result=await target.$transaction(...args);if(lose){lose=false;throw Error('LOST_ACK')}return result};return Reflect.get(target,key)}});
 const recovered=await new CatalogCommandService(lostClient,{employeeId:staff.id}).execute({requestId:id(),operation:'CONTENT',payload:{...payload,expectedVersionNumber:4,values:{name:'ack recovered'}}});assert.equal(recovered.status,'SUCCEEDED');
 assert.equal(await db.catalogContentVersion.count({where:{sourceEntityId:leaf.id}}),5);
 const jobs=new CatalogJobService(db,{employeeId:admin.id});
 const job=await jobs.create({requestId:id(),rows:[
  {rowKey:'one',operation:'CONTENT',payload:{...payload,expectedVersionNumber:5,values:{name:'job one'}},dependsOn:[]},
  {rowKey:'failed',operation:'CONTENT',payload:{...payload,expectedVersionNumber:999,values:{name:'bad'}},dependsOn:['one']},
  {rowKey:'blocked',operation:'CONTENT',payload:{...payload,expectedVersionNumber:6,values:{name:'never'}},dependsOn:['failed']},
  {rowKey:'excluded',operation:'CONTENT',payload:{...payload,expectedVersionNumber:6,values:{name:'excluded'}},dependsOn:[],condition:{usageStatus:'INACTIVE'}},
 ]}) as any;
 const result=await jobs.run(job.id);assert.equal(result.status,'PARTIAL');
 assert.equal(result.rows.find((r:any)=>r.rowKey==='one').status,'SUCCEEDED');assert.equal(result.rows.find((r:any)=>r.rowKey==='blocked').status,'DEPENDENCY_BLOCKED');assert.equal(result.rows.find((r:any)=>r.rowKey==='excluded').status,'CONDITION_SKIPPED');
 const priorVersions=await db.catalogContentVersion.count();assert.equal((await jobs.run(job.id)).status,'PARTIAL');assert.equal(await db.catalogContentVersion.count(),priorVersions);
 const retryJob=await jobs.retry(job.id,id()) as any;const retried=await jobs.run(retryJob.id);assert.equal(retried.rows.find((r:any)=>r.rowKey==='one').commandId,result.rows.find((r:any)=>r.rowKey==='one').commandId);assert.equal(retried.rows.find((r:any)=>r.rowKey==='excluded').status,'CONDITION_SKIPPED');
 const policy=await db.catalogPolicy.findUniqueOrThrow({where:{key:'runtime'}});
 const policyResult=await a.execute({requestId:id(),operation:'POLICY',payload:{expectedRevision:policy.revision,value:{...policy.value,maxPlacements:1},reason:'local limit'}});assert.equal(policyResult.status,'SUCCEEDED');
 const place=await new CatalogService(db).createPlace({name:'followup place',placeType:'MEETING'});
 await s.execute({requestId:id(),operation:'CAPTURE',payload:{kind:'PLACE',entityId:place.id,expectedVersionNumber:null,reason:'baseline'}});
 const followupId=id(),followupPayload={kind:'PLACE',entityId:place.id,expectedVersionNumber:1,reason:'rule',values:{name:'runtime followup source'}};
 const changed=await s.execute({requestId:followupId,operation:'CONTENT',payload:followupPayload});assert.equal(changed.status,'SUCCEEDED');
 await s.execute({requestId:followupId,operation:'CONTENT',payload:followupPayload});
 assert.equal(await db.catalogFollowup.count({where:{commandId:changed.id,status:'PENDING'}}),1);
 const systemLeaf=await new CatalogService(db).createElement({name:'system leaf',kind:'MEETING'});
 const system=await new CatalogCommandService(db,{system:'catalog-migration'}).execute({requestId:id(),operation:'CAPTURE',payload:{kind:'ELEMENT',entityId:systemLeaf.id,expectedVersionNumber:null,reason:'system baseline'}});
 assert.equal((await db.catalogCommandAudit.findUniqueOrThrow({where:{commandId:system.id}})).systemActor,'catalog-migration');
 let reachedAudit=false;
 const delayedAudit=db.$extends({query:{catalogCommandAudit:{async create({args,query}) {
  reachedAudit=true;
  await new Promise(resolve=>setTimeout(resolve,400));
  return query(args);
 }}}});
 let shortenNextTransaction=true;
 let transactionError:unknown;
 const timeoutClient=new Proxy(delayedAudit,{get(target,key){
  if(key!=='$transaction')return Reflect.get(target,key);
  return async (operation:any,options:any)=>{
   if(!shortenNextTransaction)return target.$transaction(operation,options);
   shortenNextTransaction=false;
   try {
    return await target.$transaction(operation,{...options,timeout:250});
   } catch (error) {
    transactionError=error;
    throw error;
   }
  };
 }});
 const timeoutPayload={kind:'ELEMENT',entityId:systemLeaf.id,expectedVersionNumber:1,reason:'verify timeout rollback',values:{name:'saved after retry'}};
 const timeoutRequestId=id();
 const timedOut=await new CatalogCommandService(timeoutClient,{employeeId:staff.id}).execute({requestId:timeoutRequestId,operation:'CONTENT',payload:timeoutPayload});
 assert.equal(reachedAudit,true);
 assert.equal((transactionError as {code?:string})?.code,'P2028');
 assert.equal(timedOut.status,'FAILED');
 assert.equal(await db.catalogContentVersion.count({where:{sourceEntityId:systemLeaf.id}}),1);
 assert.equal(await db.catalogCommandAudit.count({where:{targetId:systemLeaf.id}}),1);
 assert.equal((await s.execute({requestId:timeoutRequestId,operation:'CONTENT',payload:timeoutPayload})).id,timedOut.id);
 const retriedTimeout=await s.execute({requestId:id(),retryOfId:timedOut.id,operation:'CONTENT',payload:timeoutPayload});
 assert.equal(retriedTimeout.status,'SUCCEEDED');
 assert.equal(await db.catalogContentVersion.count({where:{sourceEntityId:systemLeaf.id}}),2);
 assert.equal(await db.catalogCommandAudit.count({where:{targetId:systemLeaf.id}}),2);
 console.log('PASS transaction timeout: rollback before commit, same failed receipt, one linked retry/version/audit.');
 console.log('PASS P02 runtime: concurrent dedup/conflict; unchanged receipts; stale previews; actual DB roles; audit failure rollback; linked retry; lost commit acknowledgment; durable dependency jobs/exclusions/reuse; policies; real employee/system history.');
}finally{await db.$disconnect();}
