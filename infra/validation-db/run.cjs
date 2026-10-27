#!/usr/bin/env node
// Local validation only. Never load the application's production environment.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');

const root = path.resolve(__dirname, '../..');
const artifacts = path.join(root, 'tmp/artifacts/validation-db');
const action = process.argv[2];
const commands = {
  deploy: ['--filter', '@tour/prisma', 'db:deploy'],
  status: ['--filter', '@tour/prisma', 'exec', 'prisma', 'migrate', 'status'],
  diff: ['--filter', '@tour/prisma', 'exec', 'prisma', 'migrate', 'diff',
    '--from-schema-datasource', 'prisma/schema.prisma',
    '--to-schema-datamodel', 'prisma/schema.prisma', '--script', '--exit-code'],
};
if (process.argv.length !== 3 || !['inspect', ...Object.keys(commands)].includes(action)) {
  console.error('Usage: node infra/validation-db/run.cjs inspect|deploy|status|diff');
  process.exit(1);
}

const password = fs.readFileSync(path.join(artifacts, 'app-password'), 'utf8').trim();
if (!/^[a-f0-9]{64}$/.test(password)) throw new Error('Expected local generated password');
const url = new URL('mysql://validation@127.0.0.1:13316/leaders_validation');
url.password = password;
const env = Object.fromEntries(['PATH', 'HOME', 'TMPDIR', 'LANG', 'LC_ALL']
  .filter(key => process.env[key]).map(key => [key, process.env[key]]));
env.DATABASE_URL = url.toString();
const redact = text => text.replaceAll(password, '[REDACTED]');
const write = (name, value) => fs.writeFileSync(path.join(artifacts, name),
  JSON.stringify(value, (_, v) => typeof v === 'bigint' ? v.toString() : v, 2) + '\n', { mode: 0o600 });
const localRequire = createRequire(path.join(root, 'infra/prisma/package.json'));
const { PrismaClient } = localRequire('@prisma/client');
const db = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });

async function main() {
  // Validate Docker's local socket and exact port mapping before opening MySQL.
  const context = spawnSync('docker', ['context', 'inspect', 'colima-leaders-p00'], { env, encoding: 'utf8' });
  if (context.status !== 0) throw new Error('Validation Docker context unavailable');
  const endpoint = JSON.parse(context.stdout)[0]?.Endpoints?.docker?.Host;
  const expectedSocket = 'unix://' + path.join(env.HOME, '.colima/leaders-p00/docker.sock');
  if (endpoint !== expectedSocket) throw new Error('Unexpected Docker context endpoint');
  const inspect = spawnSync('docker', ['--context', 'colima-leaders-p00', 'inspect',
    'leaders-p00-validation-mysql-1'], { env, encoding: 'utf8' });
  if (inspect.status !== 0) throw new Error('Validation MySQL container unavailable');
  const container = JSON.parse(inspect.stdout)[0];
  const bindings = container.NetworkSettings?.Ports?.['3306/tcp'];
  if (!container.State.Running || container.Config.Image !== 'mysql:8.4.8' ||
      bindings?.length !== 1 || bindings[0].HostIp !== '127.0.0.1' || bindings[0].HostPort !== '13316') {
    throw new Error('Unexpected validation container/version/port binding');
  }
  const [server] = await db.$queryRawUnsafe('SELECT VERSION() AS version, DATABASE() AS databaseName, @@server_uuid AS serverUuid, @@sql_mode AS sqlMode, @@lower_case_table_names AS lowerCaseTableNames, @@collation_server AS collation, @@time_zone AS timeZone');
  if (server.version !== '8.4.8' || server.databaseName !== 'leaders_validation') {
    throw new Error('Unexpected validation database identity');
  }
  console.log('Verified local MySQL 8.4.8 at 127.0.0.1:13316/leaders_validation');
  const tables = await db.$queryRawUnsafe('SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()');
  write('server-identity.json', { checkedAt: new Date().toISOString(), ...server, containerId: container.Id, tableCount: tables.length });
  if (action === 'inspect') {
    const history = tables.some(t => t.name === '_prisma_migrations')
      ? await db.$queryRawUnsafe('SELECT migration_name,checksum,finished_at,rolled_back_at,logs FROM _prisma_migrations ORDER BY started_at') : [];
    const dir = path.join(root, 'infra/prisma/prisma/migrations');
    const names = fs.readdirSync(dir).filter(n => fs.existsSync(path.join(dir, n, 'migration.sql'))).sort();
    const complete = history.filter(r => r.finished_at && !r.rolled_back_at);
    const unresolved = history.filter(r => !r.finished_at && !r.rolled_back_at);
    const mismatches = complete.filter(r => !names.includes(r.migration_name) ||
      crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, r.migration_name, 'migration.sql'))).digest('hex') !== r.checksum).map(r => r.migration_name);
    const evidence = { checkedAt: new Date().toISOString(), server, localMigrationCount: names.length,
      tableCount: tables.length, completedCount: complete.length, checksumMismatches: mismatches,
      unresolvedFailures: unresolved, pending: names.filter(n => !complete.some(r => r.migration_name === n)), history };
    write('migration-inspection.json', evidence);
    console.log(JSON.stringify({ tableCount: tables.length, completed: complete.length,
      unresolved: unresolved.map(r => ({ name: r.migration_name, logs: r.logs })), checksumMismatches: mismatches, pendingCount: evidence.pending.length }, null, 2));
    return;
  }
  if (action === 'deploy' && tables.some(t => t.name === '_prisma_migrations')) {
    const failed = await db.$queryRawUnsafe('SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL');
    if (failed.length) throw new Error('Unresolved local migration failure; inspect before retrying');
  }
  await db.$disconnect();
  const result = spawnSync('pnpm', commands[action], { cwd: root, env, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  const output = redact((result.stdout || '') + (result.stderr || ''));
  fs.writeFileSync(path.join(artifacts, `${action}.log`), output, { mode: 0o600 });
  process.stdout.write(output);
  write(`${action}-result.json`, { finishedAt: new Date().toISOString(), exitCode: result.status,
    signal: result.signal, spawnError: result.error?.code || null, target: '127.0.0.1:13316/leaders_validation' });
  process.exitCode = result.status ?? 1;
}
main().catch(error => { console.error(redact(error.message)); process.exitCode = 1; })
  .finally(() => db.$disconnect());
