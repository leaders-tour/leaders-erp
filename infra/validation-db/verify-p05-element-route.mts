import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {db} from './p02-test-client.mjs';
import {CatalogCommandService} from '../../apps/api/src/modules/catalog/catalog-command.service';
if(process.env.P04_SCREEN_PREVIEW!=='enabled'||process.env.P02_TEST_DATABASE!=='leaders_validation_p04_preview')throw Error('Fixed local preview only');
try{
 const actor=await db.employee.findFirstOrThrow({where:{name:'P04 synthetic admin',role:'ADMIN'}}),commands=new CatalogCommandService(db,{employeeId:actor.id});
 const places=await db.catalogContentSource.findMany({where:{kind:'PLACE',usageStatus:'ACTIVE',currentVersionNumber:{not:null}},orderBy:{entityId:'asc'},take:2});assert.equal(places.length,2);
 let route=await db.catalogRoute.findFirst({where:{name:'[로컬 P05.2] 경로 대조 검증'}});
 if(!route){const receipt=await commands.execute({operation:'CREATE_SOURCE',requestId:randomUUID(),payload:{kind:'ROUTE',reason:'P05.2 로컬 경로 대조 fixture',values:{name:'[로컬 P05.2] 경로 대조 검증',fromPlaceId:places[0].entityId,toPlaceId:places[1].entityId}}});assert.equal(receipt.status,'SUCCEEDED',receipt.errorMessage??'');route=await db.catalogRoute.findUniqueOrThrow({where:{id:(receipt.result as {entityId:string}).entityId}});}
 const ids=JSON.parse(fs.readFileSync(new URL('../../tmp/artifacts/validation-db/p05-element-test-ids.json',import.meta.url),'utf8')) as string[];
 const source=await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'ELEMENT',entityId:ids[2]!}},include:{currentVersion:true}}),c=source.currentVersion!.content as Record<string,any>;
 const values={name:c.name,customerText:c.customerText,defaultPlaceId:route.fromPlaceId,definition:{...c.elementDefinition,fields:{...c.elementDefinition.fields,startLocation:{mode:'FIXED',id:route.fromPlaceId},endLocation:{mode:'FIXED',id:route.toPlaceId},routeMode:'REGISTERED',routeId:route.id}}};
 const payload={kind:'ELEMENT',entityId:source.entityId,expectedVersionNumber:source.currentVersionNumber,reason:'P05.2 경로와 장소 정합성 검증',values};
 const invalid=await commands.execute({operation:'ELEMENT_SAVE',requestId:randomUUID(),payload:{...payload,values:{...values,defaultPlaceId:route.toPlaceId,definition:{...values.definition,fields:{...values.definition.fields,startLocation:{mode:'FIXED',id:route.toPlaceId}}}}}});assert.equal(invalid.status,'FAILED');assert.equal(invalid.errorCode,'VALIDATION_FAILED');
 assert.equal((await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'ELEMENT',entityId:source.entityId}}})).currentVersionNumber,source.currentVersionNumber);
 const saved=await commands.execute({operation:'ELEMENT_SAVE',requestId:randomUUID(),payload});assert.ok(['SUCCEEDED','UNCHANGED'].includes(saved.status),saved.errorMessage??saved.status);
 assert.ok(await db.catalogVersionReference.findFirst({where:{ownerKind:'ELEMENT',ownerEntityId:source.entityId,ownerVersionNumber:(saved.result as {currentVersionNumber:number}).currentVersionNumber,fieldPath:'elementDefinition.fields.routeId',referenceKind:'ROUTE',referenceEntityId:route.id}}));
 console.log('PASS registered route and endpoints pinned; conflicting fixed start rejected without changing parent');
}finally{await db.$disconnect();}
