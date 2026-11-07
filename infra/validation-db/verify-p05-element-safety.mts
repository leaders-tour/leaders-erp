import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {db} from './p02-test-client.mjs';
import {CatalogCommandService} from '../../apps/api/src/modules/catalog/catalog-command.service';
if(process.env.P04_SCREEN_PREVIEW!=='enabled'||process.env.P02_TEST_DATABASE!=='leaders_validation_p04_preview')throw Error('Fixed local preview only');
try{
 const ids=JSON.parse(fs.readFileSync(new URL('../../tmp/artifacts/validation-db/p05-element-test-ids.json',import.meta.url),'utf8')) as string[];
 const employee=await db.employee.findFirstOrThrow({where:{name:'P04 synthetic admin',role:'ADMIN'}}),commands=new CatalogCommandService(db,{employeeId:employee.id});
 const head=await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'ELEMENT',entityId:ids[0]!}},include:{currentVersion:true}}),content=head.currentVersion!.content as Record<string,any>;
 const place=await db.catalogContentSource.findFirstOrThrow({where:{kind:'PLACE',usageStatus:'ACTIVE',entityId:{not:content.defaultPlaceId??''},currentVersionNumber:{not:null}}});
 const definition=structuredClone(content.elementDefinition);
 if(definition.fields?.startLocation?.mode==='FIXED')definition.fields.startLocation.id=place.entityId;
 const payload={kind:'ELEMENT',entityId:head.entityId,expectedVersionNumber:head.currentVersionNumber,reason:'P05.1 장소 고정 참조 검증',values:{name:content.name,customerText:content.customerText,defaultPlaceId:place.entityId,definition}};
 const changed=await commands.execute({operation:'ELEMENT_SAVE',payload,requestId:randomUUID()});assert.equal(changed.status,'SUCCEEDED',changed.errorMessage??'');
 const version=(changed.result as {currentVersionNumber:number}).currentVersionNumber;
 const ref=await db.catalogVersionReference.findFirstOrThrow({where:{ownerKind:'ELEMENT',ownerEntityId:head.entityId,ownerVersionNumber:version,fieldPath:'defaultPlaceId'}});assert.equal(ref.referenceVersionNumber,place.currentVersionNumber);
 const invalid=await commands.execute({operation:'CONTENT',requestId:randomUUID(),payload:{kind:'ELEMENT',entityId:head.entityId,expectedVersionNumber:version,reason:'유형 우회 차단 검증',values:{kind:'TRANSFER'}}});assert.equal(invalid.status,'FAILED');
 const before=await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'ELEMENT',entityId:head.entityId}}});
 const missing=await commands.execute({operation:'ELEMENT_SAVE',requestId:randomUUID(),payload:{...payload,expectedVersionNumber:version,values:{...payload.values,defaultPlaceId:'missing-test-place'}}});assert.equal(missing.status,'FAILED');
 assert.deepEqual(await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'ELEMENT',entityId:head.entityId}}}),before);
 const ui=await db.catalogElement.findFirstOrThrow({where:{name:'[로컬 화면 검증] 차량 탑승'}});
 const saved=await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'ELEMENT',entityId:ui.id}},include:{currentVersion:true}});
 assert.equal(saved.currentVersionNumber,3);assert.equal((saved.currentVersion!.content as Record<string,any>).name,'[로컬 화면 검증] 차량 탑승 · 수정');
 assert.ok(!JSON.stringify(saved.currentVersion!.content).includes('저장되지 않는 시험 메모'));
 console.log('PASS P05.1 safety: fixed place version; missing reference and generic type bypass rejected atomically; browser create/edit v3; test memo absent from saved content');
}finally{await db.$disconnect();}
