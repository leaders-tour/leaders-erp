import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import type {PrismaClient} from '@prisma/client';
import {CatalogCommandService} from '../../apps/api/src/modules/catalog/catalog-command.service';
import {CatalogJobService} from '../../apps/api/src/modules/catalog/catalog-job.service';
import {CatalogMigrationService} from '../../apps/api/src/modules/catalog/catalog-migration.service';
import {CatalogPinnedService} from '../../apps/api/src/modules/catalog/catalog-pinned.service';
import {CatalogUseService} from '../../apps/api/src/modules/catalog/catalog-use.service';
import {previewLegacyBlock} from '../../apps/api/src/modules/catalog/catalog-block-legacy.service';
import {catalogResolver} from '../../apps/api/src/modules/catalog/catalog.resolver';
import {canonical,hash} from '../../apps/api/src/modules/catalog/catalog-version.service';

const database='leaders_validation_p12_upgrade';
const url=new URL(process.env.DATABASE_URL??'about:blank');
assert.equal(process.env.P12_REHEARSAL_DATABASE,database);
assert.equal(url.hostname,'127.0.0.1');
assert.equal(url.port,'13316');
assert.equal(url.protocol,'mysql:');
assert.equal(url.username,'validation');
assert.equal(url.pathname,'/'+database);
assert.equal(url.search,'');
const {PrismaClient:Client}=createRequire(new URL('../prisma/package.json',import.meta.url))('@prisma/client');
const db:PrismaClient=new Client({datasources:{db:{url:url.toString()}}});
const nativeTables=['CatalogRegion','CatalogPlace','CatalogRoute','CatalogElement','CatalogElementItem','CatalogBlock','CatalogBlockItem','CatalogBlockPlacement','CatalogJourney','CatalogJourneyPlacement'];
const protectedTables=['ConfirmationDocument','ConfirmedTrip','ContractSubmission','CatalogUseRevision','CatalogUseExecution'];
const fingerprint=async(table:string)=>{
 const rows=await db.$queryRawUnsafe<Record<string,unknown>[]>(`SELECT * FROM \`${table}\``);
 return {count:rows.length,hash:hash(canonical(rows.map(row=>JSON.stringify(canonical(row))).sort()))};
};
const fingerprintTables=async(tables:string[])=>Object.fromEntries(await Promise.all(tables.map(async table=>[table,await fingerprint(table)])));
const isLegacyBlocked=(error:unknown)=>(error as {code?:string}).code==='LEGACY_WRITE_DISABLED';
const reason='P12.1 격리 로컬 전환 검증';

