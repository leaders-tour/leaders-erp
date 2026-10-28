// Fixed local target; all synthetic data and append-only history are rolled back.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { CatalogService } from '../../apps/api/src/modules/catalog/catalog.service';
import { CatalogVersionService } from '../../apps/api/src/modules/catalog/catalog-version.service';
import { catalogResolver } from '../../apps/api/src/modules/catalog/catalog.resolver';
const root = path.resolve(import.meta.dirname, '../..');
const safeEnv = Object.fromEntries(['PATH', 'HOME', 'TMPDIR'].filter(k => process.env[k]).map(k => [k, process.env[k]!]));
assert.equal(spawnSync(process.execPath, [path.join(root, 'infra/validation-db/run.cjs'), 'inspect'], { env: safeEnv, stdio: 'pipe' }).status, 0, 'Local DB preflight failed');
const { PrismaClient } = createRequire(path.join(root, 'infra/prisma/package.json'))('@prisma/client');
const secret = fs.readFileSync(path.join(root, 'tmp/artifacts/validation-db/app-password'), 'utf8').trim();
assert.match(secret, /^[a-f0-9]{64}$/);
const db = new PrismaClient({ datasources: { db: { url: `mysql://validation:${secret}@127.0.0.1:13316/leaders_validation` } } });
const tag = `P021-${randomUUID()}`;
const rollback = Error('EXPECTED_FIXTURE_ROLLBACK');
const counts = async () => [await db.catalogContentSource.count(), await db.catalogContentVersion.count(), await db.catalogSourceLifecycleEvent.count()];
const before = await counts();
try {
  await assert.rejects(db.$transaction(async (tx:any) => {
    const catalog = new CatalogService(tx);
    const service = new CatalogVersionService(tx);
    const region = await catalog.createRegion({ name: tag });
    const a = await catalog.createPlace({ name: tag, placeType: 'EXPERIENCE', regionId: region.id, latitude: 0, longitude: 0 });
    const b = await catalog.createPlace({ name: tag, placeType: 'MEETING', latitude: 1, longitude: 1 });
    const route = await catalog.createRoute({ name: tag, fromPlaceId: a.id, toPlaceId: b.id });
    const member = await catalog.createElement({ name: tag, kind: 'MEETING', customerText: 'v1 text' });
    const set = await catalog.createElement({ name: tag, kind: 'MIXED', composition: 'SET' });
    await catalog.addElementSetItem({ setElementId: set.id, memberElementId: member.id });
    const block = await catalog.createBlock({ name: tag, dayCount: 1 });
    await catalog.addBlockPlacement({ blockId: block.id, elementId: set.id, dayIndex: 1 });
    const journey = await catalog.createJourney({ name: tag, dayCount: 1, nightCount: 0 });
    await catalog.addJourneyPlacement({ journeyId: journey.id, blockId: block.id });
    const targets = [['REGION', region.id], ['PLACE', a.id], ['ROUTE', route.id], ['ELEMENT', set.id], ['BLOCK', block.id], ['JOURNEY', journey.id]] as const;
    for (const [kind, entityId] of targets) {
      assert.equal(await service.getSource(kind, entityId), null, 'reads do not create baselines');
      const first = await service.capture({ kind, entityId, expectedVersionNumber: null, reason: 'first observed current state' });
      assert.equal(first?.currentVersionNumber, 1);
      assert.equal(first?.currentVersion?.origin, 'CURRENT_STATE_BASELINE');
      assert.equal(first?.draftCompleteness, 'INCOMPLETE');
      assert.equal(first?.temporaryApproval, 'UNREVIEWED');
      assert.equal(first?.legacyContentMatchesCurrent, true);
      assert.ok(first?.currentVersion?.contentHash.match(/^[a-f0-9]{64}$/));
      assert.equal((await service.capture({ kind, entityId, expectedVersionNumber: 1, reason: 'same current state' }))?.revision, 1);
      await assert.rejects(service.capture({ kind, entityId, expectedVersionNumber: null, reason: 'stale baseline request' }), (e:any) => e.code === 'CONFLICT');
    }
    // Place/region/route rules have their own snapshots and provenance.
    await catalog.updateRegion(region.id, { description: 'region definition changed' });
    await catalog.updatePlace(a.id, { visitRadiusM: 50, visitJudgmentType: 'PASS' });
    await catalog.updateRoute(route.id, { bufferMinutes: 15 });
    for (const [kind, entityId] of targets.slice(0, 3)) {
      const old = await service.getVersion(kind, entityId, 1);
      const changed = await service.capture({ kind, entityId, expectedVersionNumber: 1, reason: 'rule changed' });
      assert.equal(changed?.currentVersionNumber, 2);
      assert.notEqual(changed?.currentVersion?.contentHash, old?.contentHash);
      assert.deepEqual(await service.getVersion(kind, entityId, 1), old);
    }
    const placeRule = (await service.getVersion('PLACE', a.id, 2))?.content as any;
    assert.equal(placeRule.visitRadiusM, 50);
    assert.equal(placeRule.visitJudgmentType, 'PASS');
    // A child edit must not fabricate a parent content version.
    await catalog.updateElement(member.id, { customerText: 'member v2 text' });
    assert.equal((await service.getSource('ELEMENT', set.id))?.currentVersionNumber, 1);
    assert.equal((await service.getSource('ELEMENT', set.id))?.legacyContentMatchesCurrent, true);
    const id = set.id;
    const where = { kind_entityId: { kind: 'ELEMENT', entityId: id } };
    const v1 = await service.getVersion('ELEMENT', id, 1);
    const content = v1?.content as any;
    assert.equal(content.setItems[0].id != null, true);
    assert.equal(content.setItems[0].memberElementId, member.id);
    assert.equal('status' in content, false);
    assert.equal('lifecycleStatus' in content, false);
    assert.equal('usageCount' in content, false);
    await assert.rejects(service.updateLifecycle({ kind: 'ELEMENT', entityId: id, expectedRevision: 1,
      temporaryApproval: 'TEMPORARILY_APPROVED', reason: 'incomplete approval rejected' }), (e:any) => e.code === 'VALIDATION_FAILED');
    const approved = await service.updateLifecycle({ kind: 'ELEMENT', entityId: id, expectedRevision: 1,
      draftCompleteness: 'READY', temporaryApproval: 'TEMPORARILY_APPROVED', reason: 'manual review complete' });
    assert.equal(approved?.revision, 2);
    const inactive = await service.updateLifecycle({ kind: 'ELEMENT', entityId: id, expectedRevision: 2,
      usageStatus: 'INACTIVE', reason: 'disable source' });
    assert.equal(inactive?.temporaryApproval, 'TEMPORARILY_APPROVED');
    assert.equal(inactive?.draftCompleteness, 'READY');
    assert.equal(inactive?.currentVersionNumber, 1);
    assert.equal(await tx.catalogContentVersion.count({ where: { sourceKind: 'ELEMENT', sourceEntityId: id } }), 1);
    await assert.rejects(service.updateLifecycle({ kind: 'ELEMENT', entityId: id, expectedRevision: 1,
      usageStatus: 'ACTIVE', reason: 'stale lifecycle' }), (e:any) => e.code === 'CONFLICT');
    await catalog.updateElement(id, { name: tag + ' changed' });
    assert.equal((await service.getSource('ELEMENT', id))?.legacyContentMatchesCurrent, false);
    await assert.rejects(service.updateLifecycle({ kind: 'ELEMENT', entityId: id, expectedRevision: 3,
      temporaryApproval: 'TEMPORARILY_APPROVED', reason: 'drift approval rejected' }), (e:any) => e.code === 'CONFLICT');
    const second = await service.capture({ kind: 'ELEMENT', entityId: id, expectedVersionNumber: 1, reason: 'capture changed name' });
    assert.equal(second?.currentVersionNumber, 2);
    assert.equal(second?.usageStatus, 'INACTIVE');
    assert.equal(second?.draftCompleteness, 'INCOMPLETE');
    assert.equal(second?.temporaryApproval, 'UNREVIEWED');
    assert.equal(second?.currentVersion?.origin, 'EXPLICIT_CHECKPOINT');
    assert.deepEqual(await service.getVersion('ELEMENT', id, 1), v1, 'old content and provenance remain immutable');
    assert.equal((second?.currentVersion?.content as any).name, tag + ' changed');
    await assert.rejects(tx.catalogContentVersion.update({ where: { id: v1!.id }, data: { content: { forged: true } } }), /immutable/);
    await assert.rejects(tx.catalogContentVersion.delete({ where: { id: v1!.id } }), /cannot be deleted/);
    await assert.rejects(tx.catalogContentSource.update({ where, data: { currentVersionNumber: 999 } }));
    await assert.rejects(tx.catalogContentSource.update({ where, data: { draftCompleteness: 'INCOMPLETE', temporaryApproval: 'TEMPORARILY_APPROVED' } }));
    await assert.rejects(tx.catalogContentSource.create({ data: { kind: 'ELEMENT', entityId: randomUUID(), elementId: member.id } }));
    await assert.rejects(tx.catalogContentSource.create({ data: { kind: 'PLACE', entityId: randomUUID(), placeId: randomUUID() } }));
    await assert.rejects(tx.catalogElement.delete({ where: { id } }), 'source FK protects native deletion');
    const event = await tx.catalogSourceLifecycleEvent.findFirstOrThrow({ where: { sourceKind: 'ELEMENT', sourceEntityId: id } });
    await assert.rejects(tx.catalogSourceLifecycleEvent.update({ where: { id: event.id }, data: { reason: 'forged' } }), /immutable/);
    await assert.rejects(tx.catalogSourceLifecycleEvent.delete({ where: { id: event.id } }), /cannot be deleted/);
    await assert.rejects(tx.catalogSourceLifecycleEvent.create({ data: { sourceKind: 'ELEMENT', sourceEntityId: id,
      versionNumber: 999, revision: 99, action: 'FORGED', beforeState: {}, afterState: {}, reason: tag } }));
    // Public resolver wiring, without any network or external clients.
    const viaResolver = await catalogResolver.Query.catalogContentVersion(null, { kind: 'ELEMENT', entityId: id, number: 1 }, { prisma: tx } as any);
    assert.deepEqual(viaResolver, v1);
    assert.equal((await service.getVersion('PLACE', id, 1)), null, 'kind is part of identity');
    // Read calls must leave content, pointers and lifecycle history unchanged.
    const eventsBefore = await tx.catalogSourceLifecycleEvent.count();
    await service.getSource('ELEMENT', id); await service.getVersion('ELEMENT', id, 1);
    assert.equal(await tx.catalogSourceLifecycleEvent.count(), eventsBefore);
    throw rollback;
  }, { isolationLevel: 'ReadCommitted', timeout: 60000 }), e => e === rollback);
  assert.deepEqual(await counts(), before, 'all synthetic append-only records rolled back');
  // A root-client transaction must roll back its own baseline and pointer when history fails.
  const rootRegion = await db.catalogRegion.create({ data: { name: tag, code: tag } });
  try {
    const failing = db.$extends({ query: { catalogSourceLifecycleEvent: {
      async create() { throw Error('INJECTED_HISTORY_FAILURE'); },
    } } });
    await assert.rejects(new CatalogVersionService(failing).capture({ kind: 'REGION', entityId: rootRegion.id,
      expectedVersionNumber: null, reason: tag }), /INJECTED_HISTORY_FAILURE/);
    assert.deepEqual(await counts(), before);
  } finally { await db.catalogRegion.delete({ where: { id: rootRegion.id } }); }
  assert.equal(await db.catalogRegion.count({ where: { name: tag } }), 0);
  console.log('PASS: all 6 kinds; stable IDs/current pointers; historical replay; lifecycle independence; approval drift/stale guards; no-op capture; DB immutable versions/history/native FKs/checks; resolver read; read-only queries; full fixture/history-failure rollback. No external calls.');
} finally { await db.$disconnect(); }
