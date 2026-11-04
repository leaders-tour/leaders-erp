import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {db} from './p02-test-client.mjs';
import {CatalogCommandService} from '../../apps/api/src/modules/catalog/catalog-command.service';
import {CatalogService} from '../../apps/api/src/modules/catalog/catalog.service';
import {CatalogVersionService,canonical,hash} from '../../apps/api/src/modules/catalog/catalog-version.service';
import {CatalogMigrationService} from '../../apps/api/src/modules/catalog/catalog-migration.service';
import {CatalogElementService} from '../../apps/api/src/modules/catalog/catalog-element.service';
import {CatalogPinnedService} from '../../apps/api/src/modules/catalog/catalog-pinned.service';
import {elementListContext} from '../../apps/api/src/modules/catalog/catalog-element-listing';
import {newCatalogSetDefinition} from '../../packages/validation/src/catalog-set';
if(process.env.P04_SCREEN_PREVIEW!=='enabled'||process.env.P02_TEST_DATABASE!=='leaders_validation_p04_preview')throw Error('Fixed local preview required');
try{
 const baseline={sources:await db.catalogContentSource.findMany(),versions:await db.catalogContentVersion.findMany(),uses:await db.catalogRootUse.findMany({include:{revisions:{include:{executions:true},orderBy:{number:'asc'}}},orderBy:{id:'asc'}}),gps:await db.catalogTelemetryOccurrence.findMany({orderBy:{id:'asc'}}),hotels:await db.accommodation.findMany({include:{options:true},orderBy:{id:'asc'}}),trips:await db.confirmedTrip.count(),docs:await db.confirmationDocument.count()};
 const actor=await db.employee.findFirstOrThrow({where:{name:'P04 synthetic admin',role:'ADMIN'}}),commands=new CatalogCommandService(db,{employeeId:actor.id});
 const run=(operation:string,payload:any)=>commands.execute({operation,payload:{reason:'P06.6 로컬 왕복·레거시 검증',...payload},requestId:randomUUID()});
 const head=(id:string)=>db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'ELEMENT',entityId:id}},include:{currentVersion:true}});
 const phrase='  기존 문구\n이동 및 식사 — 조건식으로 자동 변환하지 않음  ';
 const leafResult=await run('ELEMENT_SAVE',{kind:'ELEMENT',entityId:null,expectedVersionNumber:null,values:{name:'[로컬 P06.6] 왕복 단일 이동',customerText:'이동',defaultPlaceId:null,definition:{schemaVersion:1,type:'MOVEMENT',action:'VEHICLE',participation:'INHERIT',note:'합성',fields:{startLocation:{mode:'DEFERRED'},endLocation:{mode:'SAME_START'},duration:{mode:'FIXED',unit:'MIN',amount:60},countryRule:'DEFERRED',timezoneRule:'DEFERRED',provision:'PROVIDED',customerCharge:'INCLUDED',costMode:'DEFERRED',routeMode:'MATCH',distance:{mode:'DEFERRED'},vehicleCount:{mode:'DEFERRED'},fuelEfficiency:{mode:'DEFERRED'}}}}});assert.equal(leafResult.status,'SUCCEEDED',leafResult.errorMessage??'');
 const leafId=(leafResult.result as any).entityId;
 async function active(id:string){for(const patch of [{draftCompleteness:'READY'},{usageStatus:'ACTIVE'}]){const r=await run('LIFECYCLE',{kind:'ELEMENT',entityId:id,expectedRevision:(await head(id)).revision,...patch});assert.ok(['SUCCEEDED','UNCHANGED'].includes(r.status),r.errorMessage??'');}}
 await active(leafId);
 const item=async(id:string,key:string)=>({clientKey:key,placementId:null,role:'SET_MEMBER',childKind:'ELEMENT',childEntityId:id,childVersionNumber:(await head(id)).currentVersionNumber,dayOffset:0,fromKey:null,toKey:null,fields:[]});
 async function set(name:string,placements:any[]){const r=await run('ELEMENT_SET_APPLY',{kind:'ELEMENT',entityId:null,expectedVersionNumber:null,name,customerText:phrase,definition:newCatalogSetDefinition(),placements});assert.equal(r.status,'SUCCEEDED',r.errorMessage??'');const id=(r.result as any).entityId;await active(id);return id;}
 const innerId=await set('[로컬 P06.6] 하위 반복 세트',[await item(leafId,'one'),await item(leafId,'two')]);
 const parentId=await set('[로컬 P06.6] 왕복 검증 세트',[await item(innerId,'inner'),await item(leafId,'three')]);
 const native=await new CatalogService(db).createElement({name:'[로컬 P06.6] 기존 세트 원문 보존',kind:'MIXED',composition:'SET',status:'INACTIVE',customerText:phrase});
 await db.catalogElementItem.create({data:{setElementId:native.id,memberElementId:leafId,orderIndex:0}});
 await new CatalogVersionService(db).capture({kind:'ELEMENT',entityId:native.id,expectedVersionNumber:null,reason:'로컬 합성 레거시 기준'});
 const reads=await db.catalogContentVersion.count(),audits=await db.catalogCommandAudit.count();
 const index=await new CatalogElementService(db).index(),context=await elementListContext(db),tree=await new CatalogPinnedService(db).resolve('ELEMENT',parentId,(await head(parentId)).currentVersionNumber!);
 assert.equal(index.find(r=>r.id===native.id)?.editable,false);assert.ok(context.unresolvedOwners.some(r=>r.id===native.id));
 const usages=context.usages.filter(r=>r.elementId===leafId&&[innerId,parentId].includes(r.ownerId));assert.equal(usages.length,5);assert.equal(new Set(usages.map(r=>r.ownerId)).size,2);assert.equal(new Set(usages.map(r=>r.key)).size,5);assert.equal(tree.nodes.filter(n=>n.entityId===leafId).length,3);
 assert.equal(await db.catalogContentVersion.count(),reads);assert.equal(await db.catalogCommandAudit.count(),audits);
 const legacyHead=await head(native.id),legacyVersion=legacyHead.currentVersion!;
 const refused=await run('ELEMENT_SET_APPLY',{kind:'ELEMENT',entityId:native.id,expectedVersionNumber:legacyHead.currentVersionNumber,name:native.name,customerText:phrase,definition:newCatalogSetDefinition(),placements:[]});assert.equal(refused.status,'FAILED');assert.equal(refused.errorCode,'REVIEW_REQUIRED');
 const raw=await new CatalogMigrationService(db).raw('ELEMENT',native.id);
 const migrated=await run('MIGRATE_SOURCE',{kind:'ELEMENT',entityId:native.id,expectedVersionNumber:legacyHead.currentVersionNumber,expectedNativeHash:hash(canonical(raw))});assert.equal(migrated.status,'SUCCEEDED',migrated.errorMessage??'');
 const after=await head(native.id);assert.equal((after.currentVersion!.content as any).customerText,phrase);assert.equal((after.currentVersion!.content as any).phraseRules,undefined);assert.deepEqual(await db.catalogContentVersion.findUniqueOrThrow({where:{id:legacyVersion.id}}),legacyVersion);
 assert.equal((await new CatalogPinnedService(db).resolve('ELEMENT',native.id,after.currentVersionNumber!)).nodes.filter(n=>n.entityId===leafId).length,1);
 const untouchedNative=await new CatalogService(db).createElement({name:'[로컬 P06.6] 검토 대기 기존 세트',kind:'MIXED',composition:'SET',status:'INACTIVE',customerText:phrase});await db.catalogElementItem.create({data:{setElementId:untouchedNative.id,memberElementId:leafId,orderIndex:0}});await new CatalogVersionService(db).capture({kind:'ELEMENT',entityId:untouchedNative.id,expectedVersionNumber:null,reason:'로컬 레거시 화면 검증'});
 for(const source of baseline.sources)assert.deepEqual(await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:source.kind,entityId:source.entityId}}}),source);
 for(const version of baseline.versions)assert.deepEqual(await db.catalogContentVersion.findUniqueOrThrow({where:{id:version.id}}),version);
 assert.deepEqual(await db.catalogRootUse.findMany({include:{revisions:{include:{executions:true},orderBy:{number:'asc'}}},orderBy:{id:'asc'}}),baseline.uses);assert.deepEqual(await db.catalogTelemetryOccurrence.findMany({orderBy:{id:'asc'}}),baseline.gps);assert.deepEqual(await db.accommodation.findMany({include:{options:true},orderBy:{id:'asc'}}),baseline.hotels);assert.equal(await db.confirmedTrip.count(),baseline.trips);assert.equal(await db.confirmationDocument.count(),baseline.docs);
 fs.writeFileSync(new URL('../../tmp/artifacts/validation-db/p06-6-fixtures.json',import.meta.url),JSON.stringify({parentId,innerId,leafId,legacyId:untouchedNative.id,employeeId:actor.id},null,2));
 console.log('PASS P06.6: two owners/five distinct occurrences, three nested leaves, read-only index/pinned/counts; legacy empty overwrite rejected, explicit migration keeps exact whitespace text and old version, no generated rules; all preexisting sources/versions/root uses/GPS/hotels/trips/documents unchanged');
}finally{await db.$disconnect();}
