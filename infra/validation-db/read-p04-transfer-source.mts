// Read only between the selected actual visits. Keep large corridor data separate from visit command payloads.
import fs from 'node:fs';import path from 'node:path';
import {readBoundedSourceRows}from'../../apps/api/src/modules/catalog/catalog-source-read';
import {getSupabaseAdminClient}from'../../apps/api/src/lib/supabase';
if(process.env.P04_SOURCE_PROBE!=='read-only')throw Error('Explicit source read opt-in required');
const dir=path.resolve(import.meta.dirname,'../../tmp/artifacts/validation-db'),source=JSON.parse(fs.readFileSync(path.join(dir,'p04-recent-source.json'),'utf8'));
const visits=source.snapshots.flatMap((s:any)=>s.visits),projectId=source.scope.projectId;
if(!visits.length||visits.length>20||visits.some((v:any)=>v.project_id!==projectId))throw Error('Bounded selected source visits required');
const from=Math.min(...visits.map((v:any)=>Number(v.started_at)))-600000,to=Math.max(...visits.map((v:any)=>Number(v.ended_at)))+600000;
if(!Number.isFinite(from)||!Number.isFinite(to)||to<from||to-from>86400000+1200000)throw Error('Selected visit window exceeds one day');
const provider=getSupabaseAdminClient(),collected=new Map<string,Record<string,unknown>>();
async function read(a:number,b:number):Promise<void>{try{
 const rows=await readBoundedSourceRows(()=>provider.from('location_logs').select('client_id,user_id,project_id,lat,lng,accuracy,timestamp,provider_id,source,created_at',{count:'exact'}).eq('project_id',projectId).gte('timestamp',a).lte('timestamp',b).order('timestamp',{ascending:true}).order('client_id',{ascending:true}),4000);
 for(const row of rows)collected.set(String(row.client_id),row);if(collected.size>20000)throw Error('TOTAL_SOURCE_LIMIT');
}catch(e){if((e as any).code!=='LIMIT_EXCEEDED'||b-a<60000)throw e;const middle=Math.floor((a+b)/2);await read(a,middle);await read(middle+1,b);}}
try{await read(from,to);const logs=[...collected.values()],snapshot={scope:{projectId,from:new Date(from).toISOString(),to:new Date(to).toISOString(),readAt:new Date().toISOString(),source:'leadersteps.location_logs'},logs};
 const file=path.join(dir,'p04-transfer-source.json');fs.writeFileSync(file,JSON.stringify(snapshot),{mode:0o600});fs.chmodSync(file,0o600);
 console.log(JSON.stringify({readOnly:true,visits:visits.length,uniqueGPS:logs.length,coversBetweenVisits:true}));
}catch(e){console.error('Bounded transfer source read stopped: '+((e as any).code??'SOURCE_READ_UNAVAILABLE'));process.exitCode=1;}
