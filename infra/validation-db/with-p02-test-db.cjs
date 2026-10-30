// Entire persistent/concurrent suites use a disposable database, never the retained validation data.
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..');
const suites={'p04-preview':'verify-p04.mts','p04-live':'verify-p04.mts',p04:'verify-p04.mts',p03:'verify-p03.mts',runtime:'verify-p02-runtime.mts',all:'verify-p02-complete.mts'};
const suite=process.argv[2]??'runtime';if(!suites[suite])throw Error('Unsupported P02 suite');
const env=Object.fromEntries(['PATH','HOME','TMPDIR'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]));
if(spawnSync(process.execPath,[path.join(__dirname,'run.cjs'),'inspect'],{env,stdio:'pipe'}).status!==0)throw Error('Local preflight failed');
const inspection=JSON.parse(fs.readFileSync(path.join(root,'tmp/artifacts/validation-db/migration-inspection.json'),'utf8'));
if(inspection.pending.length||inspection.unresolvedFailures.length||inspection.checksumMismatches.length)throw Error('Retained validation schema must be clean first');
const password=fs.readFileSync(path.join(root,'tmp/artifacts/validation-db/app-password'),'utf8').trim();if(!/^[a-f0-9]{64}$/.test(password))throw Error('Bad local password');
const database=suite==='p04-preview'?'leaders_validation_p04_preview':'leaders_validation_p02_test';
if(suite==='p04-preview')env.P04_SCREEN_PREVIEW='enabled';
if(['p04-preview','p04-live'].includes(suite))env.P04_LIVE_SNAPSHOT='enabled';
function sql(input){const result=spawnSync('docker',['--context','colima-leaders-p00','exec','-i','leaders-p00-validation-mysql-1','sh','-c','MYSQL_PWD="$(cat /run/secrets/root_password)" mysql -uroot --batch --skip-column-names'],{env,input,encoding:'utf8'});if(result.status!==0)throw Error('Disposable database command failed');return result.stdout.trim();}
let created=false;
try{
 if(sql(`SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME='${database}'`))throw Error('Test DB exists; refusing overwrite');
 sql(`CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; GRANT ALL ON \`${database}\`.* TO 'validation'@'%';`);created=true;
 env.DATABASE_URL=`mysql://validation:${password}@127.0.0.1:13316/${database}`;env.P02_TEST_DATABASE=database;
 const replay=spawnSync('pnpm',['--filter','@tour/prisma','db:deploy'],{cwd:root,env,encoding:'utf8',maxBuffer:16*1024*1024});
 fs.writeFileSync(path.join(root,'tmp/artifacts/validation-db/p02-test-replay.log'),((replay.stdout||'')+(replay.stderr||'')).replaceAll(password,'[REDACTED]'),{mode:0o600});
 if(replay.status!==0)throw Error('Disposable replay failed; see sanitized artifact');
 const run=spawnSync('pnpm',['--filter','@tour/api','exec','tsx',path.join(root,'infra/validation-db',suites[suite])],{cwd:root,env,encoding:'utf8',maxBuffer:16*1024*1024,...(suite==='p04-preview'?{stdio:'inherit'}:{})});
 process.stdout.write((run.stdout||'').replaceAll(password,'[REDACTED]'));process.stderr.write((run.stderr||'').replaceAll(password,'[REDACTED]'));process.exitCode=run.status??1;
}catch(error){console.error(error.message.replaceAll(password,'[REDACTED]'));process.exitCode=1;}finally{if(created){sql(`REVOKE ALL PRIVILEGES ON \`${database}\`.* FROM 'validation'@'%'; DROP DATABASE \`${database}\`;`);console.log('P02 disposable DB and grants removed.');}}
