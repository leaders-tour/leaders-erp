// Fixed local target, real service/repository, synthetic rows always rolled back.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { typeDefs } from '../../apps/api/src/schema/index';
import { CatalogService } from '../../apps/api/src/modules/catalog/catalog.service';
import type { CatalogElementUpdateInput } from '../../packages/validation/src/catalog.schema';
const root = path.resolve(import.meta.dirname, '../..');
const safeEnv = Object.fromEntries(['PATH', 'HOME', 'TMPDIR'].filter(k => process.env[k]).map(k => [k, process.env[k]!]));
assert.equal(spawnSync(process.execPath, [path.join(root, 'infra/validation-db/run.cjs'), 'inspect'], { env: safeEnv, stdio: 'pipe' }).status, 0, 'Local DB preflight failed');
const { PrismaClient } = createRequire(path.join(root, 'infra/prisma/package.json'))('@prisma/client');
const secret = fs.readFileSync(path.join(root, 'tmp/artifacts/validation-db/app-password'), 'utf8').trim();
assert.match(secret, /^[a-f0-9]{64}$/);
const db = new PrismaClient({ datasources: { db: { url: `mysql://validation:${secret}@127.0.0.1:13316/leaders_validation` } } });
const { buildSchema, parse, getVariableValues } = createRequire(path.join(root, 'apps/api/package.json'))('graphql');
const schema = buildSchema(typeDefs.join('\n'));
const variables = parse('query Check($input: CatalogElementUpdateInput!) { __typename }').definitions[0].variableDefinitions;
assert.equal(getVariableValues(schema, variables, { input: { customerText: 'wording' } }).errors, undefined);
assert.ok(getVariableValues(schema, variables, { input: { lifecycleStatus: 'ACTIVE' } }).errors?.length);
console.log('PASS: GraphQL accepts wording and rejects lifecycleStatus in ordinary update input');
const id = randomUUID();
const rollback = new Error('ROLLBACK_P01');
const cases: string[] = [];
try {
  await db.$transaction(async (tx: any) => {
    const service = new CatalogService(tx);
    await tx.catalogElement.create({ data: { id, code: 'P01-' + id, name: 'Synthetic P01', kind: 'MEAL', version: 1, lifecycleStatus: 'PENDING_REVIEW', durationText: '30 min', costRuleText: 'original', customerText: 'old' } });
    const updated = await service.updateElement(id, { customerText: 'new' });
    assert.equal(updated.customerText, 'new'); assert.equal(updated.durationText, '30 min');
    assert.equal(updated.costRuleText, 'original'); assert.equal(updated.lifecycleStatus, 'PENDING_REVIEW');
    assert.equal(updated.version, 2); cases.push('Text-only service edit preserves internal fields and review state');
    await service.updateElement(id, { customerText: '' });
    assert.equal((await tx.catalogElement.findUniqueOrThrow({ where: { id } })).customerText, '');
    cases.push('Empty text clears customer wording');
    for (const lifecycleStatus of ['ACTIVE', 'DRAFT', 'PENDING_REVIEW', null]) {
      await assert.rejects(service.updateElement(id, { name: 'must not save', lifecycleStatus } as unknown as CatalogElementUpdateInput));
    }
    const unchanged = await tx.catalogElement.findUniqueOrThrow({ where: { id } });
    assert.equal(unchanged.name, 'Synthetic P01'); assert.equal(unchanged.version, 3);
    assert.equal(unchanged.lifecycleStatus, 'PENDING_REVIEW');
    assert.equal(await tx.catalogChangeLog.count({ where: { targetId: id } }), 2);
    cases.push('Forged review transitions reject before any write or log');
    await tx.catalogElement.update({ where: { id }, data: { lifecycleStatus: 'ACTIVE' } });
    await service.updateElement(id, { durationText: '45 min', name: 'ordinary staff edit' });
    const normal = await tx.catalogElement.findUniqueOrThrow({ where: { id } });
    assert.equal(normal.lifecycleStatus, 'ACTIVE'); assert.equal(normal.durationText, '45 min'); assert.equal(normal.customerText, '');
    cases.push('Ordinary edits need no new approval and preserve customer wording');
    throw rollback;
  });
} catch (error) { if (error !== rollback) throw error; }
finally { await db.$disconnect(); }
const verify = new PrismaClient({ datasources: { db: { url: `mysql://validation:${secret}@127.0.0.1:13316/leaders_validation` } } });
try { assert.equal(await verify.catalogElement.count({ where: { id } }), 0); assert.equal(await verify.catalogChangeLog.count({ where: { targetId: id } }), 0); }
finally { await verify.$disconnect(); }
console.log(JSON.stringify({ cases, fixtureRolledBack: true, productionAccess: false }, null, 2));
