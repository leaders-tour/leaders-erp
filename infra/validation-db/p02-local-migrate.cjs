// Retained local rehearsal only, with a fixed Docker/host/database preflight and stripped environment.
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..'),env=Object.fromEntries(['PATH','HOME','TMPDIR'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]));
if(spawnSync(process.execPath,[path.join(__dirname,'run.cjs'),'inspect'],{env,stdio:'pipe'}).status!==0)throw Error('Fixed local preflight failed');
const inspection=JSON.parse(fs.readFileSync(path.join(root,'tmp/artifacts/validation-db/migration-inspection.json'),'utf8'));
if(inspection.pending.length||inspection.unresolvedFailures.length||inspection.checksumMismatches.length)throw Error('Local schema not clean');
const password=fs.readFileSync(path.join(root,'tmp/artifacts/validation-db/app-password'),'utf8').trim();if(!/^[a-f0-9]{64}$/.test(password))throw Error('Invalid local password');
env.DATABASE_URL=`mysql://validation:${password}@127.0.0.1:13316/leaders_validation`;env.P02_LOCAL_MIGRATION='leaders_validation';
const result=spawnSync('pnpm',['--filter','@tour/api','exec','tsx',path.join(__dirname,'p02-local-migrate.mts')],{cwd:root,env,encoding:'utf8',maxBuffer:16*1024*1024});
process.stdout.write((result.stdout||'').replaceAll(password,'[REDACTED]'));process.stderr.write((result.stderr||'').replaceAll(password,'[REDACTED]'));process.exitCode=result.status??1;
