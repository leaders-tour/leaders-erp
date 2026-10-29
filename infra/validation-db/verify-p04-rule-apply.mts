import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { CatalogCommandService } from '../../apps/api/src/modules/catalog/catalog-command.service';
export async function verifyP04RuleApply(db: any, bus: any, service: any, actor: any, employee: any, placeId: string, occurrenceId: string) {
    const source = () => db.catalogContentSource.findUniqueOrThrow({ where: { kind_entityId: { kind: 'PLACE', entityId: placeId } } });
    const head = await source(), occurrence = await service.occurrence(occurrenceId);
    const targets = [{ id: occurrenceId, expectedEvidence: occurrence.latestEvidence, expectedDecision: occurrence.latestDecision }];
    const placeDraft = { placeId, mode: 'STAY', radiusM: 35, minStayMinutes: 3 };
    const preview = await service.preview({ targets, policyVersion: 2, retainProtected: false, placeDraft }, actor);
    assert.equal(preview.rows[0].status, 'CHANGED');
    const { retainProtected, ...request } = preview.request;
    const payload = { ...request, ...placeDraft, expectedVersion: head.currentVersionNumber, reason: '원자적 장소 기준·선택 판정 검증' };
    const before = { decisions: await db.catalogTelemetryDecision.count(), evidence: await db.catalogTelemetryEvidence.count(), versions: await db.catalogContentVersion.count(), tasks: await db.catalogFollowup.count(), audits: await db.catalogCommandAudit.count() };
    const stale = await bus.execute({ requestId: randomUUID(), operation: 'GPS_RULE_APPLY', payload: { ...payload, expectedVersion: head.currentVersionNumber + 1 } });
    assert.equal(stale.status, 'FAILED'); assert.equal(stale.errorCode, 'STALE_PREVIEW');
    const wrongBasis = await bus.execute({ requestId: randomUUID(), operation: 'GPS_RULE_APPLY', payload: { ...payload, basisHash: '0'.repeat(64) } });
    assert.equal(wrongBasis.errorCode, 'STALE_PREVIEW');
    const duplicated = await bus.execute({ requestId: randomUUID(), operation: 'GPS_RULE_APPLY', payload: { ...payload, targets: [...targets, ...targets] } });
    assert.equal(duplicated.status, 'FAILED');
    const unapproved = await bus.execute({requestId:randomUUID(),operation:'GPS_RULE_APPLY',payload:{...payload,policyVersion:1}});
    assert.equal(unapproved.status,'FAILED');assert.equal(unapproved.errorCode,'POLICY_NOT_APPROVED');
    // Fail *after* writing the place version. The surrounding command transaction must undo it.
    let injected = false;
    const brokenDb = db.$extends({ query: { catalogTelemetryDecision: { async create({ args, query }: any) { injected = true; throw Error('INJECTED_AFTER_RULE_SAVE'); } } } });
    const broken = new CatalogCommandService(brokenDb, { employeeId: employee.id });
    const prepared = await broken.preview('GPS_RULE_APPLY', payload);
    const failed = await broken.execute({ requestId: randomUUID(), operation: 'GPS_RULE_APPLY', payload, previewId: prepared.id });
    assert.equal(failed.status, 'FAILED'); assert.equal(injected, true);
    assert.equal((await source()).currentVersionNumber, head.currentVersionNumber);
    assert.deepEqual({ decisions: await db.catalogTelemetryDecision.count(), evidence: await db.catalogTelemetryEvidence.count(), versions: await db.catalogContentVersion.count(), tasks: await db.catalogFollowup.count(), audits: await db.catalogCommandAudit.count() }, before, 'failed compound saves leave neither partial rule/decision nor followup/audit');
    console.log('PASS compound criterion+selected decision: frozen versions/basis, duplicate rejection, injected post-rule failure rolls back all primary writes');
}
export async function verifyP04RuleApplyStaff(db: any, staffBus: any, service: any, actor: any, placeId: string, occurrenceId: string) {
    const o=await service.occurrence(occurrenceId), head=await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'PLACE',entityId:placeId}}});
    const targets=[{id:o.id,expectedEvidence:o.latestEvidence,expectedDecision:o.latestDecision}], draft={placeId,mode:'STAY',radiusM:40,minStayMinutes:3};
    const preview=await service.preview({targets,policyVersion:2,placeDraft:draft},actor), {retainProtected,...request}=preview.request;
    const payload={...request,...draft,expectedVersion:head.currentVersionNumber,reason:'일반 직원 장소 기준·선택 기록 동시 저장'};
    const prepared=await staffBus.preview('GPS_RULE_APPLY',payload), input={requestId:randomUUID(),operation:'GPS_RULE_APPLY',payload,previewId:prepared.id};
    const saved=await staffBus.execute(input);assert.equal(saved.status,'SUCCEEDED',JSON.stringify(saved));
    assert.equal((await staffBus.execute(input)).id,saved.id,'same request does not duplicate criterion/decisions');
    const audit=await db.catalogCommandAudit.findFirstOrThrow({where:{commandId:saved.id}});assert.equal(audit.employeeId,actor.employeeId);
    assert.equal(await db.catalogFollowup.count({where:{commandId:saved.id}}),2);
    const current=await service.occurrence(occurrenceId), now=[{id:current.id,expectedEvidence:current.latestEvidence,expectedDecision:current.latestDecision}];
    const same=await service.preview({targets:now,policyVersion:2,placeDraft:draft},actor);assert.equal(same.rows[0].status,'SAME');
    const {retainProtected:ignored,...sameRequest}=same.request;
    const unchanged=await staffBus.execute({requestId:randomUUID(),operation:'GPS_RULE_APPLY',payload:{...sameRequest,...draft,expectedVersion:head.currentVersionNumber+1,reason:'동일 결과 선택 차단'}});assert.equal(unchanged.errorCode,'SELECTION_CHANGED');
    const badTargets=[{id:'not-a-real-occurrence',expectedEvidence:0,expectedDecision:0}];
    const failedPreview=await service.preview({targets:badTargets,policyVersion:2,placeDraft:draft},actor),{retainProtected:unused,...failedRequest}=failedPreview.request;
    const failed=await staffBus.execute({requestId:randomUUID(),operation:'GPS_RULE_APPLY',payload:{...failedRequest,...draft,expectedVersion:head.currentVersionNumber+1,reason:'실패 기록 선택 차단'}});assert.equal(failed.errorCode,'SELECTION_CHANGED');
    assert.equal((await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'PLACE',entityId:placeId}}})).currentVersionNumber,head.currentVersionNumber+1);
    console.log('PASS STAFF compound save without admin approval; receipt replay; audit attribution; unchanged/failed selections cannot write');
}
