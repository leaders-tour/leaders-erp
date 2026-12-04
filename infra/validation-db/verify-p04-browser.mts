import {previewGuideSearch} from './preview-guide-search.mjs';
import {verifyP04OperatorBrowser}from'./verify-p04-operator-browser.mjs';
// Real browser -> local HTTP GraphQL -> real disposable MySQL. Authentication is a synthetic local employee context.
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { accommodationResolver } from '../../apps/api/src/modules/accommodation/accommodation.resolver';
import { catalogResolver } from '../../apps/api/src/modules/catalog/catalog.resolver';
export async function verifyP04Browser(db: any, employee: any, occurrenceId: string, fixture?:any, options: { preview?: boolean; mapFailure?: boolean; check?: (page:any,origin:string)=>Promise<void>; failElementContext?:()=>boolean } = {}) {
    if (!['leaders_validation_p02_test','leaders_validation_p04_preview'].includes(process.env.P02_TEST_DATABASE ?? ''))
        throw Error('Disposable local wrapper required');
    if (options.preview && (process.env.P04_SCREEN_PREVIEW !== 'enabled' || process.env.P02_TEST_DATABASE !== 'leaders_validation_p04_preview')) throw Error('Dedicated local preview database required');
    const root = path.resolve(import.meta.dirname, '../..'), web = createRequire(path.join(root, 'apps/web/package.json')), api = createRequire(path.join(root, 'apps/api/package.json'));
    const { build } = createRequire(web.resolve('vite'))('esbuild'), puppeteer = api('puppeteer'), { buildSchema, graphql } = api('graphql');
    const dir = path.join(root, 'apps/api/src/schema'), schema = buildSchema(fs.readdirSync(dir).filter(n => n.endsWith('.graphql')).map(n => fs.readFileSync(path.join(dir, n), 'utf8')).join('\n'));
    const rootValue = Object.fromEntries(Object.entries({ ...accommodationResolver.Query, ...catalogResolver.Query, ...catalogResolver.Mutation }).map(([name, fn]) => [name, (args: any, ctx: any) => (fn as any)(null, args, ctx)]));
    if (options.preview) Object.assign(rootValue, previewGuideSearch);
    // Preview loads only the public browser Maps key, never application/server credentials.
    const keyLine = options.preview ? fs.readFileSync(path.join(root,'apps/web/.env'),'utf8').split('\n').find(line => /^\s*VITE_GOOGLE_MAPS_API_KEY\s*=/.test(line)) : undefined;
    const previewKey = options.mapFailure ? 'synthetic-browser-test-key' : keyLine?.slice(keyLine.indexOf('=')+1).trim().replace(/^['"]|['"]$/g,'') ?? '';
    const bundle = await build({ stdin: { contents: `import React from'react';import{createRoot}from'react-dom/client';import{DatasetProjectVisitImportPage}from'./src/pages/dataset/DatasetProjectVisitImportPage';import{DatasetRouteDetailPage}from'./src/pages/dataset/DatasetRouteDetailPage';import{createBrowserRouter,createRoutesFromElements,RouterProvider,Route,Navigate}from'react-router-dom';import{trackPageReturns}from'./src/app/page-back';import{ApolloClient,ApolloProvider,InMemoryCache,HttpLink}from'@apollo/client';import{CatalogJobResultRoute}from'./src/features/dataset/CatalogJobResultPanel';import{DatasetCompositionPage}from'./src/pages/dataset/DatasetCompositionPage';import{DatasetCsvPage}from'./src/pages/dataset/DatasetCsvPage';import{DatasetBulkPage}from'./src/pages/dataset/DatasetBulkPage';import{DatasetHistoryPage}from'./src/pages/dataset/DatasetHistoryPage';import{DatasetTemporaryElementsPage}from'./src/pages/dataset/DatasetTemporaryElementsPage';import{DatasetAdoptionPage}from'./src/pages/dataset/DatasetAdoptionPage';import{DatasetUsagePage}from'./src/pages/dataset/DatasetUsagePage';import{DatasetPinnedVersionPage}from'./src/pages/dataset/DatasetPinnedVersionPage';import{DatasetElementsPage}from'./src/pages/dataset/DatasetElementsPage';import{DatasetBlocksPage}from'./src/pages/dataset/DatasetBlocksPage';import{DatasetTemplatesPage}from'./src/pages/dataset/DatasetTemplatesPage';import{DatasetTelemetryWorkspacePage}from'./src/pages/dataset/DatasetTelemetryWorkspacePage';import{DatasetPlaceWorkspacePage}from'./src/pages/dataset/DatasetPlaceWorkspacePage';import{DatasetPlaceSamplesPage}from'./src/pages/dataset/DatasetPlaceSamplesPage';import{DatasetVisitLinksPage}from'./src/pages/dataset/DatasetVisitLinksPage';import{DatasetRouteObservationsPage}from'./src/pages/dataset/DatasetRouteObservationsPage';import{AppLayout}from'./src/components/layout/AppLayout';import{AccommodationDetailPage}from'./src/pages/AccommodationDetailPage';const client=new ApolloClient({link:new HttpLink({uri:window.location.origin+'/graphql'}),cache:new InMemoryCache()});const router=createBrowserRouter(createRoutesFromElements(<Route element={<AppLayout/>}><Route path='/dataset/telemetry' element={<DatasetTelemetryWorkspacePage/>}/><Route path='/dataset/telemetry/routes' element={<DatasetTelemetryWorkspacePage/>}/><Route path='/dataset/templates' element={<DatasetTemplatesPage/>}/><Route path='/dataset/blocks' element={<DatasetBlocksPage/>}/><Route path='/dataset/jobs' element={<CatalogJobResultRoute/>}/><Route path='/dataset/composition-import' element={<DatasetCompositionPage/>}/><Route path='/dataset/import' element={<DatasetCsvPage/>}/><Route path='/dataset/bulk' element={<DatasetBulkPage/>}/><Route path='/dataset/history' element={<DatasetHistoryPage/>}/><Route path='/dataset/temporary-elements' element={<DatasetTemporaryElementsPage/>}/><Route path='/dataset/adoption' element={<DatasetAdoptionPage/>}/><Route path='/dataset/usage' element={<DatasetUsagePage/>}/><Route path='/dataset/versions' element={<DatasetPinnedVersionPage/>}/><Route path='/dataset/workspace' element={<Navigate to='/dataset/elements' replace/>}/><Route path='/dataset/elements/:elementId?' element={<DatasetElementsPage/>}/><Route path='/dataset/places' element={<DatasetPlaceWorkspacePage/>}/><Route path='/accommodations/:accommodationId' element={<AccommodationDetailPage/>}/><Route path='/dataset/places/from-project' element={<DatasetProjectVisitImportPage/>}/><Route path='/dataset/places/routes/:routeId' element={<DatasetRouteDetailPage/>}/><Route path='/dataset/places/from-samples' element={<DatasetPlaceSamplesPage/>}/><Route path='/dataset/places/visit-links' element={<DatasetVisitLinksPage/>}/><Route path='/dataset/places/route-observations' element={<DatasetRouteObservationsPage/>}/><Route path='/dataset/places/new' element={<DatasetPlaceWorkspacePage/>}/><Route path='/dataset/places/regions/new' element={<DatasetPlaceWorkspacePage/>}/><Route path='/dataset/places/regions/:regionId/edit' element={<DatasetPlaceWorkspacePage/>}/><Route path='/dataset/places/:placeId/edit' element={<DatasetPlaceWorkspacePage/>}/><Route path='*' element={<div style={{padding:32}}>검증 화면은 방문·경로·장소·일정요소을 제공합니다. <a href='/dataset/telemetry'>P04로 돌아가기</a></div>}/></Route>));const track=trackPageReturns(router.state.location);router.subscribe(s=>track(s.location,s.historyAction));createRoot(document.getElementById('root')).render(<ApolloProvider client={client}><RouterProvider router={router}/></ApolloProvider>);`, resolveDir: path.join(root, 'apps/web'), loader: 'tsx' }, bundle: true, write: false, format: 'iife', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"test"', 'import.meta.env': JSON.stringify({VITE_GOOGLE_MAPS_API_KEY:previewKey}) }, plugins: [{ name: 'offline-map-auth', setup(b: any) { b.onResolve({ filter: /features\/auth\/context$|\.\.\/auth\/context$/ }, () => ({ path: 'auth', namespace: 'stub' })); if (!options.preview) b.onResolve({ filter: /\.\/DatasetPlaceMap$|\.\/DatasetPlaceFormMap$/ }, () => ({ path: 'map', namespace: 'map' })); b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: `export const useAuth=()=>({employee:${JSON.stringify({ id: employee.id, name:'로컬 검증 관리자',email:'local@example.invalid',role: 'ADMIN' })}});`, loader: 'js' })); b.onLoad({ filter: /.*/, namespace: 'map' }, () => ({ contents: "export const DatasetPlaceMap=()=>null;export const DatasetPlaceFormMap=()=>null;", loader: 'js' })); } }] });
    const styles=await web('postcss')([web('tailwindcss')({content:[path.join(root,'apps/web/src/**/*.{ts,tsx}')],theme:{extend:{}},plugins:[]})]).process(fs.readFileSync(path.join(root,'apps/web/src/styles/globals.css'),'utf8'),{from:undefined});
    let failNextDerivation=false;const browserDb=db.$extends({query:{catalogTelemetrySegmentVersion:{async create({args,query}:any){if(failNextDerivation){failNextDerivation=false;throw Error('INJECTED_UI_DERIVATION_FAILURE');}return query(args);}}}});
    const transferFile=path.join(root,'tmp/artifacts/validation-db/p04-transfer-source.json');
    const transferSnapshot=options.preview&&fs.existsSync(transferFile)?JSON.parse(fs.readFileSync(transferFile,'utf8')):null;
    const telemetryTransferReader=transferSnapshot?async(scope:{projectId:string;sourceUserId:string;from:number;to:number})=>transferSnapshot.logs.filter((p:any)=>p.project_id===scope.projectId&&p.user_id===scope.sourceUserId&&Number(p.timestamp)>=scope.from&&Number(p.timestamp)<=scope.to):undefined;
    const operations: string[] = [];
    const server = createServer(async (req, res) => { try {
        if (req.method === 'POST' && req.url === '/graphql') {
            if (!req.headers['content-type']?.startsWith('application/json') || req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) {res.statusCode=403;res.end('Forbidden');return;}
            const chunks = [];
            let size = 0;
            for await (const chunk of req) {
                size += chunk.length;
                if (size > 1000000)
                    throw Error('oversize');
                chunks.push(chunk);
            }
            const body = JSON.parse(Buffer.concat(chunks).toString());
            operations.push(body.operationName);
            if(body.operationName==='CatalogElementListContext'&&options.failElementContext?.()){
                res.setHeader('Content-Type','application/json');
                res.end(JSON.stringify({data:null,errors:[{message:'Local usage read limit test',extensions:{code:'LIMIT_EXCEEDED'}}]}));
                return;
            }
            const result = await graphql({ schema, rootValue, contextValue: { prisma: browserDb, employee, ...(telemetryTransferReader?{telemetryTransferReader}:{}) }, source: body.query, variableValues: body.variables, operationName: body.operationName });
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify(result));
        }
        else if(req.url==='/text-logo.png'){res.setHeader('Content-Type','image/png');res.end(fs.readFileSync(path.join(root,'apps/web/public/text-logo.png')));}
        else if (req.url === '/bundle.js') {
            res.setHeader('Content-Type', 'text/javascript');
            res.end(bundle.outputFiles[0].text);
        }
        else if (req.url === '/favicon.ico') {
            res.statusCode = 204;
            res.end();
        }
        else {
            res.setHeader('Content-Type', 'text/html');
            res.end('<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+styles.css+'</style>'+ (options.preview ? '<div style="padding:12px 24px;background:#fff6d9;color:#513b00;font-size:14px">로컬 검증 전용 · Supabase 실제 원천은 별도 프로젝트로 구분 · 로컬 기준 사용 · 저장은 운영에 반영되지 않습니다.</div>' : '') +'<div id="root"></div><script>'+ (options.preview ? `localStorage.setItem('tour-erp:sidebar-collapsed','false');const k='catalog.telemetry.v1:${encodeURIComponent(employee.id)}:source';if(!sessionStorage.getItem(k)||sessionStorage.getItem(k+':source-selection')!==${JSON.stringify(fixture?.projectId??'ui-project')}){sessionStorage.setItem(k,JSON.stringify({version:1,tab:'visits',filters:{projectId:${JSON.stringify(fixture?.projectId??'ui-project')},from:'',to:'',placeId:'',regionId:'',status:''},draftFilters:{projectId:${JSON.stringify(fixture?.projectId??'ui-project')},from:'',to:'',placeId:'',regionId:'',status:''},zone:'Asia/Ulaanbaatar',selected:[],mapIds:[],detailId:${JSON.stringify(fixture?.a??'')},policyVersion:'2',scroll:0}));sessionStorage.setItem(k+':source-selection',${JSON.stringify(fixture?.projectId??'ui-project')});}` : '') +'</script><script src="/bundle.js"></script>');
        }
    }
    catch {
        res.statusCode = 500;
        res.end('Local verification failed');
    } });
    await new Promise<void>((resolve,reject) => { server.once('error',reject);server.listen(options.preview ? 4178 : 0, '127.0.0.1', resolve); });
    const address = server.address() as {
        port: number;
    };
    const origin = `http://127.0.0.1:${address.port}`;
    if (options.preview) {
        console.log(`P04_PREVIEW_READY ${origin}/dataset/telemetry`);
        await new Promise<void>(resolve=>{process.once('SIGINT',resolve);process.once('SIGTERM',resolve);});
        await new Promise<void>(resolve=>server.close(()=>resolve()));return;
    }
    let browser;
    try {
        browser = await puppeteer.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
        const page = await browser.newPage();await page.evaluateOnNewDocument(()=>localStorage.setItem('tour-erp:sidebar-collapsed','false'));await page.setViewport({width:1440,height:1050});const errors: string[] = [], external: string[] = [];
        if(options.mapFailure) await page.evaluateOnNewDocument((employeeId:string)=>{const filters={projectId:'ui-project',from:'',to:'',placeId:'',regionId:'',status:''};sessionStorage.setItem(`catalog.telemetry.v1:${encodeURIComponent(employeeId)}:source`,JSON.stringify({version:1,tab:'visits',filters,draftFilters:filters,zone:'Asia/Ulaanbaatar',selected:[],mapIds:[],detailId:'',policyVersion:'2',scroll:0}));},employee.id);
        page.on('pageerror', (e: any) => errors.push(e.message));
        await page.setRequestInterception(true);
        page.on('request', (r: any) => { if(options.mapFailure && r.url().startsWith('https://maps.googleapis.com/maps/api/js?')) {r.respond({status:200,contentType:'application/javascript',body:'setTimeout(()=>window.gm_authFailure?.(),0);'});return;} if (r.url().startsWith(origin + '/') || r.url().startsWith('data:'))
            r.continue();
        else {
            external.push(r.url());
            r.abort();
        } });
        if(options.check){
            await options.check(page,origin);
            assert.deepEqual(errors,[]);
            assert.deepEqual(external,[]);
            return;
        }
        await page.goto(origin+'/dataset/telemetry');
        if(options.mapFailure){await page.waitForSelector('[data-visit-row] button');await page.click('[data-visit-row] button');await page.waitForSelector('.op-evidence-svg');await page.waitForFunction(()=>document.querySelector('.op-map-foot')?.textContent?.includes('배경 지도 연결 실패'));assert.equal(await page.$$('.gm-err-container').then((v:any[])=>v.length),0);assert.deepEqual(external,[]);console.log('PASS Maps auth failure -> usable coordinate map without external network');return;}
        await verifyP04OperatorBrowser(page,db,fixture,occurrenceId,()=>{failNextDerivation=true;});
        assert.deepEqual(errors, []);
        assert.deepEqual(external, []);
        assert.ok(operations.includes('PrepareCatalogCommand') && operations.includes('ExecuteCatalogCommand'));
        console.log('PASS P04 actual Chrome -> loopback HTTP GraphQL -> disposable MySQL: map selection independent; comparison and prepare do not write; manual hold persisted with employee attribution; durable followup retained; page reload; no external network.');
    }
    finally {
        if (browser)
            await browser.close();
        await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
}
