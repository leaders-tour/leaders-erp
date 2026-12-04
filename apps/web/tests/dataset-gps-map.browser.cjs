// Real map rendering decisions with the Google SDK replaced; no external requests.
const assert=require('node:assert/strict');
const path=require('node:path');
const {createRequire}=require('node:module');
const root=path.resolve(__dirname,'../../..');
const web=createRequire(path.join(root,'apps/web/package.json'));
const {build}=createRequire(web.resolve('vite'))('esbuild');
const puppeteer=createRequire(path.join(root,'apps/api/package.json'))('puppeteer');
(async()=>{
 const result=await build({stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import{DatasetRouteObservationsMap}from'./src/pages/dataset/DatasetRouteObservationsMap';import{DatasetRouteObservationPlayback}from'./src/pages/dataset/DatasetRouteObservationPlayback';
window.google={maps:{Size:class{},Point:class{}}};
const points=[{lat:0,lng:0},{lat:0,lng:0.1}];const gap={kind:'GAP',path:points};
createRoot(document.getElementById('root')).render(<><DatasetRouteObservationsMap observations={[{id:'selected',status:'AUTO',path:points,segments:[gap]},{id:'other',status:'AUTO',path:points,segments:[gap]}]} selectedObservationId="selected" selectedSegments={[gap]} focus="fit-all" onSelectObservation={()=>{}}/><DatasetRouteObservationPlayback departedAt="2026-01-01T00:00:00Z" arrivedAt="2026-01-01T01:00:00Z" segments={[]} summary={{gapMinutes:0,stayMinutes:0,evidenceMissing:true}} playAtMs={0} playing={false} speed={10} onScrub={()=>{}} onTogglePlay={()=>{}} onSpeedChange={()=>{}}/></>);`,resolveDir:path.join(root,'apps/web'),loader:'tsx'},bundle:true,write:false,format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"test"'},plugins:[{name:'offline-maps',setup(b){
 b.onResolve({filter:/^@react-google-maps\/api$/},()=>({path:'maps',namespace:'fixture'}));
 b.onResolve({filter:/google-maps-loader$/},()=>({path:'loader',namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},({path:p})=>({contents:p==='maps'?`import React from 'react';export const useGoogleMap=()=>null;export const GoogleMap=({children})=><div>{children}</div>;export const MarkerF=()=>null;export const PolylineF=({options})=><i data-polyline={JSON.stringify(options)}/>;`:`export const DEFAULT_GOOGLE_MAP_TYPE_ID='hybrid';export const useGoogleMapsLoader=()=>({isLoaded:true});`,loader:'jsx',resolveDir:path.join(root,'apps/web')}));
 }}]});
 const browser=await puppeteer.launch({headless:true,executablePath:process.env.P01_CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try{
  const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.setRequestInterception(true);page.on('request',r=>r.abort());
  await page.setContent('<div id="root"></div>');await page.addScriptTag({content:result.outputFiles[0].text});await page.waitForSelector('[data-polyline]');
  const lines=await page.$$eval('[data-polyline]',els=>els.map(e=>JSON.parse(e.dataset.polyline)));
  assert.equal(lines.length,2);assert.ok(lines.every(o=>o.strokeOpacity===0&&o.icons.length===1));
  assert.ok(await page.evaluate(()=>document.body.textContent.includes('원시 경로 근거 미확인')));
  assert.deepEqual(errors,[]);console.log('PASS: selected and nonselected GAP strokes both dashed; legacy evidence explicitly unknown; offline browser');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
