import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {db} from './p02-test-client.mjs';
import {CatalogCommandService} from '../../apps/api/src/modules/catalog/catalog-command.service';
if(process.env.P04_SCREEN_PREVIEW!=='enabled'||process.env.P02_TEST_DATABASE!=='leaders_validation_p04_preview')throw Error('Fixed local preview only');
try{
 const native=await db.catalogElement.findFirstOrThrow({where:{name:'[로컬 P05.2] 차량 이동'}});
 const source=await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'ELEMENT',entityId:native.id}},include:{currentVersion:true}});
 const c=source.currentVersion!.content as Record<string,any>;
 assert.equal(c.elementDefinition.fields.duration.amount,0);assert.equal(c.elementDefinition.fields.vehicleCount.amount,1);assert.equal(c.elementDefinition.fields.fuelEfficiency.amount,10);assert.ok(c.elementDefinition.fields.startLocation.id);assert.equal(c.defaultPlaceId,c.elementDefinition.fields.startLocation.id);
 const ref=await db.catalogVersionReference.findFirstOrThrow({where:{ownerKind:'ELEMENT',ownerEntityId:native.id,ownerVersionNumber:source.currentVersionNumber,fieldPath:'elementDefinition.fields.startLocation'}});
 const child=await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'PLACE',entityId:ref.referenceEntityId}},include:{currentVersion:true}});
 assert.equal((child.currentVersion!.content as Record<string,any>).name,'[로컬 P05.2] 출입구');
 assert.ok(!(JSON.stringify(c).includes('returnToken')||JSON.stringify(c).includes('placeReturn')));
 const actor=await db.employee.findFirstOrThrow({where:{name:'P04 synthetic admin',role:'ADMIN'}}),commands=new CatalogCommandService(db,{employeeId:actor.id});
 const payload={kind:'ELEMENT',entityId:native.id,expectedVersionNumber:source.currentVersionNumber,reason:'P05.2 중첩 장소 참조 미리보기 무효화 검증',values:{name:c.name,customerText:c.customerText,defaultPlaceId:c.defaultPlaceId,definition:c.elementDefinition}};
 const preview=await commands.preview('ELEMENT_SAVE',payload);
 const name=(child.currentVersion!.content as Record<string,any>).name;
 const changed=await commands.execute({operation:'CONTENT',requestId:randomUUID(),payload:{kind:'PLACE',entityId:child.entityId,expectedVersionNumber:child.currentVersionNumber,reason:'P05.2 합성 장소 버전 변화 검증',values:{name:name+' · 검증'}}});assert.equal(changed.status,'SUCCEEDED');
 const stale=await commands.execute({operation:'ELEMENT_SAVE',requestId:randomUUID(),previewId:preview.id,payload});assert.equal(stale.errorCode,'STALE_PREVIEW');
 const restored=await commands.execute({operation:'CONTENT',requestId:randomUUID(),payload:{kind:'PLACE',entityId:child.entityId,expectedVersionNumber:(changed.result as {currentVersionNumber:number}).currentVersionNumber,reason:'P05.2 합성 장소 이름 복구',values:{name}}});assert.equal(restored.status,'SUCCEEDED');
 assert.equal((await db.catalogVersionReference.findFirstOrThrow({where:{ownerKind:'ELEMENT',ownerEntityId:native.id,ownerVersionNumber:source.currentVersionNumber,fieldPath:'elementDefinition.fields.startLocation'}})).referenceVersionNumber,ref.referenceVersionNumber);
 console.log('PASS actual place return saved endpoint+zero+vehicle+efficiency; nested reference preview stale rejected; synthetic place name restored; adopted version retained');
}finally{await db.$disconnect();}
