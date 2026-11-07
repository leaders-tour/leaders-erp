import assert from 'node:assert/strict';
import fs from 'node:fs';
import {db} from './p02-test-client.mjs';
import {CatalogCommandService} from '../../apps/api/src/modules/catalog/catalog-command.service';
import {managedJobResult} from '../../apps/api/src/modules/catalog/catalog-job-result.service';
if(process.env.P04_SCREEN_PREVIEW!=='enabled'||process.env.P02_TEST_DATABASE!=='leaders_validation_p04_preview')throw Error('Fixed local validation DB only');
try{
 const fixture=JSON.parse(fs.readFileSync(new URL('../../tmp/artifacts/validation-db/p10-5-screen.json',import.meta.url),'utf8'));
 const employee=await db.employee.findFirstOrThrow({where:{name:'P04 synthetic admin',role:'ADMIN',isActive:true}});
 const actor=await new CatalogCommandService(db,{employeeId:employee.id}).resolvedActor();
 const previous=await db.$transaction(tx=>managedJobResult(tx,fixture.id,actor));assert.ok(previous.nextId);
 const current=await db.$transaction(tx=>managedJobResult(tx,previous.nextId!,actor));
 assert.equal(current.status,'SUCCEEDED');assert.equal(current.retainedCount,1);
 const prior=previous.rows.find(r=>r.id===fixture.successId)!,retained=current.rows.find(r=>r.id===fixture.successId)!;
 assert.equal(retained.version,fixture.successVersion);assert.equal(retained.requestId,prior.requestId);assert.equal(retained.commandId,prior.commandId);assert.equal(retained.inherited,true);
 const edited=current.rows.find(r=>r.id===fixture.failedId)!;assert.equal(edited.inherited,false);assert.equal(edited.name,'[합성 P10.5] 화면에서 실패 행 정정');
 const stored=await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'PLACE',entityId:retained.id!}}});
 assert.equal(stored.currentVersionNumber,fixture.successVersion);
 console.log('PASS browser correction: only failed place re-executed; success kept exact request/receipt/version; original and retry cross-linked',current.id);
}finally{await db.$disconnect();}
