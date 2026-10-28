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
const tag='P015-'+randomUUID();
const rollback=new Error('ROLLBACK_P015');
try {
  await db.$transaction(async(tx:any)=>{
    const service=new CatalogService(tx);
    const from=await tx.catalogPlace.create({data:{code:tag+'a',name:tag,placeType:'EXPERIENCE',latitude:0,longitude:0,visitRadiusM:50}});
    const to=await tx.catalogPlace.create({data:{code:tag+'b',name:tag,placeType:'EXPERIENCE',latitude:1,longitude:0,visitRadiusM:50}});
    const at=(minute:number)=>new Date(Date.UTC(2026,0,1,0,minute));
    const check=async(end:number,points:any[],reason:string|null)=>{
      const project=randomUUID();
      for(const [place,start,finish] of [[from,-10,0],[to,end,end+10]] as const){
        const id=randomUUID();
        await tx.catalogVisitLink.create({data:{id,visitId:id,projectId:project,latitude:place.latitude,longitude:place.longitude,startedAt:at(start),endedAt:at(finish),durationMs:600000,status:'MANUAL',placeId:place.id,candidates:[],analyzedAt:new Date()}});
      }
      // Replace only the external source boundary. Everything below is real service/DB work.
      (service as any).fetchLeaderstepsLocationLogs=async()=>points;
      await service.analyzeRouteObservations({projectIds:[project]});
      const row=await tx.catalogRouteObservation.findFirstOrThrow({where:{projectId:project}});
      assert.equal(row.holdReason,reason);assert.equal(row.pathIsRaw,true);
      if(reason){assert.equal(row.status,'HOLD');assert.equal(row.includeElapsed,false);assert.equal(row.includeDistance,false);}
      return row;
    };
    const raw=Array.from({length:21},(_,i)=>({latitude:0,longitude:0,recordedAt:at(i).toISOString()}));
    const good=await check(20,raw,null);assert.equal(good.path.length,21);assert.equal(good.status,'AUTO');
    await check(-1,[],'TIME_ORDER');
    await check(1,[{latitude:0,longitude:0,recordedAt:at(0).toISOString()},{latitude:1,longitude:0,recordedAt:at(0).toISOString()}],'JUMP');
    await check(40,[{latitude:0,longitude:0,recordedAt:at(35).toISOString()},{latitude:0,longitude:0,recordedAt:at(36).toISOString()}],'GAP');
    await check(10,[],'NO_PATH');
    const visitId=randomUUID(), projectId=randomUUID();
    (service as any).fetchLeaderstepsPlaceVisits=async()=>[{id:visitId,projectId,latitude:0,longitude:0,startedAt:at(0),endedAt:at(10),durationMs:600000,description:null}];
    await service.analyzeVisitLinks({projectIds:[projectId]});
    const visit=await tx.catalogVisitLink.findUniqueOrThrow({where:{visitId}});
    assert.equal(visit.status,'REVIEW');assert.equal(visit.reviewReason,'EVIDENCE_MISSING');assert.equal(visit.placeId,null);
    await tx.catalogVisitLink.update({where:{id:visit.id},data:{status:'MANUAL',placeId:from.id}});
    const again=await service.analyzeVisitLinks({projectIds:[projectId]});assert.equal(again.protectedManual,1);
    throw rollback;
  },{timeout:15000,isolationLevel:'ReadCommitted'});
}catch(error){if(error!==rollback)throw error;}
finally{await db.$disconnect();}
const verify=new PrismaClient({datasources:{db:{url:`mysql://validation:${secret}@127.0.0.1:13316/leaders_validation`}}});
try{assert.equal(await verify.catalogPlace.count({where:{name:tag}}),0);}finally{await verify.$disconnect();}
console.log('PASS: raw samples persisted, TIME_ORDER/JUMP/GAP/NO_PATH held and excluded, single candidate REVIEW, manual link protected; no external source calls; fixture transaction rolled back');
