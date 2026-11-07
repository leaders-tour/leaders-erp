// Run only against the dedicated local MySQL container, with disposable schema names.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {createHash} = require('node:crypto');
const {spawnSync} = require('node:child_process');
const root = path.resolve(__dirname, '../..');
const artifacts = path.join(root, 'tmp/artifacts/validation-db');
const source = 'leaders_validation';
const upgrade = 'leaders_validation_p12_upgrade';
const restore = 'leaders_validation_p12_restore';
const targets = [upgrade, restore];
const container = 'leaders-p00-validation-mysql-1';
const env = Object.fromEntries(['PATH','HOME','TMPDIR','LANG','LC_ALL'].filter(key => process.env[key]).map(key => [key,process.env[key]]));
const password = fs.readFileSync(path.join(artifacts,'app-password'),'utf8').trim();
assert.match(password,/^[a-f0-9]{64}$/);

function run(command,args,options={}){
 const result=spawnSync(command,args,{cwd:root,env,encoding:'utf8',maxBuffer:32*1024*1024,...options});
 if(result.status!==0&&options.stdio?.[0]>=0)throw Error(`Local restore failed: ${result.stderr?.match(/ERROR \d+ \(\w+\) at line \d+/)?.[0]??'see MySQL status'}`);
 if(result.status!==0)throw Error(`${command} ${args[0]} failed (${result.status}): ${(result.stderr||result.error?.message||'').replaceAll(password,'[REDACTED]').slice(-4000)}`);
 return result.stdout?.trim();
}
function mysql(statement,database){
 return run('docker',['--context','colima-leaders-p00','exec','-i',container,'sh','-c',
  'MYSQL_PWD="$(cat /run/secrets/root_password)" exec mysql -uroot --batch --skip-column-names "$@"','p12',...(database?[database]:[])],{input:statement});
}
function backup(database,output,tables=[]){
 const fd=fs.openSync(output,'wx',0o600);
 try{
  run('docker',['--context','colima-leaders-p00','exec',container,'sh','-c',
   'MYSQL_PWD="$(cat /run/secrets/root_password)" exec mysqldump -uroot --single-transaction --quick --skip-lock-tables --no-tablespaces --set-gtid-purged=OFF --hex-blob --order-by-primary --skip-dump-date "$@"',
   'p12',...(tables.length?['--no-create-info','--skip-triggers']:['--routines','--events','--triggers']),database,...tables],{stdio:['ignore',fd,'pipe']});
 }finally{fs.closeSync(fd);}
}
function restoreDump(database,file){
 const fd=fs.openSync(file,'r');
 try{
  run('docker',['--context','colima-leaders-p00','exec','-i',container,'sh','-c',
   'MYSQL_PWD="$(cat /run/secrets/root_password)" exec mysql --binary-mode --comments -uroot "$1"','p12',database],{stdio:[fd,'pipe','pipe']});
 }finally{fs.closeSync(fd);}
}
function databaseEnv(database){
 assert(targets.includes(database));
 const url=new URL(`mysql://validation@127.0.0.1:13316/${database}`);
 url.password=password;
 return {...env,DATABASE_URL:url.toString(),P12_REHEARSAL_DATABASE:database};
}
// MySQL emits a trailing semicolon inside the executable comment of some single-statement triggers.
const normalizeDump=text=>text.replace(/^(\/\*!50003 CREATE\*\/ .*?TRIGGER .*?); \*\/;;$/gm,'$1 */;;');
const sha=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const comparableDump=file=>normalizeDump(fs.readFileSync(file,'utf8')).replace(/^-- Host: .*? Database: .*$/m,'-- Local rehearsal database')
 .replace(/^-- Dumping (events|routines) for database .*$/gm,'-- Dumping $1 for local rehearsal database')
 .replace(/^(  `[^\n]*?) CHARACTER SET utf8mb4 COLLATE (utf8mb4_[a-z0-9_]+)/gm,'$1 COLLATE $2');
const dumpHash=file=>createHash('sha256').update(comparableDump(file)).digest('hex');
const migrationDir=path.join(root,'infra/prisma/prisma/migrations');
const migrations=new Map(fs.readdirSync(migrationDir).sort().filter(name=>fs.existsSync(path.join(migrationDir,name,'migration.sql')))
 .map(name=>[name,sha(path.join(migrationDir,name,'migration.sql'))]));
function history(database){
 const failed=Number(mysql('SELECT COUNT(*) FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL',database));
 assert.equal(failed,0);
 const applied=mysql('SELECT migration_name,checksum FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name',database)
  .split('\n').filter(Boolean).map(line=>line.split('\t'));
 for(const [name,checksum] of applied)assert.equal(migrations.get(name),checksum);
 assert.equal(new Set(applied.map(([name])=>name)).size,applied.length);
 const names=new Set(applied.map(([name])=>name));
 return {applied:applied.length,pending:[...migrations.keys()].filter(name=>!names.has(name))};
}
const context=JSON.parse(run('docker',['context','inspect','colima-leaders-p00']))[0];
assert.equal(context.Endpoints.docker.Host,'unix://'+path.join(env.HOME,'.colima/leaders-p00/docker.sock'));
const local=JSON.parse(run('docker',['--context','colima-leaders-p00','inspect',container]))[0];
assert(local.State.Running);
assert.equal(local.Config.Image,'mysql:8.4.8');
assert.deepEqual(local.NetworkSettings.Ports['3306/tcp'],[{HostIp:'127.0.0.1',HostPort:'13316'}]);
assert.equal(mysql('SELECT VERSION()'),'8.4.8');
assert.equal(mysql(`SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME IN ('${targets.join("','")}')`),'','Rehearsal database already exists');
const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'leaders-p12-'));
const created=[];
const report={source,activeMigrations:migrations.size};
try{
 const before=history(source);
 report.before=before;
 const dump=path.join(temporary,'snapshot.sql');
 backup(source,dump);
 const input=path.join(temporary,'restore-input.sql');
 const original=fs.readFileSync(dump,'utf8'), normalized=normalizeDump(original);
 fs.writeFileSync(input,normalized,{mode:0o600,flag:'wx'});
 report.triggerDumpNormalization=original!==normalized;
 const snapshotHash=dumpHash(dump);
 const [charset,collation]=mysql(`SELECT DEFAULT_CHARACTER_SET_NAME,DEFAULT_COLLATION_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME='${source}'`).split('\t');
 assert.match(charset,/^utf8mb4$/);
 assert.match(collation,/^utf8mb4_[a-z0-9_]+$/);
 for(const target of targets){
  mysql(`CREATE DATABASE \`${target}\` CHARACTER SET ${charset} COLLATE ${collation}`);
  created.push(target);
  mysql(`GRANT ALL ON \`${target}\`.* TO 'validation'@'%'`);
 }
 restoreDump(upgrade,input);
 backup(upgrade,path.join(temporary,'upgrade-before.sql'));
 assert.equal(dumpHash(path.join(temporary,'upgrade-before.sql')),snapshotHash,'Upgrade copy differs from snapshot');
 console.log(`Restored upgrade copy with ${before.applied} applied migrations`);
 const protectedTables=['ConfirmationDocument','ConfirmedTrip','CatalogContentVersion','CatalogUseRevision','CatalogUseExecution','ContractSubmission'];
 backup(upgrade,path.join(temporary,'protected-before.sql'),protectedTables);
 const deployment=['--filter','@tour/prisma','db:deploy'];
 run('pnpm',deployment,{env:databaseEnv(upgrade)});
 report.after=history(upgrade);
 backup(upgrade,path.join(temporary,'protected-after.sql'),protectedTables);
 assert.equal(dumpHash(path.join(temporary,'protected-before.sql')),dumpHash(path.join(temporary,'protected-after.sql')));
 report.upgradeProtectedTables=protectedTables;
 assert.equal(report.after.applied,migrations.size);
 assert.deepEqual(report.after.pending,[]);
 const retry=run('pnpm',deployment,{env:databaseEnv(upgrade)});
 assert.match(retry,/No pending migrations to apply/);
 report.deployRetry='NO_PENDING';
 const diff=run('pnpm',['--filter','@tour/prisma','exec','prisma','migrate','diff','--from-schema-datasource','prisma/schema.prisma','--to-schema-datamodel','prisma/schema.prisma','--script','--exit-code'],{env:databaseEnv(upgrade)});
 assert.match(diff,/empty migration/i);
 report.schemaDiff='EMPTY';
 console.log(`Applied ${before.pending.length} migrations and verified retry and schema diff`);
 const result=run('pnpm',['--filter','@tour/api','exec','tsx',path.join(__dirname,'verify-p12-rehearsal.mts')],{env:databaseEnv(upgrade)});
 report.catalog=JSON.parse(result);
 restoreDump(restore,input);
 backup(restore,path.join(temporary,'restore.sql'));
 backup(source,path.join(temporary,'source-after.sql'));
 assert.equal(dumpHash(path.join(temporary,'restore.sql')),snapshotHash,'Rollback restore differs from original');
 assert.equal(dumpHash(path.join(temporary,'source-after.sql')),snapshotHash,'Source changed during rehearsal');
 const restoreRead=mysql('SELECT COUNT(*) FROM ConfirmationDocument',restore);
 assert.equal(restoreRead,String(report.catalog.protected.ConfirmationDocument));
 report.rollback={fullDumpEqual:true,sourceUnchanged:true,history:history(restore),confirmationReadCount:Number(restoreRead)};
 assert.deepEqual(report.rollback.history,before);
 console.log('Restored original snapshot and verified readback and original data');
 // The restore copy has been verified. Recreate that disposable schema for an independent empty replay.
 mysql(`DROP DATABASE \`${restore}\`; CREATE DATABASE \`${restore}\` CHARACTER SET ${charset} COLLATE ${collation}`);
 run('pnpm',deployment,{env:databaseEnv(restore)});
 report.emptyReplay=history(restore);
 assert.deepEqual(report.emptyReplay,report.after);
 console.log(`Replayed all ${report.emptyReplay.applied} migrations from an empty schema`);
}finally{
 for(const target of created.reverse())mysql(`REVOKE ALL PRIVILEGES ON \`${target}\`.* FROM 'validation'@'%'; DROP DATABASE \`${target}\`;`);
 fs.rmSync(temporary,{recursive:true,force:true});
}
report.cleaned=true;
fs.writeFileSync(path.join(artifacts,'p12-1-rehearsal.json'),JSON.stringify(report,null,2)+'\n',{mode:0o600});
console.log(JSON.stringify(report,null,2));
