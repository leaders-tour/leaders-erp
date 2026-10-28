// Fixed local target, real service/repository, synthetic rows always rolled back.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { CatalogService } from '../../apps/api/src/modules/catalog/catalog.service';
const root = path.resolve(import.meta.dirname, '../..');
const safeEnv = Object.fromEntries(['PATH', 'HOME', 'TMPDIR'].filter(k => process.env[k]).map(k => [k, process.env[k]!]));
assert.equal(spawnSync(process.execPath, [path.join(root, 'infra/validation-db/run.cjs'), 'inspect'], { env: safeEnv, stdio: 'pipe' }).status, 0, 'Local DB preflight failed');
const { PrismaClient } = createRequire(path.join(root, 'infra/prisma/package.json'))('@prisma/client');
const secret = fs.readFileSync(path.join(root, 'tmp/artifacts/validation-db/app-password'), 'utf8').trim();
assert.match(secret, /^[a-f0-9]{64}$/);
const db = new PrismaClient({ datasources: { db: { url: `mysql://validation:${secret}@127.0.0.1:13316/leaders_validation` } } });
const tag = 'P013-' + randomUUID();
const service = new CatalogService(db);
const originalCodes = await db.catalogElement.findMany({select:{id:true,code:true}});
const targets: string[] = [];
const track = <T extends {id:string}>(row:T):T => {targets.push(row.id);return row;};
const failing = db.$extends({query:{catalogChangeLog:{async create(){throw new Error('INJECTED_LOG_FAILURE');}}}});
const failedService = new CatalogService(failing);
try {
  // Exercise every public code prefix under concurrent transactions.
  const regions = await Promise.all(Array.from({length:3},()=>service.createRegion({name:tag}).then(track)));
  const places = await Promise.all(Array.from({length:3},()=>service.createPlace({name:tag,placeType:'AREA'}).then(track)));
  const routes = await Promise.all(Array.from({length:3},()=>service.createRoute({name:tag,fromPlaceId:places[0].id,toPlaceId:places[1].id}).then(track)));
  const elements = await Promise.all(Array.from({length:8},()=>service.createElement({name:tag,kind:'MEAL'}).then(track)));
  const sets = await Promise.all(Array.from({length:3},()=>service.createElement({name:tag,kind:'MEAL',composition:'SET'}).then(track)));
  const blocks = await Promise.all(Array.from({length:3},()=>service.createBlock({name:tag}).then(track)));
  const journeys = await Promise.all(Array.from({length:3},()=>service.createJourney({name:tag,dayCount:5}).then(track)));
  for(const rows of [regions,places,routes,elements,sets,blocks,journeys]) assert.equal(new Set(rows.map(r=>r.code)).size,rows.length);
  for(const old of originalCodes) assert.equal((await db.catalogElement.findUniqueOrThrow({where:{id:old.id}})).code,old.code);
  // Deleting a synthetic row must never make issuance reuse its old code.
  const largestRegionCode = Math.max(...regions.map(r=>Number(r.code.split('-')[1])));
  await db.catalogRegion.delete({where:{id:regions[2].id}});
  const nextRegion=track(await service.createRegion({name:tag}));
  assert.ok(Number(nextRegion.code.split('-')[1])>largestRegionCode);
  const parent=sets[0];
  const before=await db.catalogElement.findUniqueOrThrow({where:{id:parent.id}});
  await assert.rejects(service.addElementSetItem({setElementId:parent.id,memberElementId:randomUUID()}));
  assert.deepEqual(await db.catalogElement.findUniqueOrThrow({where:{id:parent.id}}),before);
  await assert.rejects(failedService.addElementSetItem({setElementId:parent.id,memberElementId:elements[0].id}),/INJECTED/);
  assert.deepEqual(await db.catalogElement.findUniqueOrThrow({where:{id:parent.id}}),before);
  assert.equal(await db.catalogElementItem.count({where:{setElementId:parent.id}}),0);
  const counterBefore=await db.catalogWriteState.findUniqueOrThrow({where:{key:'EL'}});
  await assert.rejects(failedService.createElement({name:tag,kind:'MEAL'}),/INJECTED/);
  assert.deepEqual(await db.catalogWriteState.findUniqueOrThrow({where:{key:'EL'}}),counterBefore);
  await Promise.all(elements.map(e=>service.addElementSetItem({setElementId:parent.id,memberElementId:e.id})));
  const items=await db.catalogElementItem.findMany({where:{setElementId:parent.id},orderBy:{orderIndex:'asc'}});
  assert.deepEqual(items.map(i=>i.orderIndex),[0,1,2,3,4,5,6,7]);
  assert.equal((await db.catalogElement.findUniqueOrThrow({where:{id:parent.id}})).version,before.version+8);
  assert.equal(await db.catalogChangeLog.count({where:{targetId:parent.id,action:'ADD_SET_ITEM'}}),8);
  const cycle=await Promise.allSettled([service.addElementSetItem({setElementId:sets[1].id,memberElementId:sets[2].id}),service.addElementSetItem({setElementId:sets[2].id,memberElementId:sets[1].id})]);
  assert.equal(cycle.filter(r=>r.status==='fulfilled').length,1);
  await assert.rejects(failedService.removeElementSetItem(items[0].id),/INJECTED/);
  assert.ok(await db.catalogElementItem.findUnique({where:{id:items[0].id}}));
  const removed=await Promise.all([service.removeElementSetItem(items[0].id),service.removeElementSetItem(items[0].id)]);
  assert.equal(removed.filter(Boolean).length,1);
  assert.equal((await db.catalogElement.findUniqueOrThrow({where:{id:parent.id}})).version,before.version+9);
  // Blocks and journeys: log failures must roll back child, version and day count.
  const blockBefore=await db.catalogBlock.findUniqueOrThrow({where:{id:blocks[0].id}});
  await assert.rejects(failedService.addBlockPlacement({blockId:blocks[0].id,elementId:elements[0].id}),/INJECTED/);
  await assert.rejects(failedService.addBlockDay(blocks[0].id),/INJECTED/);
  assert.deepEqual(await db.catalogBlock.findUniqueOrThrow({where:{id:blocks[0].id}}),blockBefore);
  assert.equal(await db.catalogBlockPlacement.count({where:{blockId:blocks[0].id}}),0);
  await Promise.all(elements.map(e=>service.addBlockPlacement({blockId:blocks[0].id,elementId:e.id})));
  const bp=await db.catalogBlockPlacement.findMany({where:{blockId:blocks[0].id},orderBy:{orderIndex:'asc'}});
  assert.deepEqual(bp.map(p=>p.orderIndex),[0,1,2,3,4,5,6,7]);
  await assert.rejects(failedService.removeBlockPlacement(bp[0].id),/INJECTED/);
  assert.ok(await db.catalogBlockPlacement.findUnique({where:{id:bp[0].id}}));
  assert.equal((await db.catalogBlock.findUniqueOrThrow({where:{id:blocks[0].id}})).version,blockBefore.version+8);
  const removedBlocks=await Promise.all([service.removeBlockPlacement(bp[0].id),service.removeBlockPlacement(bp[0].id)]);
  assert.equal(removedBlocks.filter(Boolean).length,1);
  assert.equal((await db.catalogBlock.findUniqueOrThrow({where:{id:blocks[0].id}})).version,blockBefore.version+9);
  await Promise.all([service.addBlockDay(blocks[0].id),service.addBlockDay(blocks[0].id)]);
  assert.equal((await db.catalogBlock.findUniqueOrThrow({where:{id:blocks[0].id}})).dayCount,blockBefore.dayCount+2);
  const jBefore=await db.catalogJourney.findUniqueOrThrow({where:{id:journeys[0].id}});
  await assert.rejects(failedService.addJourneyPlacement({journeyId:journeys[0].id,blockId:blocks[0].id}),/INJECTED/);
  assert.deepEqual(await db.catalogJourney.findUniqueOrThrow({where:{id:journeys[0].id}}),jBefore);
  assert.equal(await db.catalogJourneyPlacement.count({where:{journeyId:journeys[0].id}}),0);
  await Promise.all(blocks.map(b=>service.addJourneyPlacement({journeyId:journeys[0].id,blockId:b.id})));
  const jp=await db.catalogJourneyPlacement.findMany({where:{journeyId:journeys[0].id},orderBy:{orderIndex:'asc'}});
  assert.deepEqual(jp.map(p=>p.orderIndex),[0,1,2]);
  await assert.rejects(failedService.removeJourneyPlacement(jp[0].id),/INJECTED/);
  assert.ok(await db.catalogJourneyPlacement.findUnique({where:{id:jp[0].id}}));
  assert.equal((await db.catalogJourney.findUniqueOrThrow({where:{id:journeys[0].id}})).version,jBefore.version+3);
  const removedJourneys=await Promise.all([service.removeJourneyPlacement(jp[0].id),service.removeJourneyPlacement(jp[0].id)]);
  assert.equal(removedJourneys.filter(Boolean).length,1);
  assert.equal((await db.catalogJourney.findUniqueOrThrow({where:{id:journeys[0].id}})).version,jBefore.version+4);
  for(const [model,row,update] of [
    [db.catalogElement,elements[0],()=>failedService.updateElement(elements[0].id,{name:'must rollback'})],
    [db.catalogBlock,blocks[1],()=>failedService.updateBlock(blocks[1].id,{name:'must rollback'})],
    [db.catalogJourney,journeys[1],()=>failedService.updateJourney(journeys[1].id,{name:'must rollback'})],
  ] as const){
    const snapshot=await model.findUniqueOrThrow({where:{id:row.id}});
    await assert.rejects(update(),/INJECTED/);
    assert.deepEqual(await model.findUniqueOrThrow({where:{id:row.id}}),snapshot);
  }
  console.log('PASS: concurrent issuance (7 prefixes), existing codes retained, FK/log failures roll back data/version/counter, 8-way ordering, reciprocal cycle race, duplicate removal, block/journey rollback');
} finally {
  // Delete only this run's synthetic graph, in dependency order. Issued counters never decrease.
  await db.$transaction(async(tx:any)=>{
    await tx.catalogJourney.deleteMany({where:{name:tag}});
    await tx.catalogBlock.deleteMany({where:{name:tag}});
    await tx.catalogElementItem.deleteMany({where:{OR:[{setElementId:{in:targets}},{memberElementId:{in:targets}}]}});
    await tx.catalogElement.deleteMany({where:{name:tag}});
    await tx.catalogRoute.deleteMany({where:{name:tag}});
    await tx.catalogPlace.deleteMany({where:{name:tag}});
    await tx.catalogRegion.deleteMany({where:{name:tag}});
    await tx.catalogChangeLog.deleteMany({where:{targetId:{in:targets}}});
  });
  assert.equal(await db.catalogChangeLog.count({where:{targetId:{in:targets}}}),0);
  await db.$disconnect();
}
