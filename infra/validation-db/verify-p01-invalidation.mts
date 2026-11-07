// Fixed local target, real service/repository, synthetic rows cleaned in finally.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { CatalogService } from '../../apps/api/src/modules/catalog/catalog.service';
const root = path.resolve(import.meta.dirname, '../..');
const safeEnv = Object.fromEntries(['PATH', 'HOME', 'TMPDIR'].filter(k => process.env[k]).map(k => [k, process.env[k]!]));
function standaloneLocalClient() {
  assert.equal(spawnSync(process.execPath, [path.join(root, 'infra/validation-db/run.cjs'), 'inspect'], { env: safeEnv, stdio: 'pipe' }).status, 0, 'Local DB preflight failed');
  const { PrismaClient } = createRequire(path.join(root, 'infra/prisma/package.json'))('@prisma/client');
  const secret = fs.readFileSync(path.join(root, 'tmp/artifacts/validation-db/app-password'), 'utf8').trim();
  assert.match(secret, /^[a-f0-9]{64}$/);
  return new PrismaClient({ datasources: { db: { url: `mysql://validation:${secret}@127.0.0.1:13316/leaders_validation` } } });
}
const db = process.env.P12_ACCEPTANCE_TARGET ? (await import('./p02-test-client.mjs')).db : standaloneLocalClient();
const tag='P016-'+randomUUID();
const createdLogs:string[]=[];
const audited=db.$extends({query:{catalogChangeLog:{async create({args,query}:any){const row=await query(args);createdLogs.push(row.id);return row;}}}});
const service=new CatalogService(audited);
const projects:string[]=[];
const ids:string[]=[];
const at=(minute:number)=>new Date(Date.UTC(2026,0,1,0,minute));
const raw=Array.from({length:16},(_,i)=>({latitude:0,longitude:0,recordedAt:at(i).toISOString()}));
async function fixture(){
  const project=randomUUID();projects.push(project);
  const places=[];const links=[];const routes=[];const observations=[];
  for(let i=0;i<3;i++){
    const id=randomUUID();ids.push(id);
    places.push(await db.catalogPlace.create({data:{id,code:id,name:tag,placeType:'EXPERIENCE',latitude:0,longitude:0}}));
    const link=randomUUID();ids.push(link);
    links.push(await db.catalogVisitLink.create({data:{id:link,visitId:link,projectId:project,latitude:0,longitude:0,startedAt:at(i*10-5),endedAt:at(i*10),durationMs:300000,placeId:id,status:'MANUAL',candidates:[],analyzedAt:new Date()}}));
  }
  for(let i=0;i<2;i++){
    const route=randomUUID();ids.push(route);
    routes.push(await db.catalogRoute.create({data:{id:route,code:route,name:tag,fromPlaceId:places[i].id,toPlaceId:places[i+1].id}}));
    observations.push(await db.catalogRouteObservation.create({data:{fromVisitLinkId:links[i].id,toVisitLinkId:links[i+1].id,projectId:project,fromPlaceId:places[i].id,toPlaceId:places[i+1].id,routeId:route,departedAt:links[i].endedAt,arrivedAt:links[i+1].startedAt,elapsedMs:300000,distanceKm:1,maxGapMinutes:0,includeElapsed:true,includeDistance:false,manualIncludeOverride:true,status:i===0?'AUTO':'HOLD',holdReason:i===0?null:'GAP',path:[],pathIsRaw:true,analyzedAt:new Date()}}));
  }
  return {project,places,links,routes,observations};
}
try{
  const f=await fixture();
  const failure=new CatalogService(db.$extends({query:{catalogChangeLog:{async create(){throw Error('INJECTED_LOG_FAILURE');}}}}));
  await assert.rejects(failure.clearVisitLink(f.links[0].id),/INJECTED/);
  assert.equal((await db.catalogVisitLink.findUniqueOrThrow({where:{id:f.links[0].id}})).placeId,f.places[0].id);
  assert.equal(await db.catalogRouteObservation.count({where:{projectId:f.project,invalidatedAt:{not:null}}}),0);
  assert.equal((await service.getRoute(f.routes[0].id)).usableCount,1);
  await service.clearVisitLink(f.links[0].id);
  const invalid=await db.catalogRouteObservation.findMany({where:{projectId:f.project},orderBy:{id:'asc'}});
  assert.ok(invalid.every(r=>r.invalidatedAt&&r.invalidationReason==='VISIT_LINK_CHANGED'));
  for(const old of f.observations){
    const current=invalid.find(r=>r.id===old.id)!;
    for(const key of ['status','holdReason','includeElapsed','includeDistance','manualIncludeOverride','distanceKm','elapsedMs'] as const)assert.equal(current[key],old[key]);
  }
  assert.equal((await service.getRoute(f.routes[0].id)).observationCount,0);
  assert.equal((await service.listRoutes()).find(r=>r.id===f.routes[0].id)?.usableCount,0);
  assert.equal((await service.listRouteObservations({projectId:f.project})).length,2);
  await assert.rejects(service.updateRouteObservation(f.observations[0].id,{includeDistance:true}),/무효/);
  await assert.rejects(service.updateRoute(f.routes[0].id,{toPlaceId:f.places[2].id}),/새 경로/);
  await service.confirmVisitLink({id:f.links[0].id,placeId:f.places[0].id});
  (service as any).fetchLeaderstepsLocationLogs=async()=>raw;
  const result=await service.analyzeRouteObservations({projectIds:[f.project]});
  assert.equal(result.protectedInvalidated,2);assert.equal(result.upserted,0);
  assert.deepEqual(await db.catalogRouteObservation.findMany({where:{projectId:f.project},orderBy:{id:'asc'}}),invalid);
  (service as any).fetchLeaderstepsLocationLogs=async()=>{throw Error('SOURCE_FAILURE')};
  await assert.rejects(service.analyzeRouteObservations({projectIds:[f.project]}),/SOURCE_FAILURE/);
  assert.equal((await service.getRoute(f.routes[0].id)).usableCount,0);
  // A source analysis started before the user edits must not publish stale results afterwards.
  const race=await fixture();
  let release!:()=>void;let entered!:()=>void;
  const waiting=new Promise<void>(resolve=>release=resolve);
  const started=new Promise<void>(resolve=>entered=resolve);
  (service as any).fetchLeaderstepsLocationLogs=async()=>{entered();await waiting;return raw;};
  const analysis=service.analyzeRouteObservations({projectIds:[race.project]});
  await started;await service.clearVisitLink(race.links[0].id);release();
  await assert.rejects(analysis,(e:any)=>e.code==='CONFLICT');
  assert.equal((await service.getRoute(race.routes[0].id)).usableCount,0);
  assert.equal(await db.catalogRouteObservation.count({where:{projectId:race.project,invalidatedAt:{not:null}}}),2);
  // Reimport of changed source evidence must invalidate, not silently overwrite derived validity.
  const imported=await fixture();
  await db.catalogVisitLink.update({where:{id:imported.links[0].id},data:{status:'AUTO'}});
  (service as any).fetchLeaderstepsPlaceVisits=async()=>[{id:imported.links[0].visitId,projectId:imported.project,latitude:0,longitude:0,startedAt:at(-5),endedAt:at(0),durationMs:300000,description:null}];
  await service.analyzeVisitLinks({projectIds:[imported.project]});
  assert.equal(await db.catalogRouteObservation.count({where:{projectId:imported.project,invalidatedAt:{not:null}}}),2);
  console.log('PASS: atomic invalidation/log rollback; raw and manual flags preserved; list/detail stats exclude; old analysis and manual inclusion cannot revive; route endpoint changes blocked; source failure and stale analysis race protected; source reimport invalidates');
}finally{
  await db.$transaction(async(tx:any)=>{
    await tx.catalogRouteObservation.deleteMany({where:{projectId:{in:projects}}});
    await tx.catalogVisitLink.deleteMany({where:{projectId:{in:projects}}});
    await tx.catalogRoute.deleteMany({where:{name:tag}});
    await tx.catalogPlace.deleteMany({where:{name:tag}});
    await tx.catalogChangeLog.deleteMany({where:{OR:[{targetId:{in:ids}},{id:{in:createdLogs}}]}});
  });
  await db.$disconnect();
}
