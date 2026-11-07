// P12.2 runs the existing suites on disposable MySQL schemas and a temporary checkout.
// Older suites may write fixture files. All such writes go to the temporary checkout.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {spawnSync} = require('node:child_process');
const {createHash, randomUUID} = require('node:crypto');

const root = path.resolve(__dirname, '../..');
const artifacts = path.join(root, 'tmp/artifacts/validation-db');
const password = fs.readFileSync(path.join(artifacts, 'app-password'), 'utf8').trim();
assert.match(password, /^[a-f0-9]{64}$/);
const env = Object.fromEntries(['PATH', 'HOME', 'TMPDIR', 'LANG', 'LC_ALL'].filter(key => process.env[key]).map(key => [key, process.env[key]]));
const context = 'colima-leaders-p00';
const container = 'leaders-p00-validation-mysql-1';
const preview = 'leaders_validation_p04_preview';
const runId=randomUUID().slice(0,8);
const targets = {fixture: 'leaders_validation_p12_acceptance_'+runId, clean: 'leaders_validation_p12_acceptance_clean_'+runId};
const suites = {
 fixture: [
  'p10-bulk-screen','p10-csv-screen','p10-composition-screen','p10-job-results-screen','p12-scale',
  'p05-element-fields','p05-element-route','p05-element-safety','p05-values','p05-formulas','p05-operations','p05-list-retained',
  'p06-sets','p06-values','p06-display','p06-phrase-rules','p06-meal-relations','p06-editor-return',
  'p07-block-time','p07-timeline','p07-groups','p07-resources','p07-movement','p07-analysis','p07-editing',
  'p08-journey-list','p08-journey-time','p08-journey-edit','p08-journey-analysis','p08-operating-cases-screen','p08-operating-cases','p08-journey-movement',
  'p09-usage','p09-adoption','p09-adoption-boundaries','p09-adoption-job','p09-adoption-job-recovery','p09-temporary','p09-temporary-boundaries','p09-history','p09-history-composition','p09-publication-g04',
  'p12-remaining','p10-bulk-scope','p10-frozen-preview','p10-csv','p10-csv-boundaries','p10-composition','p10-job-results','p10-native-regression','p10-selected-parents','p11-performance',
 ],
 clean: ['p01-invalidation','p04','p03','p02-complete','p02-runtime'],
};
const cliArgs=process.argv.slice(2);
const retainedSource=cliArgs.includes('--retained-source');
const worktree=cliArgs.includes('--worktree');
const requested=cliArgs.filter(arg=>!['--retained-source','--worktree'].includes(arg));
assert(requested.every(name=>Object.values(suites).flat().includes(name)), 'Unknown P12 suite');
assert(!retainedSource||!requested.length||requested.includes('p04'), 'Retained source verification requires p04');
function spawn(command,args,options={}){
 return spawnSync(command,args,{cwd:root,env,maxBuffer:64*1024*1024,...options});
}
function run(command,args,options={}){
 const result=spawn(command,args,options);
 if(result.status!==0)throw Error(`Local P12 setup failed at ${command} ${args[0]} (exit ${result.status ?? 'unknown'})`);
 return result.stdout;
}
function docker(args,options={}){
 return run('docker',['--context',context,...args],options);
}
function sql(statement,database){
 return docker(['exec','-i',container,'sh','-c',
  'MYSQL_PWD="$(cat /run/secrets/root_password)" exec mysql -uroot --batch --skip-column-names "$@"',
  'p12',...(database?[database]:[])],{input:statement}).toString().trim();
}

