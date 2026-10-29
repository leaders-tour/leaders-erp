// Fixed local target; all synthetic data and append-only history are rolled back.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { CatalogService } from '../../apps/api/src/modules/catalog/catalog.service';
import { CatalogVersionService } from '../../apps/api/src/modules/catalog/catalog-version.service';
import { CatalogPlacementService } from '../../apps/api/src/modules/catalog/catalog-placement.service';
import { catalogPlacementExecutionKey } from '../../packages/domain/src/lib/catalog-placement';
import { catalogResolver } from '../../apps/api/src/modules/catalog/catalog.resolver';
const root = path.resolve(import.meta.dirname, '../..');
const safeEnv = Object.fromEntries(['PATH', 'HOME', 'TMPDIR'].filter(k => process.env[k]).map(k => [k, process.env[k]!]));
assert.equal(spawnSync(process.execPath, [path.join(root, 'infra/validation-db/run.cjs'), 'inspect'], { env: safeEnv, stdio: 'pipe' }).status, 0, 'Local DB preflight failed');
const { PrismaClient } = createRequire(path.join(root, 'infra/prisma/package.json'))('@prisma/client');
const secret = fs.readFileSync(path.join(root, 'tmp/artifacts/validation-db/app-password'), 'utf8').trim();
assert.match(secret, /^[a-f0-9]{64}$/);
const db = new PrismaClient({ datasources: { db: { url: `mysql://validation:${secret}@127.0.0.1:13316/leaders_validation` } } });
const tag = `P022-${randomUUID()}`;
const before = await Promise.all([db.catalogContentVersion.count(), db.catalogPlacementIdentity.count(), db.catalogVersionPlacement.count(), db.catalogPlacementField.count(), db.catalogSourceLifecycleEvent.count()]);
try {
  await assert.rejects(db.$transaction(async(tx:any) => {
    const native = new CatalogService(tx); const versions = new CatalogVersionService(tx); const placements = new CatalogPlacementService(tx);
    const capture = async(kind:any, entityId:string) => versions.capture({ kind, entityId, expectedVersionNumber: null, reason: tag });
    const leaf = await native.createElement({ name: tag, kind: 'MEETING', durationText: '60분', costRuleText: null, customerText: 'v1' });
    const parent = await native.createElement({ name: tag, kind: 'MIXED', composition: 'SET' });
    const copy = await native.createElement({ name: tag, kind: 'MIXED', composition: 'SET' });
    await capture('ELEMENT', leaf.id); await capture('ELEMENT', parent.id); await capture('ELEMENT', copy.id);
    const field = (fieldKey:string, adoptedVersionNumber:number|null, sourceFieldPath:string|null, extra={}) => ({fieldKey, adoptedVersionNumber, sourceFieldPath, hasOverride:false, ...extra});
    const item = (clientKey:string, extra={}) => ({ clientKey, placementId:null, role:'SET_MEMBER', childKind:'ELEMENT', childEntityId:leaf.id, childVersionNumber:1, dayOffset:0, fromKey:null, toKey:null,
      fields:[field('DURATION',1,'durationText'),field('COST',1,'costRuleText'),field('CUSTOMER_TEXT',1,'customerText',{hasOverride:true,overrideValue:''}),field('START_TIME',null,null,{hasOverride:true,overrideValue:0}),field('PARTICIPANTS',null,null,{hasOverride:true,overrideValue:null}),field('RESOURCES',null,null),field('NAME',1,'name',{hasOverride:true,overrideValue:tag})], ...extra });
    let input:any = { kind:'ELEMENT', entityId:parent.id, expectedVersionNumber:1, reason:tag, placements:[item('a'),item('b')] };
    assert.equal((await placements.save(input))?.currentVersionNumber,2);
    assert.equal((await versions.getSource('ELEMENT',parent.id))?.legacyContentMatchesCurrent,false);
    assert.equal((await versions.getSource('ELEMENT',parent.id))?.legacyBaseMatchesCurrent,true);
    const old = await placements.list('ELEMENT',parent.id,2);
    assert.equal(old.length,2); assert.notEqual(old[0].placementId,old[1].placementId);
    assert.equal(old[0].childVersionNumber,1);
    const values = new Map(old[0].fields.map((f:any)=>[f.fieldKey,f]));
    assert.equal((values.get('NAME') as any).hasOverride,true);
    assert.equal((values.get('NAME') as any).overrideValue,(values.get('NAME') as any).adoptedValue);
    assert.equal((values.get('START_TIME') as any).overrideValue,0);
    assert.equal((values.get('CUSTOMER_TEXT') as any).overrideValue,'');
    assert.equal((values.get('PARTICIPANTS') as any).hasOverride,true);
    assert.equal((values.get('PARTICIPANTS') as any).overrideValue,null);
    assert.equal((values.get('RESOURCES') as any).adoptionState,'UNRESOLVED');
    assert.equal((values.get('COST') as any).adoptionState,'ADOPTED');
    const nullKinds = await tx.$queryRaw`SELECT fieldKey, adoptedValue IS NULL AS adoptedSqlNull, overrideValue IS NULL AS overrideSqlNull, JSON_TYPE(adoptedValue) AS adoptedJsonType, JSON_TYPE(overrideValue) AS overrideJsonType FROM CatalogPlacementField WHERE ownerEntityId=${parent.id} AND parentVersionNumber=2 AND placementId=${old[0].placementId}`;
    assert.equal(nullKinds.find((r:any)=>r.fieldKey==='COST').adoptedJsonType,'NULL');
    assert.equal(Number(nullKinds.find((r:any)=>r.fieldKey==='RESOURCES').adoptedSqlNull),1);
    assert.equal(nullKinds.find((r:any)=>r.fieldKey==='PARTICIPANTS').overrideJsonType,'NULL');
    assert.equal(Number(nullKinds.find((r:any)=>r.fieldKey==='RESOURCES').overrideSqlNull),1);
    input={...input, expectedVersionNumber:2, placements:[item('b',{placementId:old[1].placementId}),item('a',{placementId:old[0].placementId})]};
    assert.equal((await placements.save(input))?.currentVersionNumber,3);
    const reordered=await placements.list('ELEMENT',parent.id,3);
    assert.deepEqual(reordered.map((r:any)=>r.placementId),[old[1].placementId,old[0].placementId]);
    assert.equal((await placements.save({...input,expectedVersionNumber:3}))?.currentVersionNumber,3,'identical snapshot is a no-op');
    await native.updateElement(leaf.id,{durationText:'45분',costRuleText:'20',customerText:'v2'});
    await versions.capture({kind:'ELEMENT',entityId:leaf.id,expectedVersionNumber:1,reason:tag});
    assert.deepEqual(await placements.list('ELEMENT',parent.id,2),old,'child latest edit does not rewrite old placements or fields');
    const durationOnly=item('b',{placementId:old[1].placementId,childVersionNumber:2});
    durationOnly.fields[0].adoptedVersionNumber=2;
    assert.equal((await placements.save({...input,expectedVersionNumber:3,placements:[durationOnly,item('a',{placementId:old[0].placementId})]}))?.currentVersionNumber,4);
    const mixed=await placements.list('ELEMENT',parent.id,4);
    assert.equal(mixed[0].fields.find((f:any)=>f.fieldKey==='DURATION').adoptedValue,'45분');
    assert.equal(mixed[0].fields.find((f:any)=>f.fieldKey==='COST').adoptedVersionNumber,1);
    assert.equal(mixed[0].fields.find((f:any)=>f.fieldKey==='COST').adoptedValue,null);
    assert.equal(mixed[0].fields.find((f:any)=>f.fieldKey==='START_TIME').overrideValue,0);
    await assert.rejects(versions.capture({kind:'ELEMENT',entityId:parent.id,expectedVersionNumber:4,reason:tag}),/고정 배치/);
    await assert.rejects(placements.save({...input,expectedVersionNumber:2}), (e:any)=>e.code==='CONFLICT');
    await assert.rejects(placements.save({...input,expectedVersionNumber:4,placements:[item('a',{placementId:old[0].placementId}),item('b',{placementId:old[0].placementId})]}),/두 번/);
    await assert.rejects(placements.save({...input,entityId:copy.id,expectedVersionNumber:1,placements:[item('a',{placementId:old[0].placementId})]}),/다른 원본/);
    await assert.rejects(placements.save({...input,expectedVersionNumber:4,placements:[item('a',{childVersionNumber:999})]}),/버전이 없습니다/);
    await assert.rejects(placements.save({...input,expectedVersionNumber:4,placements:[item('a',{childEntityId:parent.id,childVersionNumber:1})]}),/순환/);
    await assert.rejects(placements.save({...input,expectedVersionNumber:4,placements:[item('a',{fields:[field('DURATION',null,null,{hasOverride:true})]})]}),/개별값/);
    await assert.rejects(placements.save({...input,expectedVersionNumber:4,placements:[item('actual-date',{fields:[field('START_TIME',null,null,{hasOverride:true,overrideValue:'2026-10-29T09:00:00+09:00'})]})]}),/실제 날짜/);
    await assert.rejects(placements.save({...input,expectedVersionNumber:4,placements:[item('actual-members',{fields:[field('PARTICIPANTS',null,null,{hasOverride:true,overrideValue:['traveler-id']})]})]}),/실제 날짜/);
    // Repeated nested sets have different complete occurrence paths.
    const block=await native.createBlock({name:tag,dayCount:2}); await capture('BLOCK',block.id);
    const blockItem=(clientKey:string,extra={})=>({clientKey,placementId:null,role:'BLOCK_ELEMENT',childKind:'ELEMENT',childEntityId:parent.id,childVersionNumber:4,dayOffset:0,fromKey:null,toKey:null,fields:[],...extra});
    await placements.save({kind:'BLOCK',entityId:block.id,expectedVersionNumber:1,reason:tag,placements:[blockItem('s1'),blockItem('s2')] } as any);
    const repeats=await placements.list('BLOCK',block.id,2);
    assert.notEqual(catalogPlacementExecutionKey('root-use',[repeats[0].placementId,old[0].placementId]),catalogPlacementExecutionKey('root-use',[repeats[1].placementId,old[0].placementId]));
    const legacySet=await native.createElement({name:tag,kind:'MIXED',composition:'SET'});
    const linked=await native.addElementSetItem({setElementId:legacySet.id,memberElementId:leaf.id});
    await capture('ELEMENT',legacySet.id);
    await assert.rejects(placements.save({kind:'BLOCK',entityId:block.id,expectedVersionNumber:2,reason:tag,placements:[blockItem('unpinned',{childEntityId:legacySet.id,childVersionNumber:1})]} as any),/먼저 버전 배치/);
    const legacyId=linked!.setItems[0].id;
    await placements.save({kind:'ELEMENT',entityId:legacySet.id,expectedVersionNumber:1,reason:tag,placements:[item('legacy',{placementId:legacyId,childVersionNumber:2,fields:[]})]} as any);
    assert.equal((await placements.list('ELEMENT',legacySet.id,2))[0].placementId,legacyId);
    // A two-day block has one occurrence, not a new execution per display day.
    const journey=await native.createJourney({name:tag,dayCount:4,nightCount:3}); await capture('JOURNEY',journey.id);
    const a=await native.createPlace({name:tag,placeType:'MEETING'}); const b=await native.createPlace({name:tag,placeType:'EXPERIENCE'});
    const route=await native.createRoute({name:tag,fromPlaceId:a.id,toPlaceId:b.id}); await capture('ROUTE',route.id);
    const journeyItem=(clientKey:string,extra={})=>({clientKey,placementId:null,role:'JOURNEY_BLOCK',childKind:'BLOCK',childEntityId:block.id,childVersionNumber:2,dayOffset:0,fromKey:null,toKey:null,fields:[],...extra});
    const jInput:any={kind:'JOURNEY',entityId:journey.id,expectedVersionNumber:1,reason:tag,placements:[journeyItem('first'),journeyItem('second',{dayOffset:2}),{...journeyItem('move'),role:'CONNECTION_ROUTE',childKind:'ROUTE',childEntityId:route.id,childVersionNumber:1,fromKey:'first',toKey:'second'}]};
    await placements.save(jInput);
    const jRows=await placements.list('JOURNEY',journey.id,2);
    assert.equal(jRows.length,3); assert.equal(jRows[2].fromPlacementId,jRows[0].placementId); assert.equal(jRows[2].toPlacementId,jRows[1].placementId);
    const overnightKey=catalogPlacementExecutionKey('root-use',[jRows[0].placementId,repeats[0].placementId]);
    assert.equal(overnightKey,catalogPlacementExecutionKey('root-use',[jRows[0].placementId,repeats[0].placementId]));
    assert.notEqual(overnightKey,catalogPlacementExecutionKey('other-use',[jRows[0].placementId,repeats[0].placementId]));
    await assert.rejects(placements.save({...jInput,expectedVersionNumber:2,placements:[journeyItem('outside',{dayOffset:3})]}),/일수 범위/);
    await assert.rejects(placements.save({...jInput,expectedVersionNumber:2,placements:[journeyItem('first'),{...jInput.placements[2],toKey:'missing'}]}),/서로 다른/);
    // New independent copies receive distinct logical placement IDs.
    await placements.save({kind:'ELEMENT',entityId:copy.id,expectedVersionNumber:1,reason:tag,placements:[item('copy')] } as any);
    assert.notEqual((await placements.list('ELEMENT',copy.id,2))[0].placementId,old[0].placementId);
    const pk={ownerKind_ownerEntityId_parentVersionNumber_placementId:{ownerKind:'ELEMENT',ownerEntityId:parent.id,parentVersionNumber:2,placementId:old[0].placementId}};
    await assert.rejects(tx.catalogVersionPlacement.update({where:pk,data:{dayOffset:1}}),/immutable/);
    await assert.rejects(tx.catalogPlacementIdentity.update({where:{id:old[0].placementId},data:{ownerEntityId:copy.id}}),/immutable/);
    await assert.rejects(tx.catalogPlacementField.updateMany({where:{ownerEntityId:parent.id,parentVersionNumber:2},data:{hasOverride:false}}),/immutable/);
    const {fields,childVersion,...row}=old[0];
    await assert.rejects(tx.catalogVersionPlacement.create({data:row}),/published version/);
    await assert.rejects(tx.catalogPlacementField.create({data:{ownerKind:'ELEMENT',ownerEntityId:parent.id,parentVersionNumber:2,placementId:old[0].placementId,childKind:'ELEMENT',childEntityId:leaf.id,fieldKey:'NAME',adoptionState:'UNRESOLVED',hasOverride:false}}),/published version/);
    // Unpublished assembly still enforces real child/field scope and value constraints.
    const v1=await versions.getVersion('ELEMENT',parent.id,1);
    await tx.catalogContentVersion.create({data:{sourceKind:'ELEMENT',sourceEntityId:parent.id,number:999,schemaVersion:2,content:{},contentHash:'0'.repeat(64),origin:'EXPLICIT_CHECKPOINT',reason:tag,sourceUpdatedAt:v1!.sourceUpdatedAt}});
    await assert.rejects(tx.catalogVersionPlacement.create({data:{...row,parentVersionNumber:999,childKind:'ROUTE',childEntityId:route.id}}));
    await tx.catalogVersionPlacement.create({data:{...row,parentVersionNumber:999}});
    const fieldRow={ownerKind:'ELEMENT',ownerEntityId:parent.id,parentVersionNumber:999,placementId:old[0].placementId,childKind:'ELEMENT',childEntityId:leaf.id,fieldKey:'NAME',adoptionState:'UNRESOLVED',hasOverride:false};
    await assert.rejects(tx.catalogPlacementField.create({data:{...fieldRow,childEntityId:copy.id}}));
    await assert.rejects(tx.catalogPlacementField.create({data:{...fieldRow,adoptionState:'ADOPTED',adoptedVersionNumber:999,sourceFieldPath:'name',adoptedValue:'forged'}}));
    await assert.rejects(tx.catalogPlacementField.create({data:{...fieldRow,hasOverride:true}}));
    await assert.rejects(tx.catalogPlacementField.create({data:{...fieldRow,adoptionState:'ADOPTED',adoptedVersionNumber:null,sourceFieldPath:'name',adoptedValue:'forged'}}));
    const direct=await catalogResolver.Query.catalogVersionPlacements(null,{kind:'ELEMENT',entityId:parent.id,number:2},{prisma:tx} as any);
    assert.deepEqual(direct,old);
    // Clearing an equal override changes provenance even though its value is unchanged.
    const clearedName={...durationOnly,fields:durationOnly.fields.map((f:any)=>{
      if(f.fieldKey!=='NAME')return f;
      const {overrideValue,...rest}=f;return {...rest,hasOverride:false};
    })};
    const afterClear=await placements.save({...input,expectedVersionNumber:4,placements:[clearedName,item('a',{placementId:old[0].placementId})]});
    assert.equal(afterClear?.currentVersionNumber,5);
    const cleared=(await placements.list('ELEMENT',parent.id,5))[0].fields.find((f:any)=>f.fieldKey==='NAME');
    assert.equal(cleared.hasOverride,false);assert.equal(cleared.adoptedVersionNumber,1);
    // Fail after all new rows have been assembled; enclosing transaction must roll back everything.
    const original=tx.catalogSourceLifecycleEvent.create;
    tx.catalogSourceLifecycleEvent.create=async()=>{throw Error('INJECTED_PLACEMENT_HISTORY_FAILURE')};
    try { await placements.save({...input,expectedVersionNumber:5,placements:[item('failure')]}); }
    finally { tx.catalogSourceLifecycleEvent.create=original; }
  },{isolationLevel:'ReadCommitted',timeout:60000}),/INJECTED_PLACEMENT_HISTORY_FAILURE/);
  assert.deepEqual(await Promise.all([db.catalogContentVersion.count(),db.catalogPlacementIdentity.count(),db.catalogVersionPlacement.count(),db.catalogPlacementField.count(),db.catalogSourceLifecycleEvent.count()]),before);
  assert.equal(await db.catalogElement.count({where:{name:tag}}),0);
  console.log('PASS: repeated/new/copied IDs; reorder retention; child version/field provenance pinned; mixed adoption; null/unresolved/empty/zero distinct; full nested execution scope; multi-day occurrence and route ownership; bounds/cycles/cross-owner guards; published-row sealing; resolver; failure rollback; fixture clean.');
}finally{await db.$disconnect();}
