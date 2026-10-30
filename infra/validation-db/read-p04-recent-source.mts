// Bounded recent-day read using the product adapter; no Prisma/operational database connection.
import fs from 'node:fs';
import path from 'node:path';
import { fetchLeaderstepsEvidence } from '../../apps/api/src/modules/catalog/catalog-telemetry-adapter';
import { getSupabaseAdminClient } from '../../apps/api/src/lib/supabase';
if (process.env.P04_SOURCE_PROBE !== 'read-only') throw Error('Explicit read-only source opt-in required');
const dir=path.resolve(import.meta.dirname,'../../tmp/artifacts/validation-db');
const index=JSON.parse(fs.readFileSync(path.join(dir,'p04-source-index.json'),'utf8'));
const latest=index.visits[0];if(!latest)throw Error('No selected source visit');
const offset=8*3600000,dayStart=Math.floor((Number(latest.started_at)+offset)/86400000)*86400000-offset;
const selected=index.visits.filter((v:any)=>v.project_id===latest.project_id&&Number(v.started_at)>=dayStart&&Number(v.started_at)<dayStart+86400000);
const provider=getSupabaseAdminClient();
const snapshots=[];
try {
    // Each selected visit gets its own complete adjacent GPS window; never silently truncate a day.
    for (const visit of selected) {
        const start=Number(visit.started_at),end=Number(visit.ended_at);if(!Number.isFinite(end))throw Error('Open source visit requires another review');
        const snapshot=await fetchLeaderstepsEvidence({projectIds:[latest.project_id],from:new Date(start).toISOString(),to:new Date(Math.max(start+1,end)).toISOString(),marginMinutes:10},provider);
        const exact=snapshot.visits.filter((v:any)=>Number(v.started_at)===start&&Number(v.ended_at)===end);
        if(!exact.length)throw Error('Selected source visit changed during read');
        snapshots.push({...snapshot,visits:exact});
    }
    const unique=new Map();for(const snapshot of snapshots)for(const visit of snapshot.visits)unique.set(visit.id,{...snapshot,visits:[visit]});
    const output={scope:{from:new Date(dayStart).toISOString(),to:new Date(dayStart+86400000-1).toISOString(),projectId:latest.project_id},snapshots:[...unique.values()]};
    const file=path.join(dir,'p04-recent-source.json');fs.writeFileSync(file,JSON.stringify(output),{mode:0o600});fs.chmodSync(file,0o600);
    console.log(JSON.stringify({readOnly:true,localDate:new Date(dayStart+offset).toISOString().slice(0,10),visits:unique.size,uniqueGPS:new Set(snapshots.flatMap(v=>v.logs.map((l:any)=>l.client_id))).size,projectMetadata:snapshots.every(v=>v.projects.some((p:any)=>p.id===latest.project_id))}));
} catch (e) {console.error('Bounded source read stopped: '+((e as any).code ?? 'SOURCE_CHANGED_OR_UNAVAILABLE'));process.exitCode=1;}
