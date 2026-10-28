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
const id = randomUUID();
const child = randomUUID();
const route = randomUUID();
const visit = randomUUID();
const rollback = new Error('ROLLBACK_P012');
try {
  await db.$transaction(async (tx: any) => {
    const service = new CatalogService(tx);
    await tx.catalogPlace.create({data:{id, code:id, name:'P012 parent', placeType:'AREA'}});
    await tx.catalogPlace.create({data:{id:child, code:child, name:'P012 child', placeType:'AREA', parentPlaceId:id}});
    await tx.catalogRoute.create({data:{id:route, code:route, name:'P012 route', fromPlaceId:id, toPlaceId:child}});
    await tx.catalogVisitLink.create({data:{id:visit, visitId:visit, projectId:id, latitude:0, longitude:0, startedAt:new Date(), endedAt:new Date(), durationMs:0, status:'MANUAL', placeId:id, candidates:[], analyzedAt:new Date()}});
    const before = await tx.catalogPlace.findMany({where:{id:{in:[id,child]}},orderBy:{id:'asc'}});
    const logs = await tx.catalogChangeLog.count();
    const result = await service.deletePlaces({ids:[id,child,id,'missing']});
    assert.equal(result.length,3); assert.ok(result.every(row=>!row.ok && row.message.includes('사용 안 함')));
    assert.deepEqual(await tx.catalogPlace.findMany({where:{id:{in:[id,child]}},orderBy:{id:'asc'}}),before);
    assert.equal(await tx.catalogChangeLog.count(),logs);
    await service.listPlaces(); await service.listVisitLinks({projectId:id});
    assert.deepEqual(await tx.catalogPlace.findMany({where:{id:{in:[id,child]}},orderBy:{id:'asc'}}),before);
    assert.equal(await tx.catalogChangeLog.count(),logs);
    const stopped = await service.batchUpdatePlaces({ids:[id],status:'INACTIVE'});
    assert.ok(stopped.every(row=>row.ok));
    assert.equal((await tx.catalogPlace.findUniqueOrThrow({where:{id}})).status,'INACTIVE');
    assert.equal((await tx.catalogPlace.findUniqueOrThrow({where:{id:child}})).parentPlaceId,id);
    assert.equal((await tx.catalogVisitLink.findUniqueOrThrow({where:{id:visit}})).placeId,id);
    assert.equal((await tx.catalogRoute.findUniqueOrThrow({where:{id:route}})).fromPlaceId,id);
    await service.batchUpdatePlaces({ids:[id],status:'ACTIVE'});
    assert.equal((await tx.catalogPlace.findUniqueOrThrow({where:{id}})).status,'ACTIVE');
    throw rollback;
  });
} catch(error) {if(error!==rollback) throw error;}
finally {await db.$disconnect();}
const verify = new PrismaClient({datasources:{db:{url:`mysql://validation:${secret}@127.0.0.1:13316/leaders_validation`}}});
try {
  assert.equal(await verify.catalogPlace.count({where:{id:{in:[id,child]}}}),0);
  assert.equal(await verify.catalogRoute.count({where:{id:route}}),0);
  assert.equal(await verify.catalogVisitLink.count({where:{id:visit}}),0);
} finally {await verify.$disconnect();}
console.log('PASS: legacy delete blocked without writes/logs; reads unchanged; deactivate/reactivate preserves route, child and manual visit; fixtures rolled back');
