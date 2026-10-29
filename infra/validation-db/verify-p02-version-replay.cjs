// Replay the full active chain in a disposable database on the verified local server.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '../..');
const env = Object.fromEntries(['PATH', 'HOME', 'TMPDIR'].filter(k => process.env[k]).map(k => [k, process.env[k]]));
if (spawnSync(process.execPath, [path.join(__dirname, 'run.cjs'), 'inspect'], { env, stdio: 'pipe' }).status !== 0) throw Error('Local preflight failed');
const password = fs.readFileSync(path.join(root, 'tmp/artifacts/validation-db/app-password'), 'utf8').trim();
if (!/^[a-f0-9]{64}$/.test(password)) throw Error('Invalid local password');
const expectedMigrations = fs.readdirSync(path.join(root, 'infra/prisma/prisma/migrations'))
  .filter(name => fs.existsSync(path.join(root, 'infra/prisma/prisma/migrations', name, 'migration.sql'))).length;
const expectedTables = JSON.parse(fs.readFileSync(path.join(root, 'tmp/artifacts/validation-db/server-identity.json'), 'utf8')).tableCount;
const withPlacements = fs.existsSync(path.join(root, 'infra/prisma/prisma/migrations/20261029030000_catalog_version_placements/migration.sql'));
const expectedTriggers = withPlacements ? 12 : 4;
const expectedChecks = withPlacements ? 11 : 4;
const database = 'leaders_validation_p021_replay';
env.DATABASE_URL = `mysql://validation:${password}@127.0.0.1:13316/${database}`;
const { PrismaClient } = createRequire(path.join(root, 'infra/prisma/package.json'))('@prisma/client');
const db = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
function localRoot(sql) {
  const result = spawnSync('docker', ['--context', 'colima-leaders-p00', 'exec', '-i', 'leaders-p00-validation-mysql-1',
    'sh', '-c', 'MYSQL_PWD="$(cat /run/secrets/root_password)" mysql -uroot --batch --skip-column-names'],
    { env, input: sql, encoding: 'utf8' });
  if (result.status !== 0) throw Error('Disposable local database command failed');
  return result.stdout.trim();
}
let created = false;
async function main() {
  if (localRoot(`SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME='${database}'`)) throw Error('Replay database already exists; refusing reuse');
  localRoot(`CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; GRANT ALL ON \`${database}\`.* TO 'validation'@'%';`);
  created = true;
  const result = spawnSync('pnpm', ['--filter', '@tour/prisma', 'db:deploy'], { cwd: root, env, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  fs.writeFileSync(path.join(root, 'tmp/artifacts/validation-db/p021-replay.log'), ((result.stdout || '') + (result.stderr || '')).replaceAll(password, '[REDACTED]'), { mode: 0o600 });
  if (result.status !== 0) throw Error('Replay failed; sanitized log saved in validation artifacts');
  const [history] = await db.$queryRaw`SELECT COUNT(*) AS total, SUM(finished_at IS NOT NULL AND rolled_back_at IS NULL) AS applied, SUM(finished_at IS NULL AND rolled_back_at IS NULL) AS failed FROM _prisma_migrations`;
  const [tables] = await db.$queryRaw`SELECT COUNT(*) AS total FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()`;
  const [triggers] = await db.$queryRaw`SELECT COUNT(*) AS total FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE() AND EVENT_OBJECT_TABLE IN ('CatalogContentVersion','CatalogSourceLifecycleEvent','CatalogPlacementIdentity','CatalogVersionPlacement','CatalogPlacementField')`;
  const [checks] = await db.$queryRaw`SELECT COUNT(*) AS total FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND TABLE_NAME IN ('CatalogContentSource','CatalogContentVersion','CatalogSourceLifecycleEvent','CatalogPlacementIdentity','CatalogVersionPlacement','CatalogPlacementField') AND CONSTRAINT_TYPE='CHECK'`;
  if (Number(history.applied) !== expectedMigrations || Number(history.failed) !== 0 || Number(tables.total) !== expectedTables || Number(triggers.total) !== expectedTriggers || Number(checks.total) !== expectedChecks) throw Error('Replay counts do not match expected schema');
  console.log(`PASS: fresh local replay ${expectedMigrations}/${expectedMigrations} migrations; ${expectedTables} tables; ${expectedTriggers} immutable/seal triggers; ${expectedChecks} checks; no unresolved failures.`);
}
main().catch(error => { console.error(error.message.replaceAll(password, '[REDACTED]')); process.exitCode = 1; }).finally(async () => {
  await db.$disconnect();
  if (created) {
    localRoot(`REVOKE ALL PRIVILEGES ON \`${database}\`.* FROM 'validation'@'%'; DROP DATABASE \`${database}\`;`);
    console.log('Disposable replay database and its grants removed.');
  }
});
