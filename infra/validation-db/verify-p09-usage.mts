import assert from 'node:assert/strict';
import fs from 'node:fs';
import {db} from './p02-test-client.mjs';
import {CatalogCommandService} from '../../apps/api/src/modules/catalog/catalog-command.service';
import {catalogUsageReport} from '../../apps/api/src/modules/catalog/catalog-usage.service';
if(process.env.P04_SCREEN_PREVIEW!=='enabled'||process.env.P02_TEST_DATABASE!=='leaders_validation_p04_preview')throw Error('Dedicated local preview only');
try{
 const employee=await db.employee.findFirstOrThrow({where:{name:'P04 synthetic admin'}}),actor=await new CatalogCommandService(db,{employeeId:employee.id}).resolvedActor(),f=JSON.parse(fs.readFileSync(new URL('../../tmp/artifacts/validation-db/p08-6-fixtures.json',import.meta.url),'utf8'));
 const snapshot=async()=>({sources:await db.catalogContentSource.findMany({orderBy:[{kind:'asc'},{entityId:'asc'}]}),versions:await db.catalogContentVersion.findMany({orderBy:{id:'asc'}}),uses:await db.catalogRootUse.findMany({orderBy:{id:'asc'}}),revisions:await db.catalogUseRevision.findMany({orderBy:[{useId:'asc'},{number:'asc'}]}),docs:await db.confirmationDocument.findMany({orderBy:{id:'asc'}}),commands:await db.catalogCommandRequest.count(),audits:await db.catalogCommandAudit.count(),trips:await db.confirmedTrip.count()});
 const before=await snapshot();
 const readDb=db.$extends({query:{catalogTelemetrySegmentVersion:{async create({args,query}:any){return query(args);}}}});
 const route=await readDb.$transaction(tx=>catalogUsageReport(tx,{kind:'ROUTE',entityId:f.routeId},actor),{isolationLevel:'RepeatableRead',timeout:60000});
 fs.writeFileSync(new URL('../../tmp/artifacts/validation-db/p09-1-report.json',import.meta.url),JSON.stringify(route,null,2));
 assert(route.owners.some(o=>o.scope==='USE'&&o.id===f.useId));assert(route.owners.some(o=>o.scope==='SOURCE'&&o.id===f.journeyId));
 const primary=route.owners.find(o=>o.scope==='USE'&&o.id===f.useId)!;assert(primary.occurrences.some(o=>o.versionDifferent));assert(primary.occurrences.some(o=>o.fields.some(x=>x.path.includes('manualTime')&&x.valueDifferent)));
 assert(!route.owners.some(o=>o.scope==='SOURCE'&&o.id===f.routeId));assert(route.documents.scope.includes('미연동'));
 const again=await db.$transaction(tx=>catalogUsageReport(tx,{kind:'ROUTE',entityId:f.routeId},actor),{isolationLevel:'RepeatableRead',timeout:60000});assert.deepEqual(route,again);assert.deepEqual(await snapshot(),before);
 const rollback=new Error('ROLLBACK_P09_DOCUMENT_FIXTURE');
 await assert.rejects(db.$transaction(async tx=>{
  const user=await tx.user.create({data:{name:'[합성 P09.1] 문서 연결 시험'}}),trip=await tx.confirmedTrip.create({data:{userId:user.id}});
  const doc=await tx.confirmationDocument.create({data:{confirmedTripId:trip.id,versionNumber:1,documentNumber:'[합성 P09.1] 발행 고정 근거',status:'PUBLISHED',createdByEmployeeId:employee.id,snapshot:{catalogTrace:{schemaVersion:1,source:{kind:'JOURNEY',entityId:f.journeyId,version:f.version},use:{id:f.useId,revision:3}},customerText:'고객 문구 변경 금지'}}});
  await tx.confirmationDocument.create({data:{confirmedTripId:trip.id,versionNumber:2,status:'PUBLISHED',createdByEmployeeId:employee.id,snapshot:{text:'이름만 같은 '+f.routeId}}});
  const r=await catalogUsageReport(tx,{kind:'ROUTE',entityId:f.routeId},actor);assert(r.owners.some(o=>o.scope==='DOCUMENT'&&o.id===doc.id&&o.readOnly));assert.equal(r.documents.linked,route.documents.linked+1);assert.equal(r.documents.unlinked,route.documents.unlinked+1);assert.deepEqual(await tx.confirmationDocument.findUniqueOrThrow({where:{id:doc.id}}),doc);
  const staff=await tx.employee.create({data:{name:'P09 other staff',email:'p09-other@example.invalid',passwordHash:'synthetic',role:'STAFF'}}),restricted=await catalogUsageReport(tx,{kind:'ROUTE',entityId:f.routeId},{key:staff.id,employeeId:staff.id,systemActor:null,role:'STAFF'});assert(!restricted.owners.some(o=>o.scope==='USE'||o.scope==='DOCUMENT'));
  const ef=JSON.parse(fs.readFileSync(new URL('../../tmp/artifacts/validation-db/p09-1-fixtures.json',import.meta.url),'utf8'));
  const element=await catalogUsageReport(tx,{kind:'ELEMENT',entityId:ef.elementId},actor);assert.equal(element.counts.owners,5);assert.equal(element.counts.placements,10);assert(element.owners.flatMap(o=>o.occurrences).some(o=>o.fields.some(f=>f.origin==='OVERRIDE'&&f.current.value===45&&f.target.value===45&&f.valueDifferent===false&&f.versionDifferent)));
  const place=await tx.catalogContentSource.findFirstOrThrow({where:{kind:'PLACE',currentVersionNumber:{not:null}}});const region=await tx.catalogContentSource.findFirstOrThrow({where:{kind:'REGION',currentVersionNumber:{not:null}}});for(const h of [place,region]){const report=await catalogUsageReport(tx,{kind:h.kind,entityId:h.entityId},actor);assert(report.target.version>0);}
  throw rollback;
 },{isolationLevel:'RepeatableRead',timeout:60000}),e=>e===rollback);
 assert.deepEqual(await snapshot(),before);
 fs.writeFileSync(new URL('../../tmp/artifacts/validation-db/p09-1-report.json',import.meta.url),JSON.stringify(route,null,2));console.log('PASS P09.1 retained route→journey/local-use paths, stored30/latest40 difference, current-head only, structured immutable document trace vs unlinked prose, staff owner scope, REGION/PLACE traversal, rollback fixtures, repeated read is deterministic and all source/version/use/document/audit/trip state unchanged');
}finally{await db.$disconnect();}
