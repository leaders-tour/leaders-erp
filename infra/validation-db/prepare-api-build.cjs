// Generate a clean allowlisted context. Never send the repository root to Docker.
const fs = require('node:fs'), path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '../..');
const authPath = path.join(root, 'tmp/artifacts/validation-db/auth-secret');
if (!fs.existsSync(authPath)) fs.writeFileSync(authPath, crypto.randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });
const context = path.join(root, 'tmp/artifacts/p00-d/build-context');
fs.rmSync(context, { recursive: true, force: true });
fs.mkdirSync(context, { recursive: true, mode: 0o700 });
for (const relative of ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'tsconfig.base.json',
  'apps/api/package.json', 'apps/api/tsconfig.json', 'infra/prisma/package.json', 'infra/prisma/prisma/schema.prisma',
  'infra/validation-db/api-bootstrap.cjs', 'infra/validation-db/api.Dockerfile', 'infra/validation-db/inside-isolation.cjs']) {
  const target = path.join(context, relative); fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join(root, relative), target);
}
for (const relative of ['apps/api/src', 'packages/domain', 'packages/validation']) {
  fs.cpSync(path.join(root, relative), path.join(context, relative), { recursive: true,
    filter: source => !['node_modules', 'dist', '.DS_Store'].includes(path.basename(source)) && !path.basename(source).startsWith('.env') });
}
console.log('Prepared allowlisted API context without environment files or secret directories.');
