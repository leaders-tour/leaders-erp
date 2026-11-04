const fs=require('node:fs');const path=require('node:path');const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..');
if(process.env.P04_SCREEN_PREVIEW!=='enabled'||process.env.P02_TEST_DATABASE!=='leaders_validation_p04_preview')throw Error('Fixed local preview required');
const password=fs.readFileSync(path.join(root,'tmp/artifacts/validation-db/app-password'),'utf8').trim();
if(!/^[a-f0-9]{64}$/.test(password))throw Error('Invalid local password');
const url=`mysql://validation:${password}@127.0.0.1:13316/leaders_validation_p04_preview`;
const result=spawnSync('pnpm',['--filter','@tour/prisma','db:deploy'],{cwd:root,env:{...process.env,DATABASE_URL:url},stdio:'inherit'});if(result.error)throw result.error;process.exit(result.status??1);