try{
 const [identity]=await db.$queryRaw<Array<{name:string;version:string}>>`SELECT DATABASE() AS name, VERSION() AS version`;
 assert.deepEqual(identity,{name:database,version:'8.4.8'});
 const beforeNative=await fingerprintTables(nativeTables);
 const beforeProtected=await fingerprintTables(protectedTables);
 const initialVersions=await db.catalogContentVersion.findMany({select:{id:true,content:true,contentHash:true}});
 const migration=new CatalogCommandService(db,{system:'catalog-migration'});
 const driver=new CatalogJobService(db,{system:'catalog-migration'});
 const rounds=[];
 for(const round of [1,2]){
  const beforeCount=await db.catalogContentVersion.count();
  const receipt=await migration.execute({requestId:randomUUID(),operation:'MIGRATION_JOB',payload:{scope:'ALL_LEGACY',reason}});
  assert.equal(receipt.status,'SUCCEEDED',receipt.errorCode??'Migration planning failed');
  const result=receipt.result as {jobIds:string[];rowCount:number};
  const statuses:Record<string,number>={};
  for(const jobId of result.jobIds){
   const job=await driver.run(jobId);
   for(const row of job.rows)statuses[row.status]=(statuses[row.status]??0)+1;
  }
  assert.equal(Object.values(statuses).reduce((a,b)=>a+b,0),result.rowCount);
  assert.equal(statuses.FAILED??0,0);
  const added=(await db.catalogContentVersion.count())-beforeCount;
  if(round===2)assert.equal(added,0);
  rounds.push({round,rows:result.rowCount,jobs:result.jobIds.length,added, statuses});
 }
 assert.deepEqual(await fingerprintTables(nativeTables),beforeNative);
 assert.deepEqual(await fingerprintTables(protectedTables),beforeProtected);
 const afterById=new Map((await db.catalogContentVersion.findMany({select:{id:true,content:true,contentHash:true}})).map(row=>[row.id,row]));
 for(const row of initialVersions)assert.equal(hash(canonical(afterById.get(row.id))),hash(canonical(row)),'Prior version content differs');

 const staff=await db.employee.create({data:{name:'P12 local admin',email:randomUUID()+'@example.invalid',passwordHash:'synthetic',role:'ADMIN'}});
 const commands=new CatalogCommandService(db,{employeeId:staff.id});
 const actor=await commands.resolvedActor();
 const execute=(operation:string,payload:Record<string,unknown>,requestId=randomUUID())=>
  commands.execute({requestId,operation,payload:{reason,...payload}});
 const leaf=await db.catalogElement.create({data:{code:'P12-'+randomUUID(),name:'P12 legacy leaf',kind:'MEETING',customerText:'기존 안내',durationText:'60분'}});
 const native=await new CatalogMigrationService(db).raw('ELEMENT',leaf.id);
 const payload={kind:'ELEMENT',entityId:leaf.id,expectedVersionNumber:null,expectedNativeHash:hash(canonical(native)),reason};
 const failureDb=db.$extends({query:{catalogCommandAudit:{async create(){throw Error('P12_INJECTED_AUDIT_FAILURE');}}}});
 const failed=await new CatalogCommandService(failureDb,{system:'catalog-migration'}).execute({
  requestId:randomUUID(),operation:'MIGRATE_SOURCE',payload,
 });
 assert.equal(failed.status,'FAILED');
 assert.equal(await db.catalogContentVersion.count({where:{sourceKind:'ELEMENT',sourceEntityId:leaf.id}}),0);
 assert.equal(await db.catalogLegacySnapshot.count({where:{sourceKind:'ELEMENT',sourceEntityId:leaf.id}}),0);
 const resumeId=randomUUID();
 const resumed=await migration.execute({requestId:resumeId,operation:'MIGRATE_SOURCE',payload,retryOfId:failed.id});
 assert.equal(resumed.status,'SUCCEEDED',resumed.errorCode??'Migration retry failed');
 const repeated=await migration.execute({requestId:resumeId,operation:'MIGRATE_SOURCE',payload,retryOfId:failed.id});
 assert.equal(repeated.id,resumed.id);
 const leafVersions=await db.catalogContentVersion.findMany({where:{sourceKind:'ELEMENT',sourceEntityId:leaf.id},orderBy:{number:'asc'}});
 assert.equal(leafVersions.length,2);
 assert.equal((leafVersions[0]!.content as {customerText:string}).customerText,'기존 안내');
 assert.deepEqual(await new CatalogMigrationService(db).raw('ELEMENT',leaf.id),native);

 const block=await db.catalogBlock.create({data:{code:'P12-B-'+randomUUID(),name:'P12 legacy block',dayCount:2,
  placements:{create:[{elementId:leaf.id,dayIndex:1,orderIndex:0,startLabel:'09:07'},
   {elementId:leaf.id,dayIndex:2,orderIndex:0,startLabel:'식사 후'}]}}});
 const legacy=await db.catalogBlock.create({data:{code:'P12-S-'+randomUUID(),name:'P12 legacy block set',shape:'SET',dayCount:4,status:'INACTIVE',
  setItems:{create:[{memberBlockId:block.id,orderIndex:0},{memberBlockId:block.id,orderIndex:1}]}}});
 for(const id of [block.id,legacy.id])assert.equal((await execute('CAPTURE',{kind:'BLOCK',entityId:id,expectedVersionNumber:null})).status,'SUCCEEDED');
 const legacyBefore=await new CatalogMigrationService(db).raw('BLOCK',legacy.id);
 const preview=await previewLegacyBlock(db,{entityId:legacy.id,expectedVersionNumber:1});
 assert.deepEqual(preview.blockers,[]);
 assert.deepEqual(preview.rows.map(row=>row.oldTime),['09:07','식사 후','09:07','식사 후']);
 const conversion={kind:'BLOCK',entityId:legacy.id,expectedVersionNumber:1,token:preview.token,name:'P12 converted',reviewed:true};
 const conversionId=randomUUID();
 const converted=await execute('BLOCK_LEGACY_CONVERT',conversion,conversionId);
 assert.equal(converted.status,'SUCCEEDED',converted.errorCode??'Legacy conversion failed');
 assert.equal((await execute('BLOCK_LEGACY_CONVERT',conversion,conversionId)).id,converted.id);
 const convertedResult=converted.result as {entityId:string;currentVersionNumber:number};
 assert.notEqual(convertedResult.entityId,legacy.id);
 const pinned=new CatalogPinnedService(db);
 const convertedTree=await pinned.resolve('BLOCK',convertedResult.entityId,convertedResult.currentVersionNumber);
 assert.equal(convertedTree.nodes.length,5);
 assert.deepEqual(await new CatalogMigrationService(db).raw('BLOCK',legacy.id),legacyBefore);
 const guards=['updateCatalogElement','updateCatalogBlock','addCatalogBlockPlacement'] as const;
 for(const name of guards){
  const mutation=Reflect.get(catalogResolver.Mutation,name);
  assert.equal(typeof mutation,'function');
  assert.throws(()=>mutation(null,{id:leaf.id,input:{name:'P12 blocked old write'}},{prisma:db}),isLegacyBlocked);
 }
 assert.deepEqual(await pinned.resolve('BLOCK',convertedResult.entityId,convertedResult.currentVersionNumber),convertedTree);
 assert.deepEqual(await new CatalogMigrationService(db).raw('ELEMENT',leaf.id),native);

 const placements=await db.catalogVersionPlacement.findMany();
 const references=await db.catalogVersionReference.findMany();
 const versions=await db.catalogContentVersion.findMany({select:{sourceKind:true,sourceEntityId:true,number:true}});
 const versionKey=(kind:string,id:string,version:number)=>JSON.stringify([kind,id,version]);
 const versionKeys=new Set(versions.map(row=>versionKey(row.sourceKind,row.sourceEntityId,row.number)));
 assert.equal(versionKeys.size,versions.length);
 const graph=new Map<string,string[]>();
 const placementKeys=new Set<string>();
 function edge(from:string,to:string){
  assert(versionKeys.has(from)&&versionKeys.has(to),'Orphan fixed version link');
  const children=graph.get(from)??[];
  children.push(to);
  graph.set(from,children);
 }
 for(const row of placements){
  const from=versionKey(row.ownerKind,row.ownerEntityId,row.parentVersionNumber);
  const key=JSON.stringify([from,row.placementId]);
  assert(!placementKeys.has(key),'Duplicate placement');
  placementKeys.add(key);
  edge(from,versionKey(row.childKind,row.childEntityId,row.childVersionNumber));
 }
 for(const row of references)edge(versionKey(row.ownerKind,row.ownerEntityId,row.ownerVersionNumber),
  versionKey(row.referenceKind,row.referenceEntityId,row.referenceVersionNumber));
 const active=new Set<string>(),complete=new Set<string>();
 function visit(key:string){
  assert(!active.has(key),'Cycle in pinned versions');
  if(complete.has(key))return;
  active.add(key);
  for(const child of graph.get(key)??[])visit(child);
  active.delete(key);
  complete.add(key);
 }
 for(const key of versionKeys)visit(key);
 const saved=await execute('ROOT_CREATE',{blockId:convertedResult.entityId,baseVersionNumber:convertedResult.currentVersionNumber,
  basisDate:'2026-11-07',timeZone:'Asia/Ulaanbaatar',mode:'REVIEW',draftState:'DRAFT',
  members:[],resources:[],externalReferences:[],overrides:[]});
 assert.equal(saved.status,'SUCCEEDED',saved.errorCode??'Converted block use save failed');
 const useId=(saved.result as {id:string}).id;
 const readback=await new CatalogUseService(db).get(useId,1,actor);
 assert.equal(readback.revision.baseVersionNumber,convertedResult.currentVersionNumber);
 assert.equal(readback.revision.executions.length,4);
 assert.equal(new Set(readback.revision.executions.map(row=>row.executionId)).size,4);

 // Rehearse read-only fallback after new versions and uses have already been saved.
 const preservedTables=[...protectedTables,'CatalogElement','CatalogContentSource','CatalogContentVersion','CatalogVersionPlacement',
  'CatalogVersionReference','CatalogRootUse','CatalogCommandRequest','CatalogCommandAudit','CatalogCommandPreview','CatalogJob','CatalogJobRow'];
 const beforeFreeze=await fingerprintTables(preservedTables);
 const leafVersion=leafVersions.at(-1)!.number;
 const afterFreezeInput={requestId:randomUUID(),operation:'CONTENT',payload:{
  kind:'ELEMENT',entityId:leaf.id,expectedVersionNumber:leafVersion,
  values:{customerText:'P12.5 합성 복귀 검증'},reason:'P12.5 격리 로컬 쓰기 복귀',
 }};
 const readOnlyUrl=new URL(url);
 readOnlyUrl.searchParams.set('connection_limit','1');
 const readOnly:PrismaClient=new Client({datasources:{db:{url:readOnlyUrl.toString()}}});
 try{
  await readOnly.$executeRawUnsafe('SET SESSION TRANSACTION READ ONLY');
  const [session]=await readOnly.$queryRaw<Array<{name:string;readOnly:bigint|number}>>`SELECT DATABASE() AS name, @@session.transaction_read_only AS readOnly`;
  assert.equal(session?.name,database);
  assert.equal(Number(session?.readOnly),1);
  const readActor=await new CatalogCommandService(readOnly,{employeeId:staff.id}).resolvedActor();
  assert.deepEqual(await new CatalogUseService(readOnly).get(useId,1,readActor),readback);
  assert.deepEqual(await new CatalogPinnedService(readOnly).resolve('BLOCK',convertedResult.entityId,convertedResult.currentVersionNumber),convertedTree);
  assert.equal(await readOnly.confirmationDocument.count(),beforeProtected.ConfirmationDocument!.count);
  assert.throws(()=>Reflect.get(catalogResolver.Mutation,'updateCatalogElement')(null,{id:leaf.id,input:{name:'blocked'}},{prisma:readOnly}),isLegacyBlocked);
  const stopped=new CatalogCommandService(readOnly,{employeeId:staff.id});
  await assert.rejects(stopped.preview(afterFreezeInput.operation,afterFreezeInput.payload));
  await assert.rejects(stopped.execute(afterFreezeInput),(error:unknown)=>(error as {code?:string}).code==='RESULT_UNKNOWN');
  assert.equal(await stopped.request(afterFreezeInput.requestId),null);
 }finally{await readOnly.$disconnect();}
 assert.deepEqual(await fingerprintTables(preservedTables),beforeFreeze);
 // A previous success is found by its original request ID. A write that never happened is compared again.
 assert.equal((await commands.request(conversionId))?.id,converted.id);
 const currentPreview=await commands.preview(afterFreezeInput.operation,afterFreezeInput.payload);
 const resumedInput={...afterFreezeInput,previewId:currentPreview.id};
 const afterFreeze=await commands.execute(resumedInput);
 assert.equal(afterFreeze.status,'SUCCEEDED',afterFreeze.errorCode??'Write resume failed');
 assert.equal((await commands.execute(resumedInput)).id,afterFreeze.id);
 assert.equal(await db.catalogContentVersion.count({where:{sourceKind:'ELEMENT',sourceEntityId:leaf.id}}),leafVersions.length+1);
 assert.deepEqual(await new CatalogUseService(db).get(useId,1,actor),readback);
 assert.deepEqual(await fingerprintTables(protectedTables),Object.fromEntries(protectedTables.map(table=>[table,beforeFreeze[table]])));
 const reviews=await db.catalogMigrationRecord.groupBy({by:['status'],_count:{_all:true}});
 console.log(JSON.stringify({
  rounds,originalVersions:initialVersions.length,native:Object.fromEntries(Object.entries(beforeNative).map(([name,row])=>[name,row.count])),
  protected:Object.fromEntries(Object.entries(beforeProtected).map(([name,row])=>[name,row.count])),
  reviews:Object.fromEntries(reviews.map(row=>[row.status,row._count._all])),
  integrity:{versions:versions.length,placements:placements.length,references:references.length,orphans:0,duplicates:0,cycles:0},
  rollbackRetry:{failed:failed.status,resumed:resumed.status,versions:leafVersions.length,idempotent:true},
  legacyConversion:{rows:preview.rows.length,originalPreserved:true,idempotent:true,blockedLegacyWrites:guards.length},
  savedUseReadback:{revision:readback.revision.number,executions:readback.revision.executions.length},
  readOnlyFallback:{existingDocuments:beforeProtected.ConfirmationDocument!.count,pinnedBlockPreserved:true,
   savedUsePreserved:true,legacyWriteDenied:true,newWriteDenied:true,previewWriteDenied:true,unchangedAtFreeze:true,
   resumedVersions:1,idempotentResume:true},
 }));
}finally{
 await db.$disconnect();
}