const socket=JSON.parse(run('docker',['context','inspect',context]))[0].Endpoints.docker.Host;
assert.equal(socket,'unix://'+path.join(env.HOME,'.colima/leaders-p00/docker.sock'));
const mysql=JSON.parse(docker(['inspect',container]))[0];
assert(mysql.State.Running);
assert.equal(mysql.Config.Image,'mysql:8.4.8');
assert.deepEqual(mysql.NetworkSettings.Ports['3306/tcp'],[{HostIp:'127.0.0.1',HostPort:'13316'}]);
assert.equal(sql('SELECT VERSION()'),'8.4.8');
assert.equal(sql(`SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME IN ('${Object.values(targets).join("','")}')`),'');
const checkout=fs.mkdtempSync(path.join(os.tmpdir(),'leaders-p12-acceptance-'));
const out=fs.mkdtempSync(path.join(artifacts,'p12-2-run-'));
fs.chmodSync(out,0o700);
const created=[];
const revision=run('git',['rev-parse','HEAD']).toString().trim();
const report={revision,mysql:'8.4.8',fixtureSessionSortBufferBytes:8388608,retainedSource,startedAt:new Date().toISOString(),results:[]};
function saveReport(){
 fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(report,null,2)+'\n',{mode:0o600});
}
try{
 const archive=run('git',['archive',revision,'apps','packages','infra','docs','package.json','pnpm-workspace.yaml','tsconfig.base.json']);
 run('tar',['-xf','-','-C',checkout],{input:archive});
 if(worktree){
  const modified=run('git',['diff','--name-only','--diff-filter=M','-z',revision,'--','apps','packages']).toString().split('\0').filter(Boolean);
  report.worktree=modified.map(file=>{
   const content=fs.readFileSync(path.join(root,file));
   fs.writeFileSync(path.join(checkout,file),content);
   return {file,sha256:createHash('sha256').update(content).digest('hex')};
  });
 }
 // The product tree is pinned to HEAD. Hash each selected verification script, including local test fixes.
 for(const name of fs.readdirSync(path.join(root,'infra/validation-db')).filter(name=>/^verify-[\w-]+\.mts$/.test(name))){
  const script=path.join('infra/validation-db',name);
  fs.copyFileSync(path.join(root,script),path.join(checkout,script));
 }
 for(const dir of ['','apps/api','apps/web','packages/domain','packages/validation','packages/ui','infra/prisma']){
  const modules=path.join(dir,'node_modules');
  if(fs.existsSync(path.join(root,modules)))fs.symlinkSync(path.join(root,modules),path.join(checkout,modules),'dir');
 }
 const tempArtifacts=path.join(checkout,'tmp/artifacts/validation-db');
 fs.mkdirSync(tempArtifacts,{recursive:true,mode:0o700});
 fs.copyFileSync(path.join(artifacts,'app-password'),path.join(tempArtifacts,'app-password'));
 if(retainedSource)fs.copyFileSync(path.join(artifacts,'p04-live-source.json'),path.join(tempArtifacts,'p04-live-source.json'));
 for(const name of fs.readdirSync(artifacts)){
  if(/^p(?:0[5-9]|10)-[\w-]*(?:fixtures|test-ids|screen)\.json$/.test(name)||name==='p10-4-browser-evidence.json'){
   fs.copyFileSync(path.join(artifacts,name),path.join(tempArtifacts,name));
  }
 }
 const testClient=path.join(checkout,'infra/validation-db/p02-test-client.mts');
 const client=fs.readFileSync(testClient,'utf8');
 assert(client.includes('13316/${database}'));
 const patched=client.replace('13316/${database}', "13316/${process.env.P12_ACCEPTANCE_TARGET}${process.env.P04_SCREEN_PREVIEW==='enabled'?'?connection_limit=1':''}");
 fs.writeFileSync(testClient,patched+"\nif(process.env.P04_SCREEN_PREVIEW==='enabled')await db.$executeRawUnsafe('SET SESSION sort_buffer_size = 8388608');\n");
 const dump=path.join(checkout,'preview.sql');
 for(const [lane,target] of Object.entries(targets)){
  const planned=suites[lane].filter(name=>!requested.length||requested.includes(name));
  if(!planned.length)continue;
  sql(`CREATE DATABASE \`${target}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  created.push(target);
  sql(`GRANT ALL ON \`${target}\`.* TO 'validation'@'%'`);
  const url=new URL(`mysql://validation@127.0.0.1:13316/${target}`);
  url.password=password;
  if(lane==='fixture'){
   const fd=fs.openSync(dump,'wx',0o600);
   try{
    docker(['exec',container,'sh','-c',
     'MYSQL_PWD="$(cat /run/secrets/root_password)" exec mysqldump -uroot --single-transaction --quick --skip-lock-tables --no-tablespaces --set-gtid-purged=OFF --hex-blob --triggers "$1"',
     'p12',preview],{stdio:['ignore',fd,'pipe']});
   }finally{fs.closeSync(fd);}
   // Same single-statement trigger normalization verified in P12.1.
   const normalized=fs.readFileSync(dump,'utf8').replace(/^(\/\*!50003 CREATE\*\/ .*?TRIGGER .*?); \*\/;;$/gm,'$1 */;;');
   docker(['exec','-i',container,'sh','-c','MYSQL_PWD="$(cat /run/secrets/root_password)" exec mysql --binary-mode --comments -uroot "$1"','p12',target],{input:normalized});
   fs.unlinkSync(dump);
  }else{
   run('pnpm',['--filter','@tour/prisma','db:deploy'],{env:{...env,DATABASE_URL:url.toString()}});
  }
  const count=Number(sql('SELECT COUNT(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL',target));
  const expected=fs.readdirSync(path.join(root,'infra/prisma/prisma/migrations')).filter(name=>fs.existsSync(path.join(root,'infra/prisma/prisma/migrations',name,'migration.sql'))).length;
  assert.equal(count,expected);
  for(const name of planned){
   const start=Date.now();
   const processEnv={...env,P12_ACCEPTANCE_TARGET:target,
    P02_TEST_DATABASE:lane==='fixture'?preview:'leaders_validation_p02_test',
    ...(lane==='fixture'?{P04_SCREEN_PREVIEW:'enabled'}:{}),
    ...(name==='p04'&&retainedSource?{P04_LIVE_SNAPSHOT:'enabled'}:{})};
   const args=[path.join(checkout,'infra/validation-db',`verify-${name}.mts`)];
   if(name==='p10-composition-screen'){
    const ids=JSON.parse(fs.readFileSync(path.join(tempArtifacts,'p10-4-browser-evidence.json'),'utf8'));
    args.push(ids.createId,ids.editId);
   }
   const result=spawn(path.join(root,'apps/api/node_modules/.bin/tsx'),args,
    {cwd:path.join(checkout,'apps/api'),env:processEnv,encoding:'utf8',timeout:180000});
   const output=((result.stdout??'')+'\n'+(result.stderr??'')).replaceAll(password,'[REDACTED]');
   fs.writeFileSync(path.join(out,name+'.log'),output,{mode:0o600});
   report.results.push({suite:name,scriptSha256:createHash('sha256').update(fs.readFileSync(args[0])).digest('hex'),lane,migrations:count,status:result.status===0?'PASS':'FAIL',seconds:Math.round((Date.now()-start)/1000)});
   saveReport();
   console.log(`${name} ${report.results.at(-1).status}`);
  }
 }
}finally{
 for(const target of created.reverse())sql(`REVOKE ALL PRIVILEGES ON \`${target}\`.* FROM 'validation'@'%'; DROP DATABASE \`${target}\`;`);
 fs.rmSync(checkout,{recursive:true,force:true});
 report.cleaned=true;
 report.finishedAt=new Date().toISOString();
 saveReport();
 console.log(path.relative(root,out));
}
if(report.results.some(result=>result.status==='FAIL'))process.exitCode=1;
