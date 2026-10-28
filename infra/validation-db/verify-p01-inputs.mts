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
const tag = 'P014-' + randomUUID();
const rollback = new Error('ROLLBACK_P014');
try {
  await db.$transaction(async (tx: any) => {
    const service = new CatalogService(tx);
    const invalid = async (operation:()=>Promise<unknown>) => {
      const logs=await tx.catalogChangeLog.count();
      await assert.rejects(operation, (e:any)=>e.code==='VALIDATION_FAILED');
      assert.equal(await tx.catalogChangeLog.count(),logs);
    };
    await invalid(()=>service.createPlace({name:tag,placeType:'AREA',latitude:999}));
    await invalid(()=>service.createPlace({name:tag,placeType:'AREA',latitude:20}));
    const regions=[await service.createRegion({name:tag}),await service.createRegion({name:tag})].sort((a,b)=>b.id.localeCompare(a.id));
    const place=await service.createPlace({name:tag,placeType:'EXPERIENCE',latitude:0,longitude:0,visitJudgmentType:'PASS',regionIds:regions.map(r=>r.id)});
    await invalid(()=>service.updatePlace(place.id,{latitude:null}));
    await invalid(()=>service.updatePlace(place.id,{latitude:91}));
    await invalid(()=>service.updatePlace(place.id,{accommodationId:'not-allowed'}));
    await service.updatePlace(place.id,{latitude:30});
    assert.equal((await tx.catalogPlace.findUniqueOrThrow({where:{id:place.id}})).regionId,regions[0].id);
    assert.equal(await tx.catalogPlaceRegion.count({where:{placeId:place.id}}),2);
    assert.equal((await tx.catalogPlace.findUniqueOrThrow({where:{id:place.id}})).longitude,0);
    await service.updatePlace(place.id,{visitMinStayMinutes:3});
    assert.equal((await tx.catalogPlace.findUniqueOrThrow({where:{id:place.id}})).visitMinStayMinutes,null);
    await service.updatePlace(place.id,{latitude:null,longitude:null});
    const other=await service.createPlace({name:tag,placeType:'OTHER',otherTypeLabel:'Label'});
    await service.updatePlace(other.id,{placeType:'OTHER'});
    await invalid(()=>service.updatePlace(other.id,{otherTypeLabel:null}));
    assert.equal((await tx.catalogPlace.findUniqueOrThrow({where:{id:other.id}})).otherTypeLabel,'Label');
    const child=await service.createPlace({name:tag,placeType:'AREA',parentPlaceId:place.id});
    await invalid(()=>service.updatePlace(place.id,{parentPlaceId:place.id}));
    await invalid(()=>service.updatePlace(place.id,{parentPlaceId:child.id}));
    assert.equal((await tx.catalogPlace.findUniqueOrThrow({where:{id:place.id}})).parentPlaceId,null);
    const element=await service.createElement({name:tag,kind:'MEAL'});
    const block=await service.createBlock({name:tag,dayCount:2});
    await invalid(()=>service.addBlockPlacement({blockId:block.id,elementId:element.id,dayIndex:999}));
    await invalid(()=>service.addBlockPlacement({blockId:block.id,elementId:element.id,dayIndex:3}));
    await service.addBlockPlacement({blockId:block.id,elementId:element.id,dayIndex:2});
    await invalid(()=>service.updateBlock(block.id,{dayCount:1}));
    const maxBlock=await service.createBlock({name:tag,dayCount:30});
    await invalid(()=>service.addBlockDay(maxBlock.id));
    assert.equal((await tx.catalogBlock.findUniqueOrThrow({where:{id:maxBlock.id}})).dayCount,30);
    const journey=await service.createJourney({name:tag,dayCount:3});
    await invalid(()=>service.addJourneyPlacement({journeyId:journey.id,blockId:block.id,dayOffset:999}));
    await invalid(()=>service.addJourneyPlacement({journeyId:journey.id,blockId:block.id,dayOffset:2}));
    await service.addJourneyPlacement({journeyId:journey.id,blockId:block.id,dayOffset:1});
    await invalid(()=>service.updateJourney(journey.id,{dayCount:2}));
    await invalid(()=>service.addBlockDay(block.id));
    await invalid(()=>service.updateBlock(block.id,{dayCount:3}));
    assert.equal((await tx.catalogBlock.findUniqueOrThrow({where:{id:block.id}})).dayCount,2);
    await service.updateJourney(journey.id,{dayCount:4});
    await service.addBlockDay(block.id);
    assert.equal((await tx.catalogBlock.findUniqueOrThrow({where:{id:block.id}})).dayCount,3);
    throw rollback;
  }, {timeout:15000,isolationLevel:'ReadCommitted'});
} catch(error) {if(error!==rollback) throw error;}
finally {await db.$disconnect();}
const verify=new PrismaClient({datasources:{db:{url:`mysql://validation:${secret}@127.0.0.1:13316/leaders_validation`}}});
try {assert.equal(await verify.catalogPlace.count({where:{name:tag}}),0);assert.equal(await verify.catalogBlock.count({where:{name:tag}}),0);assert.equal(await verify.catalogJourney.count({where:{name:tag}}),0);}
finally {await verify.$disconnect();}
console.log('PASS: merged partial state, coordinate pair/range, accommodation type, OTHER/PASS normalization, parent cycles, block/journey placement and resize boundaries, failed writes leave no success log; fixtures rolled back');
