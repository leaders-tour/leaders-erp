// Targeted recovery of local P3018/1419. No production environment is loaded.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '../..');
const env = Object.fromEntries(['PATH', 'HOME', 'TMPDIR'].filter(k => process.env[k]).map(k => [k, process.env[k]]));
if (spawnSync(process.execPath, [path.join(__dirname, 'run.cjs'), 'inspect'], { env, stdio: 'pipe' }).status !== 0) throw Error('Local preflight failed');
const password = fs.readFileSync(path.join(root, 'tmp/artifacts/validation-db/app-password'), 'utf8').trim();
if (!/^[a-f0-9]{64}$/.test(password)) throw Error('Invalid local password');
env.DATABASE_URL = `mysql://validation:${password}@127.0.0.1:13316/leaders_validation`;
const { PrismaClient } = createRequire(path.join(root, 'infra/prisma/package.json'))('@prisma/client');
const db = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
const name = '20261029003000_catalog_content_versions';
async function main() {
  const failed = await db.$queryRaw`SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL`;
  if (failed.length !== 1 || failed[0].migration_name !== name) throw Error('Expected exact local failure');
  const checks = await db.$queryRaw`SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND TABLE_NAME IN ('CatalogContentSource','CatalogContentVersion','CatalogSourceLifecycleEvent') AND CONSTRAINT_TYPE='CHECK'`;
  if (checks.length !== 4) throw Error('Expected all 4 pre-trigger checks to be applied');
  const fks = await db.$queryRaw`SELECT CONSTRAINT_NAME FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND TABLE_NAME IN ('CatalogContentSource','CatalogContentVersion','CatalogSourceLifecycleEvent')`;
  if (fks.length !== 10) throw Error('Expected all 10 pre-trigger foreign keys to be applied');
  const configured = spawnSync('docker', ['--context', 'colima-leaders-p00', 'exec', 'leaders-p00-validation-mysql-1',
    'sh', '-c', 'MYSQL_PWD="$(cat /run/secrets/root_password)" mysql -uroot -e "SET GLOBAL log_bin_trust_function_creators=1"'], { env, stdio: 'pipe' });
  if (configured.status !== 0) throw Error('Local trigger setting failed');
  const sql = fs.readFileSync(path.join(root, 'infra/prisma/prisma/migrations', name, 'migration.sql'), 'utf8');
  for (const statement of sql.match(/CREATE TRIGGER[^;]+;/g) ?? []) {
    const trigger = statement.match(/CREATE TRIGGER `([^`]+)`/)[1];
    const existing = await db.$queryRaw`SELECT TRIGGER_NAME FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE() AND TRIGGER_NAME=${trigger}`;
    if (!existing.length) {
      // CREATE TRIGGER is unsupported by MySQL's prepared-statement protocol.
      const applied = spawnSync('docker', ['--context', 'colima-leaders-p00', 'exec', '-i', 'leaders-p00-validation-mysql-1',
        'sh', '-c', 'MYSQL_PWD="$(cat /run/secrets/app_password)" mysql -uvalidation leaders_validation'],
        { env, input: statement, stdio: ['pipe', 'pipe', 'pipe'] });
      if (applied.status !== 0) throw Error('Local trigger creation failed');
    }
  }
  const triggers = await db.$queryRaw`SELECT TRIGGER_NAME FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA=DATABASE() AND EVENT_OBJECT_TABLE IN ('CatalogContentVersion','CatalogSourceLifecycleEvent')`;
  if (triggers.length !== 4) throw Error('Expected 4 immutability triggers');
  const resolved = spawnSync('pnpm', ['--filter', '@tour/prisma', 'exec', 'prisma', 'migrate', 'resolve', '--applied', name], { cwd: root, env, stdio: 'pipe' });
  if (resolved.status !== 0) throw Error('Local resolve failed');
  console.log('Recovered local P3018/1419: 4 checks, 10 FKs, 4 triggers verified; missing SQL completed; migration resolved applied.');
}
main().catch(error => { console.error(error.message.replaceAll(password, '[REDACTED]')); process.exitCode = 1; }).finally(() => db.$disconnect());
