import {verifyP04LocalBrowserFlows}from'./verify-p04-local-browser-flows.mjs';
// Real browser -> local HTTP GraphQL -> real disposable MySQL. Authentication is a synthetic local employee context.
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { catalogResolver } from '../../apps/api/src/modules/catalog/catalog.resolver';
export async function verifyP04Browser(db: any, employee: any, occurrenceId: string, fixture?:any) {
    if (process.env.P02_TEST_DATABASE !== 'leaders_validation_p02_test')
        throw Error('Disposable local wrapper required');
    const root = path.resolve(import.meta.dirname, '../..'), web = createRequire(path.join(root, 'apps/web/package.json')), api = createRequire(path.join(root, 'apps/api/package.json'));
    const { build } = createRequire(web.resolve('vite'))('esbuild'), puppeteer = api('puppeteer'), { buildSchema, graphql } = api('graphql');
    const dir = path.join(root, 'apps/api/src/schema'), schema = buildSchema(fs.readdirSync(dir).filter(n => n.endsWith('.graphql')).map(n => fs.readFileSync(path.join(dir, n), 'utf8')).join('\n'));
    const rootValue = Object.fromEntries(Object.entries({ ...catalogResolver.Query, ...catalogResolver.Mutation }).map(([name, fn]) => [name, (args: any, ctx: any) => (fn as any)(null, args, ctx)]));
    const bundle = await build({ stdin: { contents: `import React from'react';import{createRoot}from'react-dom/client';import{MemoryRouter,Routes,Route}from'react-router-dom';import{ApolloClient,ApolloProvider,InMemoryCache,HttpLink}from'@apollo/client';import{DatasetTelemetryWorkspacePage}from'./src/pages/dataset/DatasetTelemetryWorkspacePage';const client=new ApolloClient({link:new HttpLink({uri:window.location.origin+'/graphql'}),cache:new InMemoryCache()});createRoot(document.getElementById('root')).render(<ApolloProvider client={client}><MemoryRouter initialEntries={['/dataset/places/new']}><Routes><Route path='/dataset/places/new' element={<DatasetTelemetryWorkspacePage/>}/><Route path='/dataset/places' element={<DatasetTelemetryWorkspacePage/>}/></Routes></MemoryRouter></ApolloProvider>);`, resolveDir: path.join(root, 'apps/web'), loader: 'tsx' }, bundle: true, write: false, format: 'iife', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"test"', 'import.meta.env': '{}' }, plugins: [{ name: 'offline-map-auth', setup(b: any) { b.onResolve({ filter: /features\/auth\/context$|\.\.\/auth\/context$/ }, () => ({ path: 'auth', namespace: 'stub' })); b.onResolve({ filter: /\.\/DatasetPlaceMap$|\.\/DatasetPlaceFormMap$/ }, () => ({ path: 'map', namespace: 'map' })); b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: `export const useAuth=()=>({employee:${JSON.stringify({ id: employee.id, role: 'ADMIN' })}});`, loader: 'js' })); b.onLoad({ filter: /.*/, namespace: 'map' }, () => ({ contents: "export const DatasetPlaceMap=()=>null;export const DatasetPlaceFormMap=()=>null;", loader: 'js' })); } }] });
    const styles=await web('postcss')([web('tailwindcss')({content:[path.join(root,'apps/web/src/**/*.{ts,tsx}')],theme:{extend:{}},plugins:[]})]).process(fs.readFileSync(path.join(root,'apps/web/src/styles/globals.css'),'utf8'),{from:undefined});
    let failNextDerivation=false;const browserDb=db.$extends({query:{catalogTelemetrySegmentVersion:{async create({args,query}:any){if(failNextDerivation){failNextDerivation=false;throw Error('INJECTED_UI_DERIVATION_FAILURE');}return query(args);}}}});
    const operations: string[] = [];
    const server = createServer(async (req, res) => { try {
        if (req.method === 'POST' && req.url === '/graphql') {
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
            const result = await graphql({ schema, rootValue, contextValue: { prisma: browserDb, employee }, source: body.query, variableValues: body.variables, operationName: body.operationName });
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify(result));
        }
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
            res.end('<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+styles.css+'</style><div id="root" style="padding:24px"></div><script src="/bundle.js"></script>');
        }
    }
    catch {
        res.statusCode = 500;
        res.end('Local verification failed');
    } });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address() as {
        port: number;
    };
    const origin = `http://127.0.0.1:${address.port}`;
    let browser;
    try {
        browser = await puppeteer.launch({ headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
        const page = await browser.newPage();await page.setViewport({width:1440,height:1050});const errors: string[] = [], external: string[] = [];
        page.on('pageerror', (e: any) => errors.push(e.message));
        await page.setRequestInterception(true);
        page.on('request', (r: any) => { if (r.url().startsWith(origin + '/') || r.url().startsWith('data:'))
            r.continue();
        else {
            external.push(r.url());
            r.abort();
        } });
        const before = await db.catalogTelemetryDecision.count();
        await page.goto(origin + '/dataset/telemetry');
        await page.waitForSelector(`[aria-label="분석 선택 ${occurrenceId}"]`);
        const click = async (text: string) => page.evaluate((text: string) => { const button = [...document.querySelectorAll('button')].find(b => b.textContent === text); if (!button || button.disabled) throw Error('Missing/disabled ' + text); button.click(); }, text);
        await page.click(`[aria-label="지도 표시 ${occurrenceId}"]`);
        assert.equal(await page.$eval(`[aria-label="분석 선택 ${occurrenceId}"]`,(e:any)=>e.checked),false,'map selection must not select analysis');
        await page.click(`[aria-label="분석 선택 ${occurrenceId}"]`);
        await click('선택 1개 변경 비교');
        await page.waitForFunction(()=>document.body.textContent.includes('변경 전후 비교'));
        assert.equal(await db.catalogTelemetryDecision.count(),before,'comparison is read-only');
        await page.evaluate(()=>{const el=document.querySelector('[aria-label="변경 사유"]') as HTMLInputElement;Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(el,'P04 HTTP local confirmation');el.dispatchEvent(new Event('input',{bubbles:true}));});
        await click('상세 열기');
        // Select the first occurrence explicitly; the list ordering is independent of selection.
        await page.evaluate((id:string)=>{const tr=document.querySelector(`[aria-label="분석 선택 ${id}"]`)!.closest('tr')!;([...tr.querySelectorAll('button')].find(b=>b.textContent==='상세 열기') as HTMLButtonElement).click();},occurrenceId);
        await page.waitForFunction((id:string)=>document.body.textContent.includes('방문 상세 · '+id),{},occurrenceId);
        await click('보류 준비');
        await page.waitForFunction(()=>document.body.textContent.includes('검토한 작업: GPS_DECIDE'));
        assert.equal(await db.catalogTelemetryDecision.count(),before,'prepare is read-only');
        await click('검토한 변경 저장');
        await page.waitForFunction(()=>document.body.textContent.includes('저장했습니다.'));
        const current=await db.catalogTelemetryOccurrence.findUniqueOrThrow({where:{id:occurrenceId}});
        const head=await db.catalogTelemetryDecision.findUniqueOrThrow({where:{occurrenceId_number:{occurrenceId,number:current.latestDecision}}});
        assert.equal((head.content as any).manual.hold.value,true);assert.equal(head.employeeId,employee.id);assert.equal(await db.catalogTelemetryDecision.count(),before+1);
        await page.reload();await page.waitForSelector(`[aria-label="분석 선택 ${occurrenceId}"]`);
        assert.ok(await db.catalogFollowup.count({where:{kind:'REBUILD_TELEMETRY',status:'PENDING'}}));
        if(fixture)await verifyP04LocalBrowserFlows(page,db,fixture,()=>{failNextDerivation=true;});
        await page.screenshot({path:path.join(root,'tmp/artifacts/validation-db/p04-browser.png'),fullPage:true});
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
