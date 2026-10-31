import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {db} from './p02-test-client.mjs';
import {CatalogCommandService} from '../../apps/api/src/modules/catalog/catalog-command.service';
import {elementValueAnalysis} from '../../apps/api/src/modules/catalog/catalog-element-values';
if(process.env.P04_SCREEN_PREVIEW!=='enabled'||process.env.P02_TEST_DATABASE!=='leaders_validation_p04_preview')throw Error('Fixed local preview only');
try{
 const baseline={sources:await db.catalogContentSource.findMany({orderBy:{entityId:'asc'}}),versions:await db.catalogContentVersion.findMany({orderBy:{id:'asc'}}),gps:await db.catalogTelemetryOccurrence.findMany({orderBy:{id:'asc'}}),hotels:await db.accommodation.findMany({include:{options:true},orderBy:{id:'asc'}})};
 const actor=await db.employee.findFirstOrThrow({where:{name:'P04 synthetic admin',role:'ADMIN'}}),commands=new CatalogCommandService(db,{employeeId:actor.id});
 const base={startLocation:{mode:'DEFERRED'},endLocation:{mode:'SAME_START'},countryRule:'DEFERRED',timezoneRule:'DEFERRED',provision:'DEFERRED',customerCharge:'DEFERRED',costMode:'DEFERRED',counterpartRole:'GUIDE'};
 const definition=(amount:number|null)=>({schemaVersion:1,type:'MEETING',action:'START',participation:'INHERIT',note:'',fields:{...base,duration:{mode:'FIXED',amount,unit:'MIN'}}});
 const call=(operation:string,payload:Record<string,unknown>,previewId?:string)=>commands.execute({operation,payload,requestId:randomUUID(),...(previewId?{previewId}:{})});
 const head=(id:string)=>db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'ELEMENT',entityId:id}},include:{currentVersion:true}});
 async function save(id:string|null,def:unknown,name='[로컬 P05.3] 미팅'){
  const source=id?await head(id):null;
  const payload={kind:'ELEMENT',entityId:id,expectedVersionNumber:source?.currentVersionNumber??null,reason:'P05.3 로컬 값 상태 검증',values:{name,customerText:'수동 고객 문구 보존',defaultPlaceId:null,definition:def}};
  const receipt=await call('ELEMENT_SAVE',payload);assert.ok(['SUCCEEDED','UNCHANGED'].includes(receipt.status),receipt.errorMessage??receipt.status);return receipt.result as {entityId:string;currentVersionNumber:number};
 }
 async function lifecycle(id:string,change:Record<string,unknown>){const source=await head(id);return call('LIFECYCLE',{kind:'ELEMENT',entityId:id,expectedRevision:source.revision,reason:'P05.3 상태 전환 검증',...change});}
 const created=await save(null,definition(null)),id=created.entityId;let source=await head(id);
 assert.equal(source.usageStatus,'INACTIVE');assert.equal(source.draftCompleteness,'INCOMPLETE');
 assert.equal((await elementValueAnalysis(db,{entityId:id,expectedVersionNumber:source.currentVersionNumber,definition:definition(null)})).rows.find(row=>row.key==='duration')?.state,'MISSING_DATA');
 assert.equal((await lifecycle(id,{draftCompleteness:'READY'})).status,'FAILED');assert.equal((await lifecycle(id,{usageStatus:'ACTIVE'})).status,'FAILED');
 assert.equal((await lifecycle(id,{draftCompleteness:'READY',temporaryApproval:'TEMPORARILY_APPROVED'})).status,'FAILED');
 await save(id,definition(0));source=await head(id);
 const analysis=await elementValueAnalysis(db,{entityId:id,expectedVersionNumber:source.currentVersionNumber,definition:definition(0)});assert.equal(analysis.ready,true);assert.equal(analysis.rows.find(row=>row.key==='duration')?.state,'ZERO');
 const version=source.currentVersionNumber;
 const payload={kind:'ELEMENT',entityId:id,expectedRevision:source.revision,reason:'P05.3 오래된 준비 미리보기',draftCompleteness:'READY'};
 const preview=await commands.preview('LIFECYCLE',payload);await save(id,definition(null));assert.equal((await call('LIFECYCLE',payload,preview.id)).errorCode,'STALE_PREVIEW');
 assert.equal((await lifecycle(id,{draftCompleteness:'READY'})).status,'FAILED');await save(id,definition(0));
 assert.equal((await lifecycle(id,{draftCompleteness:'READY'})).status,'SUCCEEDED');assert.equal((await lifecycle(id,{usageStatus:'ACTIVE'})).status,'SUCCEEDED');
 const ready=await head(id);assert.equal(ready.temporaryApproval,'UNREVIEWED');
 await save(id,definition(null));assert.equal((await head(id)).draftCompleteness,'INCOMPLETE');assert.equal((await lifecycle(id,{usageStatus:'INACTIVE'})).status,'SUCCEEDED');
 await save(id,definition(0));
 const old=await db.catalogContentVersion.findUniqueOrThrow({where:{sourceKind_sourceEntityId_number:{sourceKind:'ELEMENT',sourceEntityId:id,number:version!}}});assert.equal((old.content as any).elementDefinition.fields.duration.amount,0);
 const places=await db.catalogContentSource.findMany({where:{kind:'PLACE',usageStatus:'ACTIVE'},take:2});assert.equal(places.length,2);
 const routeReceipt=await call('CREATE_SOURCE',{kind:'ROUTE',reason:'P05.3 단위 검증 합성 경로',values:{name:'[로컬 P05.3] 단위 검증 경로',fromPlaceId:places[0].entityId,toPlaceId:places[1].entityId}});assert.equal(routeReceipt.status,'SUCCEEDED',routeReceipt.errorMessage??'');
 const route=routeReceipt.result as {entityId:string;currentVersionNumber:number};
 const refDef={schemaVersion:1,type:'MOVEMENT',action:'VEHICLE',participation:'INHERIT',note:'',fields:{...base,counterpartRole:undefined,routeMode:'REGISTERED',routeId:route.entityId,duration:{mode:'REFERENCE',rule:'ROUTE_DURATION',unit:'MIN'},distance:{mode:'REFERENCE',rule:'ROUTE_DISTANCE',unit:'KM'}}};delete refDef.fields.counterpartRole;
 const missing=await save(null,refDef,'[로컬 P05.3] 참조 자료 없음');
 const missingAnalysis=await elementValueAnalysis(db,{entityId:missing.entityId,expectedVersionNumber:missing.currentVersionNumber,definition:refDef});assert.equal(missingAnalysis.rows.find(row=>row.key==='duration')?.state,'MISSING_DATA');
 const change=await call('CONTENT',{kind:'ROUTE',entityId:route.entityId,expectedVersionNumber:route.currentVersionNumber,reason:'P05.3 합성 경로 시간·거리 입력',values:{averageTravelHours:1.5,averageDistanceKm:100}});assert.equal(change.status,'SUCCEEDED',change.errorMessage??'');
 const converted=await save(null,refDef,'[로컬 P05.3] 경로 단위 변환');
 const convertedAnalysis=await elementValueAnalysis(db,{entityId:converted.entityId,expectedVersionNumber:converted.currentVersionNumber,definition:refDef});assert.equal(convertedAnalysis.rows.find(row=>row.key==='duration')?.amount,90);assert.ok(convertedAnalysis.rows.find(row=>row.key==='duration')?.conversion);
 const beforeRead={sources:await db.catalogContentSource.findMany({orderBy:{entityId:'asc'}}),versions:await db.catalogContentVersion.count()};
 assert.equal((await elementValueAnalysis(db,{entityId:missing.entityId,expectedVersionNumber:missing.currentVersionNumber,definition:refDef})).rows.find(row=>row.key==='duration')?.state,'MISSING_DATA');
 assert.deepEqual(await db.catalogContentSource.findMany({orderBy:{entityId:'asc'}}),beforeRead.sources);assert.equal(await db.catalogContentVersion.count(),beforeRead.versions);
 // Querying saved and draft values writes no source/version, preserves old pinned missing data.
 assert.deepEqual(await db.catalogContentSource.findMany({where:{entityId:{in:baseline.sources.map((row:any)=>row.entityId)}},orderBy:{entityId:'asc'}}),baseline.sources);
 assert.deepEqual(await db.catalogContentVersion.findMany({where:{id:{in:baseline.versions.map((row:any)=>row.id)}},orderBy:{id:'asc'}}),baseline.versions);
 assert.deepEqual(await db.catalogTelemetryOccurrence.findMany({orderBy:{id:'asc'}}),baseline.gps);assert.deepEqual(await db.accommodation.findMany({include:{options:true},orderBy:{id:'asc'}}),baseline.hotels);
 fs.writeFileSync(new URL('../../tmp/artifacts/validation-db/p05-3-fixtures.json',import.meta.url),JSON.stringify({id,converted:converted.entityId,missing:missing.entityId}),{mode:0o600});
 console.log('PASS P05.3 local incomplete save; zero vs missing; READY/ACTIVE/approval guards; stale preview; deactivation; immutable versions; pinned 1.5h -> 90min; prior sources/GPS/lodging unchanged');
}finally{await db.$disconnect();}
