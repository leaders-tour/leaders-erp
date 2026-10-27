#!/usr/bin/env node
// Integration verification against the fixed local database; all fixture DML rolls back.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '../..');
fs.mkdirSync(path.join(root, 'tmp/artifacts/schema-reconciliation'), { recursive: true, mode: 0o700 });
const preflight = spawnSync(process.execPath, [path.join(__dirname, 'run.cjs'), 'inspect'], { encoding: 'utf8' });
if (preflight.status !== 0) throw new Error('Local identity preflight failed');
const password = fs.readFileSync(path.join(root, 'tmp/artifacts/validation-db/app-password'), 'utf8').trim();
assert.match(password, /^[a-f0-9]{64}$/);
const { PrismaClient, Prisma, PricingTargetLineCode } = createRequire(path.join(root, 'infra/prisma/package.json'))('@prisma/client');
const db = new PrismaClient({ datasources: { db: { url: `mysql://validation:${password}@127.0.0.1:13316/leaders_validation` } } });
const models = ['user', 'confirmedTrip', 'confirmationDocument', 'calendarNote', 'catalogPlace',
  'confirmedTripLodging', 'accommodation', 'accommodationOption', 'confirmedTripLodgingOption',
  'regionSet', 'plan', 'planVersion', 'planVersionMeta', 'planStop', 'pricingPolicy', 'pricingRule'];
