// Explicit read-only upstream probe. Does not import Prisma, start the API, or write upstream.
import fs from 'node:fs';
import path from 'node:path';
import { fetchLeaderstepsEvidence } from '../../apps/api/src/modules/catalog/catalog-telemetry-adapter';
import { getSupabaseAdminClient } from '../../apps/api/src/lib/supabase';
if (process.env.P04_SOURCE_PROBE !== 'read-only') throw Error('Explicit P04_SOURCE_PROBE=read-only required');
const file=path.resolve(import.meta.dirname,'../../tmp/artifacts/validation-db/p04-live-source.json');
const seed=JSON.parse(fs.readFileSync(file,'utf8')).visits?.[0];
if (!seed?.project_id || !Number.isFinite(Number(seed.started_at)) || !Number.isFinite(Number(seed.ended_at))) throw Error('A bounded local source selection is required');
try {
    const snapshot=await fetchLeaderstepsEvidence({projectIds:[seed.project_id],from:new Date(Number(seed.started_at)).toISOString(),to:new Date(Number(seed.ended_at)).toISOString(),marginMinutes:10},getSupabaseAdminClient());
    fs.writeFileSync(file,JSON.stringify(snapshot),{mode:0o600});fs.chmodSync(file,0o600);
    console.log(JSON.stringify({readOnly:true,adapter:'fetchLeaderstepsEvidence',visits:snapshot.visits.length,logs:snapshot.logs.length,hardwareId:snapshot.fetch.deviceId,sourceReceivedAt:snapshot.fetch.sourceReceivedAt}));
} catch { console.error('P04 bounded source read failed; no credentials or source identities logged');process.exitCode=1; }
