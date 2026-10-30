// Explicit SELECT-only catalogue export. No app startup, mutations, migrations, or upstream API writes.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
if(process.env.P04_PLACE_CATALOG_READ!=='read-only')throw Error('Explicit read-only catalogue export required');
const root=path.resolve(import.meta.dirname,'../..');
const env:Record<string,string>={};for(const line of fs.readFileSync(path.join(root,'.env'),'utf8').split('\n')){if(line.trim().startsWith('#'))continue;const at=line.indexOf('=');if(at>0)env[line.slice(0,at).trim()]=line.slice(at+1).trim().replace(/^['"]|['"]$/g,'');}
const url=new URL(env.DATABASE_URL??'');
if(url.protocol!=='mysql:'||!/^leaders-prd-db\.[a-z0-9]+\.ap-northeast-2\.rds\.amazonaws\.com$/.test(url.hostname))throw Error('Unexpected catalogue source');
url.searchParams.set('connection_limit','1');url.searchParams.set('connect_timeout','5');url.searchParams.set('pool_timeout','5');
const {PrismaClient}=createRequire(path.join(root,'infra/prisma/package.json'))('@prisma/client');const source=new PrismaClient({datasources:{db:{url:url.toString()}},log:[]});
try{
    await source.$executeRawUnsafe('SET SESSION TRANSACTION READ ONLY');
    const state=await source.$queryRawUnsafe('SELECT @@session.transaction_read_only AS readOnly');if(Number(state[0]?.readOnly)!==1)throw Error('Read-only session unavailable');
    const columns=await source.$queryRawUnsafe("SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='CatalogPlace'");
    const allowed=['id','code','name','placeType','otherTypeLabel','country','regionId','parentPlaceId','latitude','longitude','displayName','accommodationId','visitJudgmentType','visitRadiusM','visitMinStayMinutes','status','updatedAt'];
    const present=new Set(columns.map((r:any)=>r.name));if(!['id','name','latitude','longitude'].every(k=>present.has(k)))throw Error('Source catalogue contract unavailable');
    const selected=allowed.filter(k=>present.has(k));
    const places=await source.$queryRawUnsafe('SELECT '+selected.map(k=>'`'+k+'`').join(',')+' FROM `CatalogPlace` ORDER BY `id` LIMIT 1001');
    if(places.length>1000)throw Error('Catalogue bound exceeded; refusing truncated copy');
    const regions=await source.$queryRawUnsafe('SELECT `id`,`code`,`name`,`country`,`description`,`status` FROM `CatalogRegion` ORDER BY `id` LIMIT 1001');if(regions.length>1000)throw Error('Region bound exceeded');
    const file=path.join(root,'tmp/artifacts/validation-db/p04-place-catalog.json');fs.writeFileSync(file,JSON.stringify({source:'ERP.CatalogPlace',readOnly:true,readAt:new Date().toISOString(),columns:selected,places,regions}),{mode:0o600});fs.chmodSync(file,0o600);
    console.log(JSON.stringify({readOnly:true,places:places.length,withCoordinates:places.filter((p:any)=>p.latitude!=null&&p.longitude!=null).length,withRadius:places.filter((p:any)=>p.visitRadiusM!=null).length,withJudgment:places.filter((p:any)=>p.visitJudgmentType!=null).length}));
}catch{console.error('Read-only catalogue export unavailable; no credentials or source values logged');process.exitCode=1;}finally{await source.$disconnect();}
