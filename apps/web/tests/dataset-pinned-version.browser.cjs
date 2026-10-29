// Real read-only page in an offline browser, using actual service-produced synthetic snapshots.
const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const {createRequire}=require('node:module');
const root=path.resolve(__dirname,'../../..');const web=createRequire(path.join(root,'apps/web/package.json'));
const {build}=createRequire(web.resolve('vite'))('esbuild');
const puppeteer=createRequire(path.join(root,'apps/api/package.json'))('puppeteer');
const fixture=JSON.parse(fs.readFileSync(path.join(root,'tmp/artifacts/p023/browser-fixture.json'),'utf8'));
const hooks=`import{useEffect,useState}from'react';const snapshots=${JSON.stringify({2:fixture.tree,3:fixture.updated})};
export function useCatalogPinnedVersion(target){const [state,setState]=useState({loading:!!target});const [retry,setRetry]=useState(0);const key=JSON.stringify(target);
 useEffect(()=>{if(!target){setState({loading:false});return;}window.reads.push(target);setState({loading:true});let active=true;
 const timer=setTimeout(()=>{if(!active)return;setState(window.fail?{loading:false,error:Error('synthetic failure')}:{loading:false,data:{catalogPinnedVersion:snapshots[target.number]}})},80);
 return()=>{active=false;clearTimeout(timer)}},[key,retry]);return {...state,refetch:()=>{setRetry(value=>value+1);return Promise.resolve()}};}
export function useSaveCatalogSourceContent(){window.mutations++;throw Error('MUTATION_FORBIDDEN')}
export function useAdoptCatalogPlacementLatest(){window.mutations++;throw Error('MUTATION_FORBIDDEN')}`;
(async()=>{
 const bundle=await build({stdin:{contents:`import React from'react';import{createRoot}from'react-dom/client';import{MemoryRouter,useNavigate}from'react-router-dom';import{DatasetPinnedVersionPage}from'./src/pages/dataset/DatasetPinnedVersionPage';
 function NavigationBridge(){const navigate=useNavigate();window.historyBack=()=>navigate(-1);window.historyForward=()=>navigate(1);return <DatasetPinnedVersionPage/>;}
 window.reads=[];window.mutations=0;window.fail=false;createRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={[${JSON.stringify('/dataset/versions?kind=JOURNEY&id='+fixture.rootId+'&version=2')}]}><NavigationBridge/></MemoryRouter>);`,resolveDir:path.join(root,'apps/web'),loader:'tsx'},bundle:true,write:false,format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"test"'},plugins:[{name:'pinned-fixture',setup(b){b.onResolve({filter:/features\/dataset\/catalog-pinned-hooks$/},()=>({path:'fixture',namespace:'pinned'}));b.onLoad({filter:/.*/,namespace:'pinned'},()=>({contents:hooks,loader:'js',resolveDir:path.join(root,'apps/web')}));}}]});
 const browser=await puppeteer.launch({headless:true,executablePath:process.env.P01_CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try{
 const page=await browser.newPage();const errors=[];const requests=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setRequestInterception(true);page.on('request',r=>{requests.push(r.url());r.abort()});
 await page.setContent('<div id="root"></div>');await page.addScriptTag({content:bundle.outputFiles[0].text});
 await page.waitForFunction(()=>document.body.textContent.includes('조회 기준:'));
 let text=await page.$eval('body',el=>el.textContent);assert.ok(text.includes('60분'));assert.ok(!text.includes('45분'));assert.ok(text.includes('명시적 비움 (null)'));assert.ok(text.includes('미정 참조'));assert.ok(text.includes('자정 기준 분): 0'));
 assert.equal(await page.$$eval('h2',els=>els.length),8);assert.equal(await page.evaluate(()=>window.reads.length),1);
 const input=async(value)=>page.evaluate(value=>{const el=[...document.querySelectorAll('label')].find(x=>x.textContent==='버전').querySelector('input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}))},value);
 const submit=()=>page.$eval('form',form=>form.requestSubmit());
 await input('3');assert.equal(await page.evaluate(()=>window.reads.length),1);assert.ok((await page.$eval('body',el=>el.textContent)).includes('60분'));
 await submit();await page.waitForFunction(()=>document.body.textContent.includes('45분'));
 assert.equal(await page.evaluate(()=>window.reads.at(-1).number),3);
 await page.evaluate(()=>window.historyBack());await page.waitForFunction(()=>window.reads.at(-1).number===2&&!document.body.textContent.includes('45분'),{timeout:3000});
 assert.equal(await page.$eval('label:last-of-type input',el=>el.value),'2');
 await page.evaluate(()=>window.historyForward());await page.waitForFunction(()=>window.reads.at(-1).number===3&&document.body.textContent.includes('45분'),{timeout:3000});
 assert.equal(await page.$eval('label:last-of-type input',el=>el.value),'3');
 await input('2');await submit();await page.waitForFunction(()=>document.body.textContent.includes('조회 기준:')&&!document.body.textContent.includes('45분'));
 await page.evaluate(()=>window.fail=true);await input('3');await submit();await page.waitForFunction(()=>document.body.textContent.includes('조회하지 못했습니다'));
 assert.equal(await page.$eval('label:last-of-type input',el=>el.value),'3');
 const failedReads=await page.evaluate(()=>window.reads.length);
 await page.evaluate(()=>window.fail=false);await submit();await page.waitForFunction(()=>document.body.textContent.includes('45분'));
 assert.equal(await page.evaluate(()=>window.reads.length),failedReads+1,'same-version retry must issue a new read');
 await input('2');await submit();await page.waitForFunction(()=>document.body.textContent.includes('조회 기준:')&&!document.body.textContent.includes('45분'));
 const readCount=await page.evaluate(()=>window.reads.length);await input('0');await submit();await page.waitForFunction(()=>document.body.textContent.includes('양의 정수'));
 assert.equal(await page.evaluate(()=>window.reads.length),readCount);assert.equal(await page.evaluate(()=>window.mutations),0);
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
 console.log('PASS: actual fixed-version page; nested/repeated rows; explicit version selection; null/unresolved/zero; browser back/forward and same-version failure retry; input retention; invalid target rejected; zero mutations and no network.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