const cases = [];
const rollback = new Error('ROLLBACK_SYNTHETIC_FIXTURES');
const migrations = ['20261027230000_repair_confirmation_render_appendix', '20261027230100_add_pricing_rule_type_index'];
function verifyExistingSchemaRerun() {
  // Prisma raw calls use the prepared-statement protocol, which cannot PREPARE
  // another statement. Use the mysql text protocol for exact migration replay.
  const id = randomUUID();
  const config = path.join(root, 'tmp/artifacts/schema-reconciliation/mysql-test.cnf');
  fs.writeFileSync(config, '[client]\npassword=' + password + '\n', { mode: 0o600, flag: 'wx' });
  const sql = `START TRANSACTION;
INSERT INTO User (id,name,updatedAt) VALUES ('${id}','TEST_P00',NOW(3));
INSERT INTO ConfirmedTrip (id,userId,updatedAt) VALUES ('${id}','${id}',NOW(3));
INSERT INTO ConfirmationDocument (id,confirmedTripId,versionNumber,status,snapshot,renderAppendixData,updatedAt)
VALUES ('${id}','${id}',1,'DRAFT',JSON_OBJECT(),JSON_OBJECT('marker','P00_PRESERVED'),NOW(3));
${migrations.map(name => fs.readFileSync(path.join(root, 'infra/prisma/prisma/migrations', name, 'migration.sql'), 'utf8')).join('\n')}
SELECT 'P00_JSON_CHECK',JSON_UNQUOTE(JSON_EXTRACT(renderAppendixData,'$.marker')) FROM ConfirmationDocument WHERE id='${id}';
ROLLBACK;
SELECT 'P00_ROLLBACK_CHECK',COUNT(*) FROM User WHERE id='${id}';`;
  try {
    const result = spawnSync('mysql', [`--defaults-file=${config}`, '--no-login-paths',
      '--protocol=TCP', '--host=127.0.0.1', '--port=13316', '--user=validation',
      '--database=leaders_validation', '--batch', '--skip-column-names'], { input: sql, encoding: 'utf8' });
    assert.equal(result.status, 0, (result.stderr || result.error?.message || '').replaceAll(password, '[REDACTED]'));
    assert.match(result.stdout, /P00_JSON_CHECK\tP00_PRESERVED/);
    assert.match(result.stdout, /P00_ROLLBACK_CHECK\t0/);
    cases.push('Exact migration SQL rerun preserves existing JSON and transaction rollback');
  } finally { fs.unlinkSync(config); }
}
async function main() {
  const [server] = await db.$queryRawUnsafe('SELECT VERSION() AS version, DATABASE() AS name');
  assert.equal(server.version, '8.4.8'); assert.equal(server.name, 'leaders_validation');
  const before = await Promise.all(models.map(m => db[m].count()));
  verifyExistingSchemaRerun();
  try {
    await db.$transaction(async tx => {
      const suffix = randomUUID(); const now = new Date('2026-10-27T00:00:00Z');
      const user = await tx.user.create({ data: { name: 'TEST_P00', nameDisambiguator: 'ABCDEFGH' } });
      const trip = await tx.confirmedTrip.create({ data: { userId: user.id } });
      const payload = { synthetic: true, text: '부록 확인', pages: [{ n: 1, data: null }], zero: 0 };
      const doc = await tx.confirmationDocument.create({ data: { confirmedTripId: trip.id, versionNumber: 1, snapshot: {}, renderAppendixData: payload } });
      assert.deepEqual(doc.renderAppendixData, payload);
      assert.deepEqual((await tx.confirmationDocument.findUniqueOrThrow({ where: { id: doc.id } })).renderAppendixData, payload);
      await tx.confirmationDocument.update({ where: { id: doc.id }, data: { renderAppendixData: Prisma.DbNull } });
      assert.equal((await tx.confirmationDocument.findUniqueOrThrow({ where: { id: doc.id } })).renderAppendixData, null);
      cases.push('JSON object and SQL NULL roundtrip through Prisma');
      const place = await tx.catalogPlace.create({ data: { code: suffix, name: 'TEST', placeType: 'OTHER', internalNote: '메'.repeat(500) } });
      assert.equal(place.internalNote.length, 500);
      const lodging = await tx.confirmedTripLodging.create({ data: { confirmedTripId: trip.id, dayIndex: 1, checkInDate: now, checkOutDate: now, nights: 1, type: 'CUSTOM_TEXT', lodgingNameSnapshot: 'TEST', bookingMemo: '메'.repeat(2000) } });
      assert.equal(lodging.bookingMemo.length, 2000);
      cases.push('500-character place note and 2000-character lodging memo roundtrip');
      const acc = await tx.accommodation.create({ data: { name: 'TEST', destination: 'TEST', region: 'TEST' } });
      const option = await tx.accommodationOption.create({ data: { accommodationId: acc.id, roomType: 'TEST' } });
      await tx.confirmedTripLodgingOption.create({ data: { confirmedTripLodgingId: lodging.id, accommodationOptionId: option.id } });
      await assert.rejects(tx.accommodationOption.delete({ where: { id: option.id } }), e => e.code === 'P2003');
      await tx.confirmedTripLodging.delete({ where: { id: lodging.id } });
      assert.equal(await tx.confirmedTripLodgingOption.count({ where: { confirmedTripLodgingId: lodging.id } }), 0);
      cases.push('Lodging option RESTRICT and CASCADE behavior retained');
      const note = await tx.calendarNote.create({ data: { occursOn: now, kind: 'CUSTOM', confirmedTripId: trip.id } });
      assert.equal(note.id.length, 36);
      await tx.confirmedTrip.delete({ where: { id: trip.id } });
      assert.equal((await tx.calendarNote.findUniqueOrThrow({ where: { id: note.id } })).confirmedTripId, null);
      assert.equal(user.nameDisambiguator.length, 8);
      cases.push('Calendar UUID/SET NULL relation and 8-character name disambiguator');
      const region = await tx.regionSet.create({ data: { signature: suffix, name: 'TEST' } });
      const plan = await tx.plan.create({ data: { userId: user.id, regionSetId: region.id, title: 'TEST', documentNumberBase: suffix } });
      const version = await tx.planVersion.create({ data: { planId: plan.id, regionSetId: region.id, versionNumber: 1, variantType: 'basic', totalDays: 1 } });
      const meta = await tx.planVersionMeta.create({ data: { planVersionId: version.id, leaderName: 'TEST', documentNumber: suffix, travelStartDate: now, travelEndDate: now, headcountTotal: 1, headcountMale: 0, headcountFemale: 1, vehicleType: 'TEST', vehicleDisplayNote: '차'.repeat(200), movementIntensityColorOverride: '#ABCDEF', rentalItemsText: '', eventCodes: [], extraLodgings: [], lodgingSelections: [] } });
      const stop = await tx.planStop.create({ data: { planVersionId: version.id, dateCellText: '', destinationCellText: '', timeCellText: '', scheduleCellText: '', lodgingCellText: '', mealCellText: '', movementIntensityColorOverride: '#123456' } });
      assert.equal(meta.vehicleDisplayNote.length, 200); assert.equal(meta.movementIntensityColorOverride, '#ABCDEF'); assert.equal(stop.movementIntensityColorOverride, '#123456');
      cases.push('200-character vehicle memo and seven-character color fields roundtrip');
      const policy = await tx.pricingPolicy.create({ data: { code: suffix, name: 'TEST', effectiveFrom: now } });
      for (const target of Object.values(PricingTargetLineCode)) {
        const rule = await tx.pricingRule.create({ data: { policyId: policy.id, priceItemPreset: 'BASE_PERCENT', ruleType: 'PERCENT_UPLIFT', lineCode: 'BASE_PERCENT', calcType: 'PERCENT_OF_LINE', targetLineCode: target, quantitySource: 'ONE' } });
        assert.equal(rule.targetLineCode, target); assert.equal(rule.title, '');
      }
      const [index] = await tx.$queryRawUnsafe("SELECT GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS columnsList FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='PricingRule' AND INDEX_NAME='PricingRule_policyId_ruleType_isEnabled_sortOrder_idx'");
      assert.equal(index.columnsList, 'policyId,ruleType,isEnabled,sortOrder');
      cases.push('All 11 persisted percentage targets, title default and composite index');
      throw rollback;
    }, { timeout: 30000 });
  } catch (error) { if (error !== rollback) throw error; }
  assert.deepEqual(await Promise.all(models.map(m => db[m].count())), before);
  cases.push('All synthetic fixture changes rolled back across 16 models');
  const result = { checkedAt: new Date().toISOString(), target: '127.0.0.1:13316/leaders_validation', passed: cases, fixtureChangesRolledBack: true };
  fs.writeFileSync(path.join(root, 'tmp/artifacts/schema-reconciliation/integration-results.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result, null, 2));
}
main().catch(e => { console.error(String(e.message).replaceAll(password, '[REDACTED]')); process.exitCode = 1; }).finally(() => db.$disconnect());
