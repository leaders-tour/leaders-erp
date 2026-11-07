import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {db} from './p02-test-client.mjs';
import {CatalogCommandService} from '../../apps/api/src/modules/catalog/catalog-command.service';
import {CatalogPlacementService} from '../../apps/api/src/modules/catalog/catalog-placement.service';
import {catalogFormulaUseInputs,catalogFormulaUses} from '../../apps/api/src/modules/catalog/catalog-formula-inputs';
import {elementValueAnalysis} from '../../apps/api/src/modules/catalog/catalog-element-values';
import {fuelFormulaExample,evaluateFormula,versionFormulaRule,newFormulaRule} from '../../packages/validation/src/catalog-formula';
if(process.env.P04_SCREEN_PREVIEW!=='enabled'||process.env.P02_TEST_DATABASE!=='leaders_validation_p04_preview')throw Error('Fixed local preview only');
try{
 const baseline={sources:await db.catalogContentSource.findMany({orderBy:{entityId:'asc'}}),versions:await db.catalogContentVersion.findMany({orderBy:{id:'asc'}}),gps:await db.catalogTelemetryOccurrence.findMany({orderBy:{id:'asc'}}),hotels:await db.accommodation.findMany({include:{options:true},orderBy:{id:'asc'}})};
 const actor=await db.employee.findFirstOrThrow({where:{name:'P04 synthetic admin',role:'ADMIN'}}),commands=new CatalogCommandService(db,{employeeId:actor.id});
 const call=(operation:string,payload:Record<string,unknown>)=>commands.execute({operation,payload,requestId:randomUUID()});
 const head=(id:string)=>db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'ELEMENT',entityId:id}},include:{currentVersion:true}});
 const rule=fuelFormulaExample(),fields={startLocation:{mode:'DEFERRED'},endLocation:{mode:'SAME_START'},countryRule:'DEFERRED',timezoneRule:'DEFERRED',provision:'DEFERRED',customerCharge:'DEFERRED',costMode:'FORMULA',routeMode:'MATCH',duration:{mode:'DEFERRED'},distance:{mode:'DEFERRED'},fuelEfficiency:{mode:'DEFERRED'},fuelUnitPrice:{mode:'DEFERRED'},vehicleCount:{mode:'DEFERRED'},fuelCost:{mode:'FORMULA',unit:'MNT',formula:rule}};
 const definition={schemaVersion:1,type:'MOVEMENT',action:'VEHICLE',participation:'INHERIT',note:'P05.4 합성 검증',fields};
 async function save(id:string|null,def:unknown,name='[로컬 P05.4] 유류비 규칙'){
  const source=id?await head(id):null;return call('ELEMENT_SAVE',{kind:'ELEMENT',entityId:id,expectedVersionNumber:source?.currentVersionNumber??null,reason:'P05.4 로컬 수식 검증',values:{name,customerText:'기존 고객 문구 유지',defaultPlaceId:null,definition:def}});
 }
 const created=await save(null,definition);assert.equal(created.status,'SUCCEEDED',created.errorMessage??'');const id=(created.result as {entityId:string}).entityId;let source=await head(id);
 const originalVersion=source.currentVersionNumber!;
 const analysis=await elementValueAnalysis(db,{entityId:id,expectedVersionNumber:source.currentVersionNumber,definition});assert.equal(analysis.ready,true);assert.equal(analysis.rows.find(r=>r.key==='fuelCost')?.state,'REFERENCE_CONFIGURED');
 const beforeTest=JSON.stringify(await head(id));const samples={D:{amount:100,unit:'KM',origin:'합성'},E:{amount:10,unit:'KM_PER_L',origin:'합성'},P:{amount:3000,unit:'MNT_PER_L',origin:'합성'},N:{amount:1,unit:'VEHICLE',origin:'합성'}};assert.equal(evaluateFormula(rule,{samples}).amount,30000);assert.equal(JSON.stringify(await head(id)),beforeTest);
 const changed=structuredClone(definition);changed.fields.fuelCost.formula.definition!.policy.rounding='FLOOR';assert.equal((await save(id,changed)).status,'FAILED');changed.fields.fuelCost.formula=versionFormulaRule(rule,changed.fields.fuelCost.formula);const saved=await save(id,changed);assert.equal(saved.status,'SUCCEEDED',saved.errorMessage??'');assert.equal((await save(id,changed)).status,'UNCHANGED');
 const fixed=(unit:string,amount:number)=>({mode:'FIXED',unit,amount});
 const useDefinition={...definition,fields:{...fields,distance:fixed('KM',100),fuelEfficiency:fixed('KM_PER_L',10),fuelUnitPrice:fixed('MNT_PER_L',3000),vehicleCount:fixed('VEHICLE',1)}};
 const child=await save(null,useDefinition,'[로컬 P05.4] 사용본 기준');assert.equal(child.status,'SUCCEEDED',child.errorMessage??'');const childId=(child.result as {entityId:string}).entityId,childBeforeActivation=await head(childId);
 const activated=await call('LIFECYCLE',{kind:'ELEMENT',entityId:childId,expectedRevision:childBeforeActivation.revision,
  usageStatus:'ACTIVE',draftCompleteness:'READY',reason:'합성 요소를 새 배치에서 선택'});
 assert.equal(activated.status,'SUCCEEDED',activated.errorMessage??'');
 const childSource=await head(childId);
 const blockResult=await call('CREATE_SOURCE',{kind:'BLOCK',reason:'P05.4 합성 사용본',values:{name:'[로컬 P05.4] 수식 시험 블록',dayCount:1}});assert.equal(blockResult.status,'SUCCEEDED',blockResult.errorMessage??'');const block=blockResult.result as {entityId:string;currentVersionNumber:number};
 const placed=await new CatalogPlacementService(db).save({kind:'BLOCK',entityId:block.entityId,expectedVersionNumber:block.currentVersionNumber,reason:'P05.4 고정 사용본',placements:[{clientKey:'move',placementId:null,role:'BLOCK_ELEMENT',childKind:'ELEMENT',childEntityId:childId,childVersionNumber:childSource.currentVersionNumber!,dayOffset:0,fromKey:null,toKey:null,fields:[]}]});
 const parent=await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'BLOCK',entityId:block.entityId}}}),placement=await db.catalogVersionPlacement.findFirstOrThrow({where:{ownerKind:'BLOCK',ownerEntityId:block.entityId,parentVersionNumber:parent.currentVersionNumber!}});
 assert.ok(placed);
 const input={kind:'BLOCK',entityId:block.entityId,number:parent.currentVersionNumber,placementPath:[placement.placementId],formula:rule.definition};
 const first=await catalogFormulaUseInputs(db,input);assert.equal(first.samples.D.amount,100);assert.equal(evaluateFormula(rule,{samples:first.samples}).amount,30000);
 await save(childId,{...useDefinition,fields:{...useDefinition.fields,distance:fixed('KM',999)}},'[로컬 P05.4] 사용본 기준');
 const choices=await catalogFormulaUses(db);assert.ok(choices.some(c=>c.entityId===block.entityId&&c.placementPath[0]===placement.placementId));
 const durationRule=newFormulaRule('MIN');durationRule.definition!.variables=[{id:'T',label:'적용 소요시간',unit:'MIN',integer:false,source:{mode:'REFERENCE',target:'ELEMENT_FIELD',fieldKey:'duration'}}];durationRule.definition!.tokens=[{variable:'T'}];
 await new CatalogPlacementService(db).save({kind:'BLOCK',entityId:block.entityId,expectedVersionNumber:parent.currentVersionNumber!,reason:'P05.4 단위 있는 개별 시간',placements:[{clientKey:'move',placementId:placement.placementId,role:'BLOCK_ELEMENT',childKind:'ELEMENT',childEntityId:childId,childVersionNumber:childSource.currentVersionNumber!,dayOffset:0,fromKey:null,toKey:null,fields:[{fieldKey:'DURATION',adoptedVersionNumber:null,sourceFieldPath:null,hasOverride:true,overrideValue:{amount:33,unit:'MIN'}}]}]});
 const overrideParent=await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'BLOCK',entityId:block.entityId}}});
 const overrideValues=await catalogFormulaUseInputs(db,{...input,number:overrideParent.currentVersionNumber,formula:durationRule.definition});assert.equal(overrideValues.samples.T.amount,33);assert.ok(overrideValues.samples.T.origin.includes('개별 적용값'));
 const readsBefore={sources:await db.catalogContentSource.findMany({orderBy:{entityId:'asc'}}),versions:await db.catalogContentVersion.count(),placements:await db.catalogVersionPlacement.findMany({orderBy:{placementId:'asc'}})};
 const retained=await catalogFormulaUseInputs(db,input);assert.equal(retained.samples.D.amount,100);assert.equal(evaluateFormula(rule,{samples:retained.samples}).amount,30000);
 await assert.rejects(()=>catalogFormulaUseInputs(db,{...input,placementPath:['not-existing']}));
 assert.deepEqual(await db.catalogContentSource.findMany({orderBy:{entityId:'asc'}}),readsBefore.sources);assert.equal(await db.catalogContentVersion.count(),readsBefore.versions);assert.deepEqual(await db.catalogVersionPlacement.findMany({orderBy:{placementId:'asc'}}),readsBefore.placements);
 const old=await db.catalogContentVersion.findUniqueOrThrow({where:{sourceKind_sourceEntityId_number:{sourceKind:'ELEMENT',sourceEntityId:id,number:originalVersion}}});assert.equal((old.content as any).elementDefinition.fields.fuelCost.formula.definition.policy.rounding,'HALF_UP');source=await head(id);assert.equal(source.draftCompleteness,'INCOMPLETE');assert.equal(source.temporaryApproval,'UNREVIEWED');assert.equal(source.usageStatus,'INACTIVE');assert.equal((source.currentVersion!.content as any).elementDefinition.fields.fuelCost.formula.definition.variables[2].source.mode,'REFERENCE');
 assert.deepEqual(await db.catalogContentSource.findMany({where:{entityId:{in:baseline.sources.map((r:any)=>r.entityId)}},orderBy:{entityId:'asc'}}),baseline.sources);assert.deepEqual(await db.catalogContentVersion.findMany({where:{id:{in:baseline.versions.map((r:any)=>r.id)}},orderBy:{id:'asc'}}),baseline.versions);assert.deepEqual(await db.catalogTelemetryOccurrence.findMany({orderBy:{id:'asc'}}),baseline.gps);assert.deepEqual(await db.accommodation.findMany({include:{options:true},orderBy:{id:'asc'}}),baseline.hotels);
 fs.writeFileSync(new URL('../../tmp/artifacts/validation-db/p05-4-fixtures.json',import.meta.url),JSON.stringify({id,childId,input}),{mode:0o600});console.log('PASS P05.4 30000 MNT; reference-ready rule; test no write; formula/policy version guards; no-op; pinned use import; stale current ignored; invalid scope denied; all sources/versions/placements/GPS/hotels preserved');
}finally{await db.$disconnect();}
