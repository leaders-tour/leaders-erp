const fs = require('node:fs');
const { spawn } = require('node:child_process');
const password = fs.readFileSync('/run/secrets/app_password', 'utf8').trim();
const auth = fs.readFileSync('/run/secrets/auth_secret', 'utf8').trim();
if (!/^[a-f0-9]{64}$/.test(password) || !/^[a-f0-9]{64}$/.test(auth)) throw new Error('Invalid local secrets');
const env = {
  PATH: process.env.PATH, HOME: '/tmp', NODE_ENV: 'test', API_VALIDATION_MODE: '1',
  DATABASE_URL: `mysql://validation:${password}@restore-mysql:3306/leaders_validation`,
  AUTH_ACCESS_TOKEN_SECRET: auth, API_PORT: '4000',
};
const child = spawn('pnpm', ['--filter', '@tour/api', 'exec', 'tsx', 'src/index.ts'], { env, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('exit', code => process.exit(code ?? 1));
