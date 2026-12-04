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
 const bundle=await build({stdin:{contents:`import React from'react';import{createRoot}from'react-dom/client';import{ApolloClient,ApolloProvider,InMemoryCache,ApolloLink,Observable}from'@apollo/client';import{MemoryRouter,useNavigate}from'react-router-dom';import{DatasetPinnedVersionPage}from'./src/pages/dataset/DatasetPinnedVersionPage';
 function NavigationBridge(){const navigate=useNavigate();window.historyBack=()=>navigate(-1);window.historyForward=()=>navigate(1);return <DatasetPinnedVersionPage/>;}
 window.reads=[];window.mutations=0;window.fail=false;createRoot(document.getElementById('root')).render(<ApolloProvider client={new ApolloClient({cache:new InMemoryCache(),link:new ApolloLink(op=>new Observable(observer=>{if(op.operationName!=='HistoryTarget'||op.variables.kind!=='JOURNEY'||op.variables.id!==${JSON.stringify(fixture.rootId)})throw Error('Unexpected read');observer.next({data:{catalogHistoryTarget:{currentVersionNumber:3,versions:[3,2].map(number=>({number,recordedAt:'2026-11-20T12:00:00Z',reason:'테스트'}))}}});observer.complete();}))})}><MemoryRouter initialEntries={[${JSON.stringify('/dataset/versions?kind=JOURNEY&id='+fixture.rootId+'&version=2')}]}><NavigationBridge/></MemoryRouter></ApolloProvider>);`,resolveDir:path.join(root,'apps/web'),loader:'tsx'},bundle:true,write:false,format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"test"'},plugins:[{name:'pinned-fixture',setup(b){b.onResolve({filter:/features\/dataset\/catalog-pinned-hooks$/},()=>({path:'fixture',namespace:'pinned'}));b.onLoad({filter:/.*/,namespace:'pinned'},()=>({contents:hooks,loader:'js',resolveDir:path.join(root,'apps/web')}));}}]});
 const browser=await puppeteer.launch({headless:true,executablePath:process.env.P01_CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try{
 const page=await browser.newPage();const errors=[];const requests=[];page.on('pageerror',e=>errors.push(e.message));
 await page.setRequestInterception(true);page.on('request',r=>{requests.push(r.url());r.abort()});
 await page.setContent('<div id="root"></div>');await page.addScriptTag({content:bundle.outputFiles[0].text});
 const result=version=>page.waitForFunction(v=>document.body.textContent.includes('버전 '+v+' · 기본정보')&&!!document.querySelector('[aria-label="저장된 버전 내용"]'),{},version);
 const choose=version=>page.click('ul[aria-label="저장된 버전"] a[href$="version='+version+'"]');
 const input=value=>page.evaluate(value=>{const el=[...document.querySelectorAll('label')].find(x=>x.textContent==='버전').querySelector('input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}))},value);
 const submit=()=>page.$eval('form',form=>form.requestSubmit());
 await result(2);
 const text=await page.$eval('body',el=>el.textContent);
 for(const expected of ['60분','명시적 비움 (null)','미정 참조'])assert.ok(text.includes(expected),expected);
 assert.ok(!text.includes('45분'));
 assert.ok(await page.$$eval('dt',els=>els.some(e=>e.textContent.includes('자정 기준 분')&&e.nextElementSibling.textContent.startsWith('0'))));
 assert.equal(await page.$$eval('a',els=>els.filter(a=>a.textContent==='원본 데이터 보기').length),8);
 assert.equal(await page.evaluate(()=>window.reads.length),1);
 await page.waitForSelector('ul[aria-label="저장된 버전"]');assert.equal(await page.$('form input'),null);
 assert.equal(await page.$$eval('li a[aria-current]',els=>els.length),1);
 assert.equal(await page.evaluate(()=>window.reads.length),1);
 await choose(3);await result(3);assert.ok((await page.$eval('body',el=>el.textContent)).includes('45분'));
 await page.evaluate(()=>window.historyBack());await result(2);
 await page.evaluate(()=>window.historyForward());await result(3);
 assert.match(await page.$eval('li a[aria-current]',el=>el.textContent),/최신.*조회 중/);
 await page.evaluate(()=>window.fail=true);await choose(2);
 await page.waitForFunction(()=>document.body.textContent.includes('조회하지 못했습니다'));
 const failedReads=await page.evaluate(()=>window.reads.length);
 await page.evaluate(()=>window.fail=false);await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='다시 조회').click());await result(2);
 assert.equal(await page.evaluate(()=>window.reads.length),failedReads+1);
 await page.evaluate(()=>[...document.querySelectorAll('a')].find(a=>a.textContent==='다른 원본 조회').click());await page.waitForSelector('form');
 await input('0');await submit();await page.waitForFunction(()=>document.body.textContent.includes('1 이상의 정수'));
 assert.equal(await page.evaluate(()=>window.mutations),0);
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
 console.log('PASS: actual fixed-version page; nested/repeated rows; explicit version selection; null/unresolved/zero; browser back/forward and same-version failure retry; input retention; invalid target rejected; zero mutations and no network.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
