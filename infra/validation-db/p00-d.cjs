#!/usr/bin/env node
// Fixed local targets only. Never reads application env files or production data.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '../..'), artifacts = path.join(root, 'tmp/artifacts/p00-d');
fs.mkdirSync(artifacts, { recursive: true, mode: 0o700 });
const action = process.argv[2];
assert(['seed', 'backup-restore', 'verify-restore', 'api-check'].includes(action) && process.argv.length === 3, 'Expected seed|backup-restore|verify-restore|api-check');
const req = createRequire(path.join(root, 'infra/prisma/package.json'));
const { PrismaClient } = req('@prisma/client');
const password = fs.readFileSync(path.join(root, 'tmp/artifacts/validation-db/app-password'), 'utf8').trim();
assert.match(password, /^[a-f0-9]{64}$/);
const source = new PrismaClient({ datasources: { db: { url: `mysql://validation:${password}@127.0.0.1:13316/leaders_validation` } } });
const safeEnv = Object.fromEntries(['PATH', 'HOME', 'TMPDIR', 'LANG'].filter(k => process.env[k]).map(k => [k, process.env[k]]));
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
function docker(args, options = {}) {
  const r = spawnSync('docker', ['--context', 'colima-leaders-p00', ...args], { env: safeEnv, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, ...options });
  assert.equal(r.status, 0, (r.stderr || r.error?.message || 'Docker failed').replaceAll(password, '[REDACTED]'));
  return r.stdout;
}
function save(name, data) { fs.writeFileSync(path.join(artifacts, name), JSON.stringify(data, null, 2) + '\n', { mode: 0o600 }); }
function canonical(v) {
  if (typeof v === 'bigint') return v.toString();
  if (v && typeof v.toJSON === 'function') return canonical(v.toJSON());
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map(k => [k, canonical(v[k])]));
  return v;
}
async function identity(db, containerName, port) {
  const context = JSON.parse(docker(['context', 'inspect', 'colima-leaders-p00']))[0];
  assert.equal(context.Endpoints.docker.Host, 'unix://' + path.join(safeEnv.HOME, '.colima/leaders-p00/docker.sock'));
  const c = JSON.parse(docker(['inspect', containerName]))[0];
  assert.equal(c.Config.Image, 'mysql:8.4.8'); assert(c.State.Running);
  assert.deepEqual(c.NetworkSettings.Ports['3306/tcp'], [{ HostIp: '127.0.0.1', HostPort: String(port) }]);
  const [s] = await db.$queryRawUnsafe('SELECT DATABASE() AS name, VERSION() AS version, @@server_uuid AS uuid');
  assert.equal(s.name, 'leaders_validation'); assert.equal(s.version, '8.4.8');
  return s;
}
async function fingerprint(db) {
  const tables = await db.$queryRawUnsafe('SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME');
  const result = {};
  for (const { name } of tables) {
    assert.match(name, /^[A-Za-z0-9_]+$/);
    const rows = await db.$queryRawUnsafe('SELECT * FROM `' + name + '`');
    const [definition] = await db.$queryRawUnsafe('SHOW CREATE TABLE `' + name + '`');
    result[name] = { count: rows.length, sha256: sha(rows.map(row => JSON.stringify(canonical(row))).sort().join('\n')), schemaSha256: sha((definition['Create Table'] ?? definition.f1).replace(/ CHARACTER SET utf8mb4 COLLATE (utf8mb4_[a-z0-9_]+)/g, ' COLLATE $1')) };
  }
  return result;
}
async function seed() {
  const bytes = fs.readFileSync(path.join(root, 'docs/catalog-itinerary-db-v1/fixtures/p00-acceptance-contexts.json'));
  const fixture = JSON.parse(bytes); assert(fixture.synthetic && !fixture.productionImportAllowed);
  assert.equal(fixture.contexts.length, 16); assert.equal(fixture.travellerIds.length, 6);
  const secretPath = path.join(root, 'tmp/artifacts/validation-db/employee-password');
  if (!fs.existsSync(secretPath)) fs.writeFileSync(secretPath, crypto.randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });
  const loginPassword = fs.readFileSync(secretPath, 'utf8').trim();
  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = `scrypt$${salt}$${crypto.scryptSync(loginPassword, salt, 64).toString('hex')}`;
  const previous = await source.appSetting.findUnique({ where: { key: 'p00.synthetic.contexts.v1' } });
  if (previous) { assert.equal(previous.payload.sourceSha256, sha(bytes)); console.log('Synthetic bundle already linked; preserving existing rows.'); return; }
  await source.$transaction(async tx => {
    for (const id of fixture.travellerIds) await tx.user.create({ data: { id, name: id } });
    await tx.guide.create({ data: { id: 'TEST_GUIDE_1', nameKo: 'TEST_GUIDE_1', note: 'P00 synthetic; no external auth link' } });
    await tx.employee.create({ data: { id: 'P00_TEST_EMPLOYEE', name: 'P00 TEST', email: 'p00@example.invalid', passwordHash, role: 'ADMIN' } });
    for (const context of ['G01', 'G02', 'G03']) await tx.confirmedTrip.create({ data: { id: `P00_${context}_TRIP`, userId: fixture.travellerIds[0], paxCount: 6, operationNote: 'Synthetic context reference: ' + context } });
    for (const n of ['A', 'B']) await tx.catalogPlace.create({ data: { id: `P00_PLACE_${n}`, code: `P00_TEST_${n}`, name: `P00 TEST ${n}`, placeType: 'OTHER', internalNote: 'synthetic fixture' } });
    await tx.catalogRoute.create({ data: { id: 'P00_ROUTE', code: 'P00_TEST_ROUTE', name: 'P00 synthetic route', fromPlaceId: 'P00_PLACE_A', toPlaceId: 'P00_PLACE_B' } });
    await tx.confirmationDocument.create({ data: { id: 'P00_DOCUMENT', confirmedTripId: 'P00_G01_TRIP', versionNumber: 1, status: 'DRAFT', snapshot: { synthetic: true }, renderAppendixData: { synthetic: true, fixtureContext: 'G01' } } });
    await tx.guideConfirmationDeliveryOutbox.create({ data: { id: 'P00_CONFIRM_OUTBOX', confirmationDocumentId: 'P00_DOCUMENT', authUserId: 'TEST_NON_DELIVERABLE', action: 'PUBLISH', versionNumber: 1, idempotencyKey: 'P00_CONFIRM_OUTBOX' } });
    await tx.guideTripNoteDeliveryOutbox.create({ data: { id: 'P00_NOTE_OUTBOX', noteId: 'P00_TEST_NOTE', confirmedTripId: 'P00_G01_TRIP', authUserId: 'TEST_NON_DELIVERABLE', action: 'UPSERT', idempotencyKey: 'P00_NOTE_OUTBOX' } });
    await tx.appSetting.create({ data: { key: 'p00.synthetic.contexts.v1', payload: { sourceSha256: sha(bytes), fixture, nativeRecords: { travellers: fixture.travellerIds, guide: 'TEST_GUIDE_1', trips: ['P00_G01_TRIP', 'P00_G02_TRIP', 'P00_G03_TRIP'], places: ['P00_PLACE_A', 'P00_PLACE_B'], route: 'P00_ROUTE', document: 'P00_DOCUMENT' }, coverage: fixture.contexts.map(c => ({ id: c.id, state: ['G01', 'G02', 'G03'].includes(c.id) ? 'native participants/trip plus contract envelope; scheduling not implemented' : 'contract envelope only; feature acceptance pending' })) } } });
  });
  save('fixture-link.json', { at: new Date().toISOString(), sourceSha256: sha(bytes), contexts: 16, travellers: 6, guide: 1, trips: 3, gpsEventsStoredInEnvelope: 40, fullAcceptancePassed: false });
  console.log('Linked synthetic native records and 16 contract envelopes; no feature acceptance inferred.');
}
async function backupRestore() {
  const network = JSON.parse(docker(['network', 'inspect', 'leaders-p00-isolation_isolated']))[0]; assert.equal(network.Internal, true);
  const targetContainer = JSON.parse(docker(['inspect', 'leaders-p00-isolation-restore-mysql-1']))[0];
  assert.deepEqual(Object.keys(targetContainer.NetworkSettings.Networks), ['leaders-p00-isolation_isolated']);
  assert(targetContainer.Mounts.some(m => m.Name === 'leaders-p00-isolation_restore_data' && m.Destination === '/var/lib/mysql'));
  const target = JSON.parse(docker(['exec', 'leaders-p00-isolation-api-1', 'node', 'infra/validation-db/inside-isolation.cjs', 'fingerprint']));
  const targetIdentity = target.server;
  if (action === 'backup-restore') assert.equal(Object.keys(target.tables).length, 0, 'Restore target must be empty; never overwrite a previous restore');
  const before = await fingerprint(source);
  const backup = path.join(artifacts, 'synthetic-backup.sql');
  const started = Date.now();
  if (action === 'backup-restore') {
  save('source-before-backup.json', before);
  const fd = fs.openSync(backup, 'wx', 0o600);
  try {
    docker(['exec', 'leaders-p00-validation-mysql-1', 'sh', '-c',
      'export MYSQL_PWD="$(cat /run/secrets/app_password)"; exec mysqldump --user=validation --single-transaction --quick --skip-lock-tables --no-tablespaces --set-gtid-purged=OFF --column-statistics=0 --hex-blob --routines --events --triggers leaders_validation'], { stdio: ['ignore', fd, 'pipe'] });
  } finally { fs.closeSync(fd); }
  docker(['exec', '-i', 'leaders-p00-isolation-restore-mysql-1', 'sh', '-c',
    'export MYSQL_PWD="$(cat /run/secrets/app_password)"; exec mysql --user=validation leaders_validation'], { input: fs.readFileSync(backup) });
  }
  const restored = JSON.parse(docker(['exec', 'leaders-p00-isolation-api-1', 'node', 'infra/validation-db/inside-isolation.cjs', 'fingerprint'])).tables;
  assert.deepEqual(restored, before, 'Restored row content differs');
  assert.deepEqual(await fingerprint(source), before, 'Source changed during backup');
  const sourceId = await identity(source, 'leaders-p00-validation-mysql-1', 13316);
  assert.notEqual(sourceId.uuid, targetIdentity.uuid);
  save('restore-results.json', { at: new Date().toISOString(), tableCount: Object.keys(before).length, migrationRows: before._prisma_migrations.count, backupBytes: fs.statSync(backup).size, backupSha256: sha(fs.readFileSync(backup)), verificationMs: Date.now() - started, resumedAfterImport: action === 'verify-restore', schemaNormalization: 'Remove redundant CHARACTER SET utf8mb4 before utf8mb4 collation only', distinctServerUuids: true, distinctVolumes: true, allRowHashesEqual: true, allSchemaHashesEqual: true, sourceUnchanged: true, tables: before });
  console.log('Backup restored to a distinct local server/volume; all table counts and row hashes match.');
}
async function apiCheck() {
  const network = JSON.parse(docker(['network', 'inspect', 'leaders-p00-isolation_isolated']))[0]; assert.equal(network.Internal, true);
  for (const name of ['leaders-p00-isolation-api-1', 'leaders-p00-isolation-restore-mysql-1']) {
    const c = JSON.parse(docker(['inspect', name]))[0];
    assert.deepEqual(Object.keys(c.NetworkSettings.Networks), ['leaders-p00-isolation_isolated']);
    assert(Object.values(c.NetworkSettings.Ports || {}).every(value => value === null));
  }
  const result = JSON.parse(docker(['exec', 'leaders-p00-isolation-api-1', 'node', 'infra/validation-db/inside-isolation.cjs', 'api-check']));
  assert.equal((await source.catalogPlace.findUniqueOrThrow({ where: { id: 'P00_PLACE_A' } })).internalNote, 'synthetic fixture');
  save('api-results.json', { ...result, sourceUnchanged: true, internalNetworkOnly: true, noHostPortsPublished: true });
  console.log('Authenticated API read/write reaches restore only; external TCP/HTTPS blocked; both outboxes untouched after 35 seconds.');
}

async function main() {
  await identity(source, 'leaders-p00-validation-mysql-1', 13316);
  await ({ seed, 'backup-restore': backupRestore, 'verify-restore': backupRestore, 'api-check': apiCheck }[action])();
}
main().catch(e => { console.error(String(e.message).replaceAll(password, '[REDACTED]')); process.exitCode = 1; }).finally(() => source.$disconnect());
