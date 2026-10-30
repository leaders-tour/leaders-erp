import { isDeepStrictEqual } from 'node:util';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
export async function verifyP04RealSource(db: any, bus: any, service: any, actor: any) {
    if (process.env.P04_LIVE_SNAPSHOT !== 'enabled') return;
    // Already retrieved by bounded HTTP GET. Never load application credentials or contact a source here.
    const file = path.resolve(import.meta.dirname, '../../tmp/artifacts/validation-db/p04-live-source.json');
    const source = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.ok(source.visits.length > 0 && source.visits.length <= 20 && source.logs.length <= 4000);
    const context = { rootUseId:null,rootRevision:null,memberScope:null,resourceScope:null,vehicle:null,variant:null,grouping:'SOURCE_EVENT',primary:null };
    const count=await db.catalogTelemetryOccurrence.count();
    const preview=await service.importPreview({source,context},actor);
    assert.equal(await db.catalogTelemetryOccurrence.count(),count,'real source preview remains read-only');
    const input={requestId:randomUUID(),operation:'GPS_IMPORT',payload:{...preview.request,reason:'실제 원천 읽기 표본의 로컬 검증'}};
    const saved=await bus.execute(input);assert.equal(saved.status,'SUCCEEDED','Real source local import must succeed');
    assert.equal((await bus.execute(input)).id,saved.id);
    const again=await service.importPreview({source,context},actor);assert.ok(again.rows.every((r:any)=>r.status==='UNCHANGED'));
    for (const row of (saved.result as any).rows) { const occurrence=await service.occurrence(row.id);const event=occurrence.evidence.events[0];assert.equal(event.deviceId,null);assert.equal(event.sourceReceivedAt,null);assert.ok(isDeepStrictEqual(event.raw.visit,source.visits.find((v:any)=>v.id===event.eventId)),'Source visit payload is preserved');assert.equal(event.points.length,source.logs.filter((v:any)=>v.project_id===occurrence.projectId&&v.user_id===event.sourceUserId).length); }
    const targets=[];for(const row of (saved.result as any).rows){const o=await service.occurrence(row.id);targets.push({id:o.id,expectedEvidence:o.latestEvidence,expectedDecision:o.latestDecision});}
    const judged=await service.preview({targets,policyVersion:2},actor);
    assert.ok(judged.rows.every((r:any)=>r.status!=='FAILED'));
    assert.ok(judged.rows.every((r:any)=>r.after.auto.quality.reasons.includes('DEVICE_ID_UNAVAILABLE')),'missing hardware identity remains an explicit quality limitation');
    console.log(`PASS actual source snapshot -> local preview/import/dedup/preserved raw/quality: visits=${source.visits.length}, GPS=${source.logs.length}; no upstream writes; missing device/receive time remain null.`);
}
