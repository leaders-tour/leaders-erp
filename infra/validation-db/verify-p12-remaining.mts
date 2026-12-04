import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {db} from './p02-test-client.mjs';
import {verifyP04Browser} from './verify-p04-browser.mjs';
import {CatalogCommandService} from '../../apps/api/src/modules/catalog/catalog-command.service';
import {CatalogPinnedService} from '../../apps/api/src/modules/catalog/catalog-pinned.service';
import {resolveBlockTime,type BlockTime} from '../../packages/validation/src/catalog-block-time';

assert.match(process.env.P12_ACCEPTANCE_TARGET??'',/^leaders_validation_p12_acceptance_[a-f0-9]{8}$/);
const fixture=(name:string)=>JSON.parse(fs.readFileSync(new URL('../../tmp/artifacts/validation-db/'+name,import.meta.url),'utf8'));
const reason='P12.2 로컬 인수 재검증';
try{
 const employee=await db.employee.findFirstOrThrow({where:{name:'P04 synthetic admin',role:'ADMIN'}});
 const commands=new CatalogCommandService(db,{employeeId:employee.id});
 const head=(kind:'ELEMENT'|'BLOCK'|'PLACE',entityId:string)=>db.catalogContentSource.findUniqueOrThrow({
  where:{kind_entityId:{kind,entityId}},include:{currentVersion:true},
 });
 const failures:unknown[]=[];
 await verifyP04Browser(db,employee,'',undefined,{check:async(page,origin)=>{
  async function check(id:string,work:()=>Promise<void>){
   try{await work();console.log('PASS '+id);}catch(error){failures.push(error);console.error(id,error);}
  }
  const button=async(label:string)=>page.waitForFunction((text:string)=>
   [...document.querySelectorAll('button')].find(el=>el.textContent?.trim()===text&&!el.disabled),{timeout:12000},label)
   .then((handle:any)=>handle.asElement()).catch((cause:unknown)=>{throw Error('Expected button: '+label,{cause});});
  const click=async(label:string)=>{const el=await button(label);await el.click();};
  const text=async(value:string)=>page.waitForFunction((expected:string)=>document.body.textContent?.includes(expected),{timeout:12000},value);
  const input=async(selector:string,value:string)=>{
   await page.waitForSelector(selector,{timeout:12000});
   await page.$eval(selector,(el:HTMLInputElement|HTMLTextAreaElement,value:string)=>{
    const prototype=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype,'value')!.set!.call(el,value);
    el.dispatchEvent(new Event('input',{bubbles:true}));
   },value);
  };
  await check('A06 lodging detail/return, real zero and missing rates, no writes',async()=>{
   const lodge=await db.accommodation.create({data:{name:'P12 synthetic accommodation',destination:'Gobi',region:'GOBI',
    options:{create:[
     {roomType:'P12 Twin',level:'LV3',priceOffSeason:0,pricePeakSeason:120,priceCurrencyCode:'USD',paymentMethod:'PER_ROOM'},
     {roomType:'P12 Ger',level:'LV2',priceOffSeason:null,pricePeakSeason:null,priceCurrencyCode:'MNT'},
    ]}}});
   const name='P12 synthetic lodging place';
   const placed=await commands.execute({requestId:randomUUID(),operation:'PLACE_SAVE',payload:{
    kind:'PLACE',entityId:null,expectedVersionNumber:null,reason,values:{
     name,placeType:'LODGING',otherTypeLabel:null,country:'Mongolia',parentPlaceId:null,displayName:null,internalNote:null,regionIds:[],accommodationId:lodge.id,lodgingRole:'REPRESENTATIVE',
     latitude:47,longitude:106,coordinateProvenance:{origin:'MANUAL',sourceId:null,note:null},
     classification:{mode:'DIRECT',parentId:null,parentVersion:null},countryOrigin:'DIRECT',countryParent:null,accommodationParent:null,
    },
   }});
   assert.equal(placed.status,'SUCCEEDED',placed.errorMessage??'');
   const placeId=(placed.result as {entityId:string}).entityId;
   const placeBefore=await head('PLACE',placeId);
   const readLodge=()=>db.accommodation.findUniqueOrThrow({where:{id:lodge.id},include:{options:{orderBy:{id:'asc'}}}});
   const lodgeBefore=await readLodge();
   await page.goto(origin+'/dataset/places');
   await input('input[aria-label="장소 검색"]',name);
   await click(name);
   const summary=await page.waitForSelector('section[aria-label="선택 장소 상세"] summary');
   await summary.click();
   await text('0 / 120');
   await page.select('select[aria-label="시즌"]','OFF');
   await page.waitForFunction(()=>[...document.querySelectorAll('section[aria-label="선택 장소 상세"] tbody tr')]
    .some(tr=>tr.children[0]?.textContent?.includes('P12 Twin')&&tr.children[1]?.textContent==='0'));
   await text('값 없음 / 값 없음');
   const link=await page.waitForSelector('a[href^="/accommodations/"]');
   const destination=await link.evaluate((el:HTMLAnchorElement)=>new URL(el.href).pathname);
   assert.equal(destination,'/accommodations/'+lodge.id);
   await link.click();
   await text('객실 옵션 (2개)');
   await text('season: OFF');
   await click('장소의 조회 조건으로 복귀');
   await page.waitForSelector('input[aria-label="장소 검색"]');
   assert.equal(await page.$eval('input[aria-label="장소 검색"]',(el:HTMLInputElement)=>el.value),name);
   assert.deepEqual(await readLodge(),lodgeBefore);
   assert.deepEqual(await head('PLACE',placeId),placeBefore);
  });
  const timeline=fixture('p07-2-fixtures.json');
  let originalBlock:Awaited<ReturnType<typeof head>>;
  const blockPath=origin+'/dataset/blocks?editor='+timeline.blockId;
  const firstBar='button[aria-label*="체험 37분 시간 막대"]';
  const exactTime='input[aria-label="시작 현지 시각"]';
  await check('C02 list/timeline round trip preserves 09:07, 46 minute gap and block version',async()=>{
   originalBlock=await head('BLOCK',timeline.blockId);
   await page.goto(blockPath);
   await click('시간순 목록');
   await text('09:07');
   await click('24시간 배치');
   await page.waitForSelector(firstBar+'[aria-label*="09:07"]');
   await click('시간순 목록');
   await text('09:07');
   const rows=resolveBlockTime((originalBlock.currentVersion!.content as {blockTime:BlockTime}).blockTime);
   assert.equal(rows[1]!.start!-rows[0]!.end!,46);
   assert.deepEqual(await head('BLOCK',timeline.blockId),originalBlock);
  });
  await check('C03 all snap intervals, real pointer drag, exact minute save and DB readback',async()=>{
   originalBlock??=await head('BLOCK',timeline.blockId);
   await page.goto(blockPath);
   await click('24시간 배치');
   await page.waitForSelector(firstBar+'[aria-label*="09:07"]');
   const snap='select[aria-label="드래그 맞춤 간격"]';
   assert.equal(await page.$eval(snap,(el:HTMLSelectElement)=>el.value),'15');
   assert.deepEqual(await page.$eval(snap,(el:HTMLSelectElement)=>Array.from(el.options,o=>o.value)),['1','5','10','15','30']);
   for(const step of ['1','5','10','30','15'])await page.select(snap,step);
   await page.click('button[aria-label="시간축 확대"]');
   await text('150%');
   await page.click('button[aria-label="시간축 축소"]');
   await text('100%');
   assert.equal(await page.$eval(snap,(el:HTMLSelectElement)=>el.value),'15');
   const bar=await page.waitForSelector(firstBar+'[aria-label*="09:07"]');
   await bar.scrollIntoView();
   const rect=await bar.boundingBox();assert.ok(rect);
   const x=rect.x+rect.width/5,y=rect.y+rect.height/2;
   await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x,y+22,{steps:7});await page.mouse.up();
   await click('확인한 시간표 변경 적용');
   await page.waitForSelector(firstBar+'[aria-label*="09:30"]');
   await input(exactTime,'09:32');
   await page.waitForSelector(firstBar+'[aria-label*="09:32"]');
   await input('input[aria-label="블록 변경 사유"]',reason);
   await click('변경 내용 확인');
   const saved=page.waitForResponse((res:any)=>res.url().endsWith('/graphql')&&JSON.parse(res.request().postData()??'{}').operationName==='ExecuteCatalogCommand');
   await click('블록 저장');
   assert.equal((await (await saved).json()).data?.executeCatalogCommand?.status,'SUCCEEDED');
   const after=await head('BLOCK',timeline.blockId);
   assert.equal(after.currentVersionNumber,originalBlock.currentVersionNumber!+1);
   const rows=resolveBlockTime((after.currentVersion!.content as {blockTime:BlockTime}).blockTime);
   assert.deepEqual(rows.map(r=>[r.executionId,r.start,r.durationMinutes]),[
    [timeline.executionIds[0],572,37],[timeline.executionIds[1],630,45],
   ]);
   await page.reload();
   await page.waitForSelector(firstBar+'[aria-label*="09:32"]');
  });
  await check('D07 staff change rejects stale proposal and keeps selected field/reason',async()=>{
   const f=fixture('p09-2-fixtures.json'),parent=await head('ELEMENT',f.parentId);
   const tree=await new CatalogPinnedService(db).resolve('ELEMENT',f.parentId,parent.currentVersionNumber!);
   const occurrences=tree.nodes.filter(row=>row.entityId===f.leafId);assert.ok(occurrences.length);
   const key=`catalog.adoption.v1:${employee.id}:ELEMENT:${f.leafId}`;
   const seed={target:{kind:'ELEMENT',entityId:f.leafId,version:f.targetVersion,expectedHead:f.targetVersion},
    owners:[{scope:'SOURCE',kind:'ELEMENT',entityId:f.parentId,expectedVersion:parent.currentVersionNumber,
     choices:occurrences.map(occurrence=>({placementPath:occurrence.placementPath,referencePath:[],fields:[{path:'elementDefinition.fields.duration',mode:'ADOPT'}]}))}]};
   const path=origin+'/dataset/adoption?kind=ELEMENT&id='+f.leafId;
   await page.goto(path);
   await page.evaluate((key:string,seed:object)=>sessionStorage.setItem(key,JSON.stringify(seed)),key,seed);
   await page.goto(path);
   const choice='select[aria-label$=" 소요시간 반영 방식"]';
   await page.waitForSelector('select[aria-label="반영할 활동"]');
   await page.select('select[aria-label="반영할 활동"]','1');
   await page.waitForSelector(choice);
   await page.select(choice,'ADOPT');
   await page.waitForSelector('textarea[aria-label="반영 변경 사유"]');
   await input('textarea[aria-label="반영 변경 사유"]',reason);
   await button('일정 1곳에 저장');
   const other=await db.employee.create({data:{name:'P12 synthetic concurrent staff',email:randomUUID()+'@example.invalid',passwordHash:'synthetic',role:'STAFF'}});
   const change=await new CatalogCommandService(db,{employeeId:other.id}).execute({requestId:randomUUID(),operation:'CONTENT',payload:{
    kind:'ELEMENT',entityId:f.parentId,expectedVersionNumber:parent.currentVersionNumber,reason,
    values:{name:'P12 synthetic newer parent'},
   }});
   assert.equal(change.status,'SUCCEEDED',change.errorMessage??'');
   const afterOther=await head('ELEMENT',f.parentId),jobs=await db.catalogJob.count();
   await click('일정 1곳에 저장');
   await text('입력·선택은 유지됩니다.');
   await text('재검토 필요');
   assert.equal(await page.$eval('textarea[aria-label="반영 변경 사유"]',(el:HTMLTextAreaElement)=>el.value),reason);
   assert.equal(await page.$eval(choice,(el:HTMLSelectElement)=>el.value),'ADOPT');
   assert.deepEqual(await head('ELEMENT',f.parentId),afterOther);
   assert.equal(await db.catalogJob.count(),jobs);
   seed.owners[0]!.expectedVersion=afterOther.currentVersionNumber;
   await page.evaluate((key:string,seed:object)=>sessionStorage.setItem(key,JSON.stringify(seed)),key,seed);
   await page.goto(path);
   await page.waitForSelector('select[aria-label="반영할 활동"]');
   await page.select('select[aria-label="반영할 활동"]','1');
   await page.waitForSelector(choice);
   await page.select(choice,'ADOPT');
   await page.waitForSelector('textarea[aria-label="반영 변경 사유"]');
   await input('textarea[aria-label="반영 변경 사유"]',reason);
   await button('일정 1곳에 저장');
   assert.equal(await db.catalogJob.count(),jobs);
   const finished=page.waitForResponse((res:any)=>res.url().endsWith('/graphql')&&JSON.parse(res.request().postData()??'{}').operationName==='DriveAdoptionJob');
   await click('일정 1곳에 저장');
   await finished;
   assert.equal(await db.catalogJob.count(),jobs+1);
   const savedParent=await head('ELEMENT',f.parentId);
   assert.equal(savedParent.currentVersionNumber,afterOther.currentVersionNumber!+1);
   assert.equal(savedParent.currentVersion!.reason,reason);

  });
 }});
 if(failures.length)throw new AggregateError(failures,'P12.2 remaining browser checks failed');
}finally{await db.$disconnect();}
