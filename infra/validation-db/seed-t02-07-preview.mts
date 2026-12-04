// Synthetic UI fixture. Fixed disposable database; never runs against application environments.
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {db} from './p02-test-client.mjs';
import {canonical,hash,CatalogVersionService} from '../../apps/api/src/modules/catalog/catalog-version.service';
if(process.env.P04_SCREEN_PREVIEW!=='enabled'||process.env.P02_TEST_DATABASE!=='leaders_validation_p04_preview')throw Error('Dedicated local preview required');
const file=new URL('../../tmp/artifacts/validation-db/t02-07-fixture.json',import.meta.url);
try{
 const existing=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):null;
 if(existing&&await db.catalogRootUse.findUnique({where:{id:existing.useId}})){console.log(JSON.stringify(existing));}
 else {
  const result=await db.$transaction(async tx=>{
   const actor=await tx.employee.findFirstOrThrow({where:{name:'P04 synthetic admin',role:'ADMIN'}});
   const element=await tx.catalogElement.create({data:{code:'T02-07-'+randomUUID(),name:'[로컬 화면 검증] 체험',kind:'MIXED',durationText:'60분'}});
   const block=await tx.catalogBlock.create({data:{code:'T02-07-'+randomUUID(),name:'[로컬 화면 검증] 하루 일정',dayCount:2}});
   const versions=new CatalogVersionService(tx);
   await versions.capture({kind:'ELEMENT',entityId:element.id,expectedVersionNumber:null,reason:'로컬 T02-07 화면 검증용 자료'});
   await versions.capture({kind:'BLOCK',entityId:block.id,expectedVersionNumber:null,reason:'로컬 T02-07 화면 검증용 자료'});
   const e=await tx.catalogContentVersion.findFirstOrThrow({where:{sourceKind:'ELEMENT',sourceEntityId:element.id},orderBy:{number:'desc'}});
   const b=await tx.catalogContentVersion.findFirstOrThrow({where:{sourceKind:'BLOCK',sourceEntityId:block.id},orderBy:{number:'desc'}});
   const use=await tx.catalogRootUse.create({data:{ownerEmployeeId:actor.id,sourceKind:'BLOCK',sourceEntityId:block.id}});
   const paths=Array.from({length:8},(_,i)=>'local-'+(i+1));
   const events=paths.map((placementKey,i)=>({placementKey,executionId:randomUUID(),start:{mode:'FIXED',day:1,minute:i===7?1410:540+i*75},end:{mode:'UNSET'},durationMinutes:i===7?120:60}));
   const snapshot=canonical({input:{mode:'LIVE',draftState:'READY',basisDate:'2026-11-01',timeZone:'Asia/Ulaanbaatar'},
    executions:paths.map(placement=>({placementPath:[placement],executionId:hash(placement)})),
    tree:{nodes:[{kind:'BLOCK',entityId:block.id,versionNumber:b.number,placementPath:[],content:{name:block.name,blockTime:{schemaVersion:1,dayCount:2,timezone:'Asia/Ulaanbaatar',baseDate:null,events}}},
     ...paths.map(placement=>({kind:'ELEMENT',entityId:element.id,versionNumber:e.number,placementPath:[placement],content:{name:element.name,elementDefinition:{type:'EXPERIENCE'}},references:[{referenceKind:'PLACE',fieldPath:'elementDefinition.fields.startLocation',referenceEntityId:'local-t02-07-place',referenceVersionNumber:1,content:{name:'로컬 검증 장소'}}]}))],issues:[]}});
   await tx.catalogUseRevision.create({data:{useId:use.id,number:1,sourceKind:'BLOCK',sourceEntityId:block.id,baseVersionNumber:b.number,snapshot,contentHash:hash(snapshot)}});
   await tx.catalogRootUse.update({where:{id:use.id},data:{currentRevisionNumber:1}});
   return {elementId:element.id,version:e.number,blockId:block.id,useId:use.id,synthetic:true};
  },{timeout:30000});
  fs.writeFileSync(file,JSON.stringify(result,null,2));console.log(JSON.stringify(result));
 }
} finally {await db.$disconnect();}
