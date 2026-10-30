import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {db} from './p02-test-client.mjs';
import {CatalogCommandService} from '../../apps/api/src/modules/catalog/catalog-command.service';
import {CatalogElementService} from '../../apps/api/src/modules/catalog/catalog-element.service';
import {ELEMENT_ACTION_TYPES} from '../../packages/validation/src/catalog-element-definition';
import {canonical,hash} from '../../apps/api/src/modules/catalog/catalog-version.service';
if(process.env.P04_SCREEN_PREVIEW!=='enabled'||process.env.P02_TEST_DATABASE!=='leaders_validation_p04_preview')throw Error('Fixed local preview only');
const ids:string[]=[];
try{
  const employee=await db.employee.findFirstOrThrow({where:{name:'P04 synthetic admin',role:'ADMIN'}}),commands=new CatalogCommandService(db,{employeeId:employee.id});
  const baseline={sources:await db.catalogContentSource.findMany({orderBy:{entityId:'asc'}}),versions:await db.catalogContentVersion.findMany({orderBy:{id:'asc'}}),gps:await db.catalogTelemetryOccurrence.findMany({orderBy:{id:'asc'}}),hotels:await db.accommodation.findMany({include:{options:true},orderBy:{id:'asc'}})};
  const service=new CatalogElementService(db);
  const beforeIndex=hash(canonical(await service.index()));await service.index();assert.equal(hash(canonical(await service.index())),beforeIndex);
  const body=(type:string,action:string)=>({kind:'ELEMENT',entityId:null,expectedVersionNumber:null,reason:'P05.1 로컬 합성 검증',values:{name:`[로컬 검증 P05] ${ELEMENT_ACTION_TYPES[type as keyof typeof ELEMENT_ACTION_TYPES].label}`,customerText:'기본문구 보존',defaultPlaceId:null,definition:{schemaVersion:1,type,action,participation:'INHERIT',note:'시험값은 저장하지 않음'}}});
  const run=(payload:Record<string,unknown>)=>commands.execute({operation:'ELEMENT_SAVE',payload,requestId:randomUUID()});
  for(const [type,definition] of Object.entries(ELEMENT_ACTION_TYPES)){
    const payload=body(type,Object.keys(definition.actions)[0]!);
    const preview=await commands.preview('ELEMENT_SAVE',payload);assert.equal(await db.catalogContentSource.count(),baseline.sources.length+ids.length);
    const requestId=randomUUID(),receipt=await commands.execute({operation:'ELEMENT_SAVE',payload,requestId,previewId:preview.id});
    assert.equal(receipt.status,'SUCCEEDED',receipt.errorMessage??'');assert.ok(receipt.result);
    const result=receipt.result as {entityId:string;currentVersionNumber:number};ids.push(result.entityId);
    assert.equal((await commands.execute({operation:'ELEMENT_SAVE',payload,requestId,previewId:preview.id})).id,receipt.id);
    const saved=await db.catalogContentVersion.findUniqueOrThrow({where:{sourceKind_sourceEntityId_number:{sourceKind:'ELEMENT',sourceEntityId:result.entityId,number:result.currentVersionNumber}}});
    assert.equal((saved.content as Record<string,any>).elementDefinition.type,type);
    const updated={...payload,entityId:result.entityId,expectedVersionNumber:result.currentVersionNumber,values:{...payload.values,name:payload.values.name+' 편집'}};
    const edit=await run(updated);assert.equal(edit.status,'SUCCEEDED',edit.errorMessage??'');
    const same=await run({...updated,expectedVersionNumber:(edit.result as {currentVersionNumber:number}).currentVersionNumber});assert.equal(same.status,'UNCHANGED');
    assert.deepEqual((await db.catalogContentVersion.findUniqueOrThrow({where:{id:saved.id}})).content,saved.content);
    assert.equal((await run(updated)).status,'FAILED');
    const invalid=await run({...updated,expectedVersionNumber:(edit.result as {currentVersionNumber:number}).currentVersionNumber,values:{...updated.values,definition:{...payload.values.definition,action:'BOARD,ALIGHT'}}});assert.equal(invalid.status,'FAILED');
  }
  const list=await service.index();for(const id of ids)assert.equal(list.find(row=>row.id===id)?.classification,'CONFIRMED');
  const old=baseline.sources.filter((row:any)=>row.kind==='ELEMENT');for(const row of old){const entry=list.find(value=>value.id===row.entityId);if(entry&&!('elementDefinition' in entry.content))assert.equal(entry.classification,'REVIEW_REQUIRED');}
  assert.deepEqual(await db.catalogContentSource.findMany({where:{entityId:{in:baseline.sources.map((r:any)=>r.entityId)}},orderBy:{entityId:'asc'}}),baseline.sources);
  assert.deepEqual(await db.catalogContentVersion.findMany({where:{id:{in:baseline.versions.map((r:any)=>r.id)}},orderBy:{id:'asc'}}),baseline.versions);
  assert.deepEqual(await db.catalogTelemetryOccurrence.findMany({orderBy:{id:'asc'}}),baseline.gps);
  assert.deepEqual(await db.accommodation.findMany({include:{options:true},orderBy:{id:'asc'}}),baseline.hotels);
  fs.writeFileSync(new URL('../../tmp/artifacts/validation-db/p05-element-test-ids.json',import.meta.url),JSON.stringify(ids),{mode:0o600});
  console.log('PASS P05.1: ten action types create/edit/read; single action validation; preview read-only; replay idempotence; stale versions rejected; old content/GPS/hotels unchanged');
}finally{await db.$disconnect();}
