import assert from 'node:assert/strict';
import {db} from './p02-test-client.mjs';
import {CatalogService} from '../../apps/api/src/modules/catalog/catalog.service';
import {CatalogVersionService,canonical,hash} from '../../apps/api/src/modules/catalog/catalog-version.service';
import {CatalogMigrationService} from '../../apps/api/src/modules/catalog/catalog-migration.service';
import {elementListContext} from '../../apps/api/src/modules/catalog/catalog-element-listing';
if(process.env.P04_SCREEN_PREVIEW!=='enabled'||process.env.P02_TEST_DATABASE!=='leaders_validation_p04_preview')throw Error('Fixed local preview required');
try{
 const native=new CatalogService(db),versions=new CatalogVersionService(db),leaf=await native.createElement({name:'[로컬 P05.6] 기존 연결 이관 보존',kind:'MEETING',composition:'SINGLE',status:'INACTIVE'}),set=await native.createElement({name:'[로컬 P05.6] 기존 세트 이관 보존',kind:'MIXED',composition:'SET'});
 await native.addElementSetItem({setElementId:set.id,memberElementId:leaf.id});
 const captured=await versions.capture({kind:'ELEMENT',entityId:leaf.id,expectedVersionNumber:null,reason:'P05.6 legacy retention'});
 const migration=new CatalogMigrationService(db),leafRaw=await migration.raw('ELEMENT',leaf.id);await migration.migrate({kind:'ELEMENT',entityId:leaf.id,expectedVersionNumber:captured!.currentVersionNumber,expectedNativeHash:hash(canonical(leafRaw)),reason:'기존 비활성 단일 이관'});
 const parent=await versions.capture({kind:'ELEMENT',entityId:set.id,expectedVersionNumber:null,reason:'기존 관계 보존'}),raw=await migration.raw('ELEMENT',set.id);
 const result=await migration.migrate({kind:'ELEMENT',entityId:set.id,expectedVersionNumber:parent!.currentVersionNumber,expectedNativeHash:hash(canonical(raw)),reviewedLegacySet:true,reason:'P05.6 기존 비활성 연결 보존'});
 assert.equal(result.record.status,'MIGRATED');assert.equal((await elementListContext(db)).usages.filter(u=>u.elementId===leaf.id).length,1);
 const sentinel=Error('ROLLBACK_LIMIT_TEST');try{await db.$transaction(async(tx:any)=>{const policy=await tx.catalogPolicy.findUniqueOrThrow({where:{key:'runtime'}});await tx.catalogPolicy.update({where:{key:'runtime'},data:{value:{...policy.value,maxReadNodes:1}}});await assert.rejects(()=>elementListContext(tx),/한도/);throw sentinel;});}catch(e){assert.equal(e,sentinel);}
 console.log('PASS retained inactive legacy relationship migrates; new-selection guard does not block historical retention; bounded index fails explicitly; test policy rolled back');
}finally{await db.$disconnect();}
