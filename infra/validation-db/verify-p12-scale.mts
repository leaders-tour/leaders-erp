import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {db} from './p02-test-client.mjs';
import {verifyP04Browser} from './verify-p04-browser.mjs';
import {elementListContext} from '../../apps/api/src/modules/catalog/catalog-element-listing';
import {CatalogElementService} from '../../apps/api/src/modules/catalog/catalog-element.service';
import {CatalogPlaceService} from '../../apps/api/src/modules/catalog/catalog-place.service';
import {CatalogCommandService} from '../../apps/api/src/modules/catalog/catalog-command.service';
import {CatalogJobService} from '../../apps/api/src/modules/catalog/catalog-job.service';
import {csvJob,csvPlan} from '../../apps/api/src/modules/catalog/catalog-csv.service';
import {catalogPolicy} from '../../apps/api/src/modules/catalog/catalog-policy';
import {CSV_MAX_BYTES,csvWrite,parseCatalogCsv} from '../../packages/validation/src/catalog-csv';

if(!/^leaders_validation_p12_acceptance_[a-f0-9]{8}$/.test(process.env.P12_ACCEPTANCE_TARGET??''))throw Error('Disposable P12 local schema required');
try{
 const employee=await db.employee.findFirstOrThrow({where:{name:'P04 synthetic admin',role:'ADMIN'}});
 const commands=new CatalogCommandService(db,{employeeId:employee.id});
 const actor=await commands.resolvedActor();
 const policy=await catalogPolicy(db);
 const read=()=>db.$transaction(elementListContext,{isolationLevel:'RepeatableRead',timeout:15000});
 const times:number[]=[];
 let context:Awaited<ReturnType<typeof read>>;
 for(let sample=0;sample<3;sample++){
  const start=performance.now();context=await read();times.push(Math.round(performance.now()-start));
 }
 const result=context!;
 assert.equal(result.heads.length,await db.catalogContentSource.count({where:{kind:{in:['ELEMENT','BLOCK','JOURNEY']},currentVersionNumber:{not:null}}}));
 assert.ok(result.heads.length>Math.min(250,policy.maxReadNodes),'Local fixture must cross a source page');
 assert.ok(result.usages.length>250,'Local fixture must contain multiple pages of element usages');
 assert.equal(new Set(result.usages.map(use=>use.key)).size,result.usages.length);
 console.log('Element list scale:',JSON.stringify({heads:result.heads.length,usages:result.usages.length,
  longestElementPath:Math.max(...result.usages.map(use=>use.path.length)),bytes:Buffer.byteLength(JSON.stringify(result)),samplesMs:times,
  perRoot:policy.maxReadNodes,depthLimit:policy.maxDepth,totalBudget:policy.maxReadNodes*policy.maxDepth}));
 const placeService=new CatalogPlaceService(db),placesStarted=performance.now();
 const places=await placeService.index('PLACE'),regions=await placeService.index('REGION');
 assert.ok(places.length>20,'Local place list must span multiple display pages');
 console.log('Place list scale:',JSON.stringify({places:places.length,regions:regions.length,
  pinnedCoordinates:places.filter(row=>typeof row.content.latitude==='number'&&typeof row.content.longitude==='number').length,
  ms:Math.round(performance.now()-placesStarted)}));

 const columns=['formatVersion','kind','mode','newKey','name','country'];
 const prefix=randomUUID();
 const input=(count:number)=>({kind:'REGION',formatVersion:'CSV1',filename:'local-scale.csv',mapping:columns,
  text:csvWrite([columns,...Array.from({length:count},(_,i)=>['CSV1','REGION','NEW',`${prefix}-${i}`,`[합성] 규모 검증 ${prefix}-${i}`,'몽골'])])});
 const csvStarted=performance.now(),maxBatch=Math.min(100,policy.maxBatchRows);
 const csv=await csvPlan(db,input(maxBatch),actor);
 assert.equal(csv.counts.new,maxBatch);
 assert.equal(csv.counts.errors,0);
 const csvMs=Math.round(performance.now()-csvStarted);
 await assert.rejects(csvPlan(db,input(maxBatch+1),actor),/행으로 나눠/);
 assert.throws(()=>parseCatalogCsv('가'.repeat(Math.floor(CSV_MAX_BYTES/3)+1)),/200,000바이트/);
 const jobStarted=performance.now();
 const receipt=await commands.execute({requestId:randomUUID(),operation:'CSV_CREATE_JOB',
  payload:{input:csv.input,planHash:csv.planHash,reason:'P12 local CSV scale'}});
 assert.equal(receipt.status,'SUCCEEDED',receipt.errorMessage??'');
 const jobId=(receipt.result as {id:string}).id;
 const queued=await csvJob(db,jobId,actor);
 assert.equal(queued.status,'PENDING');
 assert.equal(queued.rows.length,maxBatch);
 const finished=await new CatalogJobService(db,{employeeId:employee.id}).run(jobId);
 assert.equal(finished.status,'SUCCEEDED');
 const saved=await csvJob(db,jobId,actor);
 assert.equal(saved.rows.filter(row=>row.status==='SUCCEEDED').length,maxBatch);
 console.log('CSV scale:',JSON.stringify({previewRows:maxBatch,savedRows:saved.rows.length,rejectedRows:maxBatch+1,
  byteLimit:CSV_MAX_BYTES,previewMs:csvMs,jobMs:Math.round(performance.now()-jobStarted)}));

 const source=(await new CatalogElementService(db).index(actor)).find(row=>row.editable&&row.composition==='SINGLE'&&
  row.usageStatus==='ACTIVE'&&row.draftCompleteness==='READY'&&result.usages.some(use=>use.elementId===row.id));
 assert.ok(source);
 const before={versions:await db.catalogContentVersion.count(),audits:await db.catalogCommandAudit.count()};
 let failContext=true;
 await verifyP04Browser(db,employee,'',undefined,{failElementContext:()=>failContext,check:async(page,origin)=>{
   const search='input[aria-label="일정요소 검색"]';
   const button=async(label:string)=>page.waitForFunction((label:string)=>{
    return [...document.querySelectorAll('button')].find(button=>button.textContent?.trim()===label&&!button.disabled);
   },{timeout:15000},label).then((handle:any)=>handle.asElement()).catch((cause:unknown)=>{
    throw Error('Expected enabled browser control: '+label,{cause});
   });
   const press=async(label:string)=>{
    const control=await button(label);await control.focus();await page.keyboard.press('Enter');
   };
   await page.goto(origin+'/dataset/elements');
   await button('사용 경로 다시 조회');
   await page.waitForSelector(search);
   await page.$eval(search,(input:HTMLInputElement,id:string)=>{
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(input,id);
    input.dispatchEvent(new Event('input',{bubbles:true}));
   },source.id);
   await button(source.content.name);
   const checkbox=await page.waitForSelector('tbody input[type="checkbox"]:not([disabled])');
   await checkbox.focus();await page.keyboard.press('Space');
   assert.equal(await checkbox.evaluate((el:HTMLInputElement)=>el.checked),true);
   await press(source.content.name);
   await press('활동 편집');
   await page.waitForSelector('[aria-label="요소 내부 명칭"]');
   await page.focus('[aria-label="요소 내부 명칭"]');
   await page.keyboard.press('End');
   await page.keyboard.type(' draft');
   await press('목록으로 · 초안 유지');
   await page.waitForSelector(search);
   assert.equal(await page.$eval(search,(el:HTMLInputElement)=>el.value),source.id);
   await page.waitForSelector('tbody input[type="checkbox"]');
   assert.equal(await page.$eval('tbody input[type="checkbox"]',(el:HTMLInputElement)=>el.checked),true);
   await press(source.content.name);
   await press('활동 편집');
   await page.waitForFunction(()=>document.querySelector<HTMLInputElement>('[aria-label="요소 내부 명칭"]')?.value.endsWith(' draft'));
   await press('목록으로 · 초안 유지');
   await button('사용 경로 다시 조회');
   failContext=false;
   await press('사용 경로 다시 조회');
   await page.waitForFunction(()=>![...document.querySelectorAll('[role="alert"]')].some(el=>el.textContent?.includes('사용 경로와 연결 근거')));
   await press('이 활동을 쓰는 곳');
   const detail=await button('배치 확인');
   await detail.focus();await page.keyboard.press('Enter');
   await page.waitForFunction(()=>document.activeElement?.matches('aside.catalog-row-detail'));
   await page.keyboard.press('Escape');
   assert.equal(await detail.evaluate((el:HTMLElement)=>document.activeElement===el),true);
   assert.equal(await page.$('aside.catalog-row-detail'),null);
   await page.setViewport({width:375,height:812});
   await page.waitForFunction(()=>innerWidth===375&&document.documentElement.scrollWidth<=innerWidth+1);
 }});
 assert.deepEqual({versions:await db.catalogContentVersion.count(),audits:await db.catalogCommandAudit.count()},before);
 console.log('PASS browser: source search works after isolated usage limit response, filter/selection/draft survive editor return, retry restores usages, Enter/Escape restores focus, no writes.');
}finally{await db.$disconnect();}
