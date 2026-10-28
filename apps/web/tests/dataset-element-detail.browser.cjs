// Real component in an offline browser; only data hooks are replaced with deterministic fixtures.
const assert = require('node:assert/strict');
const path = require('node:path');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '../../..');
const web = createRequire(path.join(root, 'apps/web/package.json'));
const { build } = createRequire(web.resolve('vite'))('esbuild');
const puppeteer = createRequire(path.join(root, 'apps/api/package.json'))('puppeteer');
const hooks = `import {useState} from 'react';
export function useUpdateCatalogElement(){ const [loading,setLoading]=useState(false);return [async ({variables})=>{window.calls.push(variables);setLoading(true);try{await new Promise(r=>setTimeout(r,100));if(window.fail)throw Error('synthetic failure');window.saved={...window.saved,...variables.input,version:window.saved.version+1};window.refresh();return {data:{}};}finally{setLoading(false)}},{loading}];}
export const useCatalogElementUsages=()=>({data:{catalogElementUsages:[]}});
export const useAddCatalogElementSetItem=()=>[async()=>{},{}];
export const useRemoveCatalogElementSetItem=()=>[async()=>{},{}];`;
(async () => {
 const result = await build({stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import{DatasetElementDetailPanel}from'./src/pages/dataset/DatasetElementDetailPanel';
 window.calls=[];window.fail=false;window.saved={id:'synthetic',code:'TEST',name:'Original',kind:'MEAL',composition:'SINGLE',customerText:'Old',durationText:'30',costRuleText:'Cost',lifecycleStatus:'PENDING_REVIEW',version:1,setItems:[]};
 const root=createRoot(document.getElementById('root'));window.refresh=()=>root.render(<DatasetElementDetailPanel element={{...window.saved}} elements={[]} onClose={()=>{}}/>);window.refresh();`,resolveDir:path.join(root,'apps/web'),loader:'tsx'},bundle:true,write:false,format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"test"'},plugins:[{name:'fixture-hooks',setup(b){b.onResolve({filter:/features\/dataset\/hooks$/},()=>({path:'hooks',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:hooks,loader:'js',resolveDir:path.join(root,'apps/web')}));}}]});
 const browser=await puppeteer.launch({headless:true,executablePath:process.env.P01_CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try {
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setRequestInterception(true);page.on('request',r=>r.abort());
 await page.setContent('<div id="root"></div>');await page.addScriptTag({content:result.outputFiles[0].text});
 const click=async text=>{await page.evaluate(t=>{const el=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===t);if(!el)throw Error('Button missing: '+t);el.click()},text)};
 const input=async(label,value)=>{await page.evaluate(({label,value})=>{const el=[...document.querySelectorAll('label')].find(x=>x.textContent.includes(label)).querySelector('input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));},{label,value});};
 await page.waitForSelector('input');await input('이름','Unsaved name');await input('시간 요약','45');await input('비용 규칙 요약','Unsaved cost');
 await click('고객 표시');await page.waitForFunction(()=>[...document.querySelectorAll('label')].some(x=>x.textContent.includes('고객 기본문구')));await input('고객 기본문구','New text');
 await page.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='문구만 저장');b.click();b.click()});
 await page.waitForFunction(()=>document.body.textContent.includes('고객 문구만 저장했습니다.'));
 let state=await page.evaluate(()=>({calls:window.calls,saved:window.saved}));assert.equal(state.calls.length,1);assert.deepEqual(state.calls[0].input,{customerText:'New text'});assert.equal(state.saved.durationText,'30');assert.equal(state.saved.lifecycleStatus,'PENDING_REVIEW');
 await click('기본');await page.waitForFunction(()=>[...document.querySelectorAll('label')].some(x=>x.textContent.includes('시간 요약')));
 assert.deepEqual(await page.$$eval('input',els=>els.map(e=>e.value)),['Unsaved name','45','Unsaved cost']);
 assert.equal(await page.$$eval('select',els=>els.some(e=>[...e.options].some(o=>o.value==='PENDING_REVIEW'))),false);
 await click('고객 표시');await page.waitForFunction(()=>[...document.querySelectorAll('label')].some(x=>x.textContent.includes('고객 기본문구')));await input('고객 기본문구','Unsent text');
 await click('기본');await page.waitForFunction(()=>[...document.querySelectorAll('label')].some(x=>x.textContent.includes('시간 요약')));await click('원본 저장');await page.waitForFunction(()=>document.body.textContent.includes('기본 정보를 저장했습니다.'));
 state=await page.evaluate(()=>({calls:window.calls,saved:window.saved}));assert.deepEqual(state.calls[1].input,{name:'Unsaved name',kind:'MEAL',durationText:'45',costRuleText:'Unsaved cost'});assert.equal(state.saved.customerText,'New text');
 await click('고객 표시');await page.waitForSelector('input');assert.equal(await page.$eval('input',e=>e.value),'Unsent text');
 await page.evaluate(()=>window.fail=true);await click('문구만 저장');await page.waitForFunction(()=>document.body.textContent.includes('저장하지 못했습니다.'));assert.equal(await page.$eval('input',e=>e.value),'Unsent text');
 await page.evaluate(()=>window.fail=false);await input('고객 기본문구','');await click('문구만 저장');await page.waitForFunction(()=>document.body.textContent.includes('고객 문구만 저장했습니다.'));assert.equal(await page.evaluate(()=>window.saved.customerText),'');
 assert.deepEqual(errors,[]);
 console.log('PASS: text-only payload, refetch draft retention, basic-only payload, review control removed, duplicate save blocked, failure/retry/empty text; no network');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
