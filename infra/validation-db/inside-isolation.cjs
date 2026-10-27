// Invoked with docker exec only; neither MySQL nor HTTP is published to the host.
const fs = require('node:fs'), crypto = require('node:crypto'), assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { PrismaClient } = createRequire('/app/infra/prisma/package.json')('@prisma/client');
const password = fs.readFileSync('/run/secrets/app_password', 'utf8').trim();
const db = new PrismaClient({ datasources: { db: { url: `mysql://validation:${password}@restore-mysql:3306/leaders_validation` } } });
function canonical(v) {
  if (typeof v === 'bigint') return v.toString();
  if (v && typeof v.toJSON === 'function') return canonical(v.toJSON());
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map(k => [k, canonical(v[k])]));
  return v;
}
async function main() {
  const [server] = await db.$queryRawUnsafe('SELECT DATABASE() AS name, VERSION() AS version, @@server_uuid AS uuid');
  assert.equal(server.name, 'leaders_validation'); assert.equal(server.version, '8.4.8');
  if (process.argv[2] === 'fingerprint') {
    const tables = await db.$queryRawUnsafe('SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME');
    const result = {};
    for (const { name } of tables) {
      assert.match(name, /^[A-Za-z0-9_]+$/);
      const rows = await db.$queryRawUnsafe('SELECT * FROM `' + name + '`');
      const [definition] = await db.$queryRawUnsafe('SHOW CREATE TABLE `' + name + '`');
      result[name] = { count: rows.length, sha256: crypto.createHash('sha256').update(rows.map(row => JSON.stringify(canonical(row))).sort().join('\n')).digest('hex'), schemaSha256: crypto.createHash('sha256').update((definition['Create Table'] ?? definition.f1).replace(/ CHARACTER SET utf8mb4 COLLATE (utf8mb4_[a-z0-9_]+)/g, ' COLLATE $1')).digest('hex') };
    }
    console.log(JSON.stringify({ server, tables: result })); return;
  }
  assert.equal(process.argv[2], 'api-check');
  const graphql = async (query, variables = {}, token) => {
    const response = await fetch('http://127.0.0.1:4000/graphql', { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify({ query, variables }) });
    return response.json();
  };
  assert.equal((await fetch('http://127.0.0.1:4000/health')).status, 200);
  assert((await graphql('{ catalogPlaces { id } }')).errors?.length);
  const login = await graphql('mutation($input: LoginInput!) { login(input:$input) { accessToken employee { id } } }', { input: { email: 'p00@example.invalid', password: fs.readFileSync('/run/secrets/employee_password', 'utf8').trim() } });
  assert(!login.errors, JSON.stringify(login.errors)); assert.equal(login.data.login.employee.id, 'P00_TEST_EMPLOYEE');
  const token = login.data.login.accessToken;
  const query = await graphql('{ me { id } catalogPlaces { id internalNote } }', {}, token);
  assert(!query.errors, JSON.stringify(query.errors)); assert(query.data.catalogPlaces.some(p => p.id === 'P00_PLACE_A'));
  const mutation = await graphql('mutation { updateCatalogPlace(id:"P00_PLACE_A", input:{internalNote:"P00_RESTORE_API_EDIT"}) { id internalNote } }', {}, token);
  assert(!mutation.errors, JSON.stringify(mutation.errors));
  assert.equal((await db.catalogPlace.findUniqueOrThrow({ where: { id: 'P00_PLACE_A' } })).internalNote, 'P00_RESTORE_API_EDIT');
  const outboxes = async () => {
    const rows = [await db.guideConfirmationDeliveryOutbox.findUniqueOrThrow({ where: { id: 'P00_CONFIRM_OUTBOX' } }), await db.guideTripNoteDeliveryOutbox.findUniqueOrThrow({ where: { id: 'P00_NOTE_OUTBOX' } })];
    for (const row of rows) { assert.equal(row.status, 'PENDING'); assert.equal(row.attempts, 0); assert.equal(row.processedAt, null); }
  };
  await outboxes(); await new Promise(r => setTimeout(r, 35000)); await outboxes();
  const tcpBlocked = await new Promise(resolve => {
    const socket = require('node:net').connect({ host: '1.1.1.1', port: 443 });
    socket.setTimeout(2000); socket.on('connect', () => { socket.destroy(); resolve(false); });
    socket.on('error', () => resolve(true)); socket.on('timeout', () => { socket.destroy(); resolve(true); });
  });
  assert(tcpBlocked, 'Unexpected external TCP access');
  let httpsBlocked = false;
  try { await fetch('https://example.com', { signal: AbortSignal.timeout(3000) }); } catch { httpsBlocked = true; }
  assert(httpsBlocked, 'Unexpected external HTTPS access');
  let checkedProcesses = 0;
  for (const pid of fs.readdirSync('/proc').filter(x => /^\d+$/.test(x))) {
    try {
      const entries = fs.readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0');
      if (!entries.includes('API_VALIDATION_MODE=1')) continue;
      assert(!entries.some(x => /^(AWS_|S3_|SUPABASE_|GOOGLE_|OPENAI_)/.test(x)));
      assert(entries.some(x => x.startsWith('DATABASE_URL=') && x.includes('@restore-mysql:3306/leaders_validation')));
      checkedProcesses++;
    } catch (e) { if (e.code !== 'ENOENT' && e.code !== 'EACCES' && e.code !== 'ESRCH') throw e; }
  }
  assert(checkedProcesses > 0);
  console.log(JSON.stringify({ at: new Date().toISOString(), health: true, unauthenticatedDenied: true, syntheticLoginAndRead: true, mutationPersisted: true, pendingOutboxesUntouchedFor35Seconds: true, tcpBlocked, httpsBlocked, apiProcessesWithoutExternalCredentials: checkedProcesses }));
}
main().catch(e => { console.error(String(e.message).replaceAll(password, '[REDACTED]')); process.exitCode = 1; }).finally(() => db.$disconnect());
