import fs from'node:fs';import path from'node:path';import{createRequire}from'node:module';import assert from'node:assert/strict';import{randomUUID}from'node:crypto';
import{CatalogMigrationService}from'../../apps/api/src/modules/catalog/catalog-migration.service';import{CatalogCommandService}from'../../apps/api/src/modules/catalog/catalog-command.service';import{CatalogJobService}from'../../apps/api/src/modules/catalog/catalog-job.service';import{canonical,hash}from'../../apps/api/src/modules/catalog/catalog-version.service';
if(process.env.P02_LOCAL_MIGRATION!=='leaders_validation'||!process.env.DATABASE_URL)throw Error('Use fixed local wrapper');
const url=new URL(process.env.DATABASE_URL);if(url.hostname!=='127.0.0.1'||url.port!=='13316'||url.pathname!=='/leaders_validation')throw Error('Local target mismatch');
const root=path.resolve(import.meta.dirname,'../..'),{PrismaClient}=createRequire(path.join(root,'infra/prisma/package.json'))('@prisma/client');const db=new PrismaClient({datasources:{db:{url:url.toString()}}});
try{
 const migration=new CatalogMigrationService(db),bus=new CatalogCommandService(db,{system:'catalog-migration'}),driver=new CatalogJobService(db,{system:'catalog-migration'});
 const nativeState=async()=>{const rows:any[]=[];for(const [kind,model]of Object.entries({REGION:'catalogRegion',PLACE:'catalogPlace',ROUTE:'catalogRoute',ELEMENT:'catalogElement',BLOCK:'catalogBlock',JOURNEY:'catalogJourney'})){for(const {id}of await(db as any)[model].findMany({select:{id:true},orderBy:{id:'asc'}}))rows.push({kind,id,raw:await migration.raw(kind as any,id)});}return rows;};
 const before=await nativeState(),beforeHash=hash(canonical(before));const artifact=path.join(root,'tmp/artifacts/validation-db/p02-local-migration.json');
 // Raw data stays in local immutable backups; the report exposes only aggregate counts and hashes.
 const rounds=[];
 for(let round=1;round<=2;round++){
  const startVersions=await db.catalogContentVersion.count(),receipt=await bus.execute({requestId:randomUUID(),operation:'MIGRATION_JOB',payload:{scope:'ALL_LEGACY',reason:`로컬 기준 이관 리허설 ${round}`}});
  assert.notEqual(receipt.status,'FAILED',JSON.stringify({code:receipt.errorCode,message:receipt.errorMessage}));const result=receipt.result as any;const statuses:Record<string,number>={};
  for(const id of result.jobIds){const job=await driver.run(id);for(const row of job.rows)statuses[row.status]=(statuses[row.status]??0)+1;}
  assert.equal(statuses.FAILED??0,0,'Unexpected migration failures');const endVersions=await db.catalogContentVersion.count();rounds.push({round,rowCount:result.rowCount,jobCount:result.jobIds.length,statuses,newVersions:endVersions-startVersions});
  if(round===2)assert.equal(endVersions,startVersions,'Second scan must not create duplicate content versions');
 }
 const afterHash=hash(canonical(await nativeState()));assert.equal(afterHash,beforeHash,'Native data must stay unchanged');
 const records=await db.catalogMigrationRecord.findMany();const report={target:'127.0.0.1:13316/leaders_validation',at:new Date().toISOString(),nativeRows:before.length,nativeHashBefore:beforeHash,nativeHashAfter:afterHash,rounds,records:records.reduce((a:Record<string,number>,r:any)=>(a[r.status]=(a[r.status]??0)+1,a),{}),costOrOriginReview:records.filter((r:any)=>(r.reviewReasons as string[]).length>0).length,legacyBackups:await db.catalogLegacySnapshot.count(),versions:await db.catalogContentVersion.count(),productionAccess:false};
 fs.writeFileSync(artifact,JSON.stringify(report,null,2)+'\n',{mode:0o600});console.log(JSON.stringify(report,null,2));
}finally{await db.$disconnect();}
