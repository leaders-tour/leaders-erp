import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
// Reset only scenario effects left by fault/staleness tests; preserve source evidence and manual stops.
export async function prepareP04Preview(db: any, bus: any, service: any, actor: any) {
    await db.catalogTelemetryOccurrence.deleteMany({where:{projectId:'pagination-only',latestEvidence:0,latestDecision:0}});
    let rows=await db.catalogTelemetryOccurrence.findMany({where:{projectId:'ui-project'}});
    const target=(r:any)=>({id:r.id,expectedEvidence:r.latestEvidence,expectedDecision:r.latestDecision});
    const preview=await service.preview({targets:rows.map(target),policyVersion:2,retainProtected:false},actor);
    const applied=await bus.execute({requestId:randomUUID(),operation:'GPS_APPLY',payload:{...preview.request,reason:'검수 시나리오의 현재 근거 정합성 준비'}});assert.notEqual(applied.status,'FAILED');
    rows=await db.catalogTelemetryOccurrence.findMany({where:{projectId:'ui-project'}});
    const current=await service.preview({targets:rows.map(target),policyVersion:2,retainProtected:false},actor);
    const rebuilt=await bus.execute({requestId:randomUUID(),operation:'GPS_REBUILD',payload:{targets:rows.map(target),basisHash:current.basisHash,reason:'검수 화면의 현재 이동 구간 준비'}});assert.notEqual(rebuilt.status,'FAILED',JSON.stringify(rebuilt));
    const segments=(await service.workspace({projectId:'ui-project'},actor)).segments;
    assert.equal(segments.length,2);assert.ok(segments.every((s:any)=>s.effectiveValid));
    console.log('P04 preview scenario ready: two current journey observations, manual stops retained');
}
