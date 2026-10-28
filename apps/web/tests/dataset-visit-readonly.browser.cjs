// Mount the real page offline; mutations are counted and only the map/data hooks are fixtures.
const assert = require('node:assert/strict');
const path = require('node:path');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '../../..');
const web = createRequire(path.join(root, 'apps/web/package.json'));
const { build } = createRequire(web.resolve('vite'))('esbuild');
const puppeteer = createRequire(path.join(root, 'apps/api/package.json'))('puppeteer');
const hooks = `
const empty={data:{catalogVisitLinks:[]},loading:false,refetch:async()=>{window.refetches++}};
export const useCatalogVisitLinks=()=>empty;
export const useCatalogRegions=()=>({data:{catalogRegions:[{id:'central',name:'중부'},{id:'south',name:'남부'}]}});
export const useCatalogPlaces=()=>({data:{catalogPlaces:[]}});
export const useAnalyzeCatalogVisitLinks=()=>[async({variables})=>{window.mutations.push(variables);return {data:{analyzeCatalogVisitLinks:{scanned:0,auto:0,review:0,unlinked:0,protectedManual:0}}}},{loading:false}];
export const useConfirmCatalogVisitLink=()=>[async()=>{window.otherMutations++},{loading:false}];
export const useClearCatalogVisitLink=()=>[async()=>{window.otherMutations++},{loading:false}];`;
(async()=>{
 const result=await build({stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import{MemoryRouter}from'react-router-dom';import{DatasetVisitLinksPage}from'./src/pages/dataset/DatasetVisitLinksPage';window.mutations=[];window.otherMutations=0;window.refetches=0;const root=createRoot(document.getElementById('root'));window.mount=(key)=>root.render(<React.StrictMode><MemoryRouter><DatasetVisitLinksPage key={key}/></MemoryRouter></React.StrictMode>);window.mount(0);`,resolveDir:path.join(root,'apps/web'),loader:'tsx'},bundle:true,write:false,format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"test"'},plugins:[{name:'fixtures',setup(b){
 b.onResolve({filter:/features\/dataset\/hooks$/},()=>({path:'data',namespace:'fixture'}));
 b.onResolve({filter:/features\/guide\/hooks$/},()=>({path:'guide',namespace:'fixture'}));
 b.onResolve({filter:/DatasetVisitLinksMap$/},()=>({path:'map',namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},({path:p})=>({contents:p==='data'?hooks:p==='guide'?'export const useGuideLiveLocations=()=>({locations:[]});':'export const DatasetVisitLinksMap=()=>null;',loader:'js',resolveDir:path.join(root,'apps/web')}));
 }}]});
 const browser=await puppeteer.launch({headless:true,executablePath:process.env.P01_CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try{
  const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setRequestInterception(true);page.on('request',r=>r.abort());
  await page.setContent('<div id="root"></div>');await page.addScriptTag({content:result.outputFiles[0].text});
  await page.waitForSelector('select');
  const settle=()=>page.evaluate(()=>new Promise(r=>setTimeout(r,150)));
  await settle();assert.equal(await page.evaluate(()=>window.mutations.length),0);
  await page.select('select','south');await settle();
  await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='연결 완료').click());await settle();
  await page.evaluate(()=>window.mount(1));await settle();
  assert.equal(await page.evaluate(()=>window.mutations.length+window.otherMutations),0);
  await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='중부 방문 분석').click());
  await page.waitForFunction(()=>window.refetches===2);
  assert.equal(await page.evaluate(()=>window.mutations.length),1);
  assert.deepEqual(errors,[]);
  console.log('PASS: empty-page mount/StrictMode, region/tab changes and remount do not mutate; explicit analyze invokes one mutation and refreshes both queries');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
