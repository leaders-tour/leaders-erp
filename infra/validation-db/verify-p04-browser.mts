import {verifyP04OperatorBrowser}from'./verify-p04-operator-browser.mjs';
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
    const bundle = await build({ stdin: { contents: `import React from'react';import{createRoot}from'react-dom/client';import{MemoryRouter,Routes,Route}from'react-router-dom';import{ApolloClient,ApolloProvider,InMemoryCache,HttpLink}from'@apollo/client';import{DatasetTelemetryWorkspacePage}from'./src/pages/dataset/DatasetTelemetryWorkspacePage';import{AppLayout}from'./src/components/layout/AppLayout';const client=new ApolloClient({link:new HttpLink({uri:window.location.origin+'/graphql'}),cache:new InMemoryCache()});createRoot(document.getElementById('root')).render(<ApolloProvider client={client}><MemoryRouter initialEntries={['/dataset/telemetry']}><Routes><Route element={<AppLayout/>}><Route path='/dataset/telemetry' element={<DatasetTelemetryWorkspacePage/>}/></Route></Routes></MemoryRouter></ApolloProvider>);`, resolveDir: path.join(root, 'apps/web'), loader: 'tsx' }, bundle: true, write: false, format: 'iife', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"test"', 'import.meta.env': '{}' }, plugins: [{ name: 'offline-map-auth', setup(b: any) { b.onResolve({ filter: /features\/auth\/context$|\.\.\/auth\/context$/ }, () => ({ path: 'auth', namespace: 'stub' })); b.onResolve({ filter: /\.\/DatasetPlaceMap$|\.\/DatasetPlaceFormMap$/ }, () => ({ path: 'map', namespace: 'map' })); b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: `export const useAuth=()=>({employee:${JSON.stringify({ id: employee.id, name:'로컬 검증 관리자',email:'local@example.invalid',role: 'ADMIN' })}});`, loader: 'js' })); b.onLoad({ filter: /.*/, namespace: 'map' }, () => ({ contents: "export const DatasetPlaceMap=()=>null;export const DatasetPlaceFormMap=()=>null;", loader: 'js' })); } }] });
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
            res.end('<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+styles.css+'</style><div id="root"></div><script src="/bundle.js"></script>');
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
        const page = await browser.newPage();await page.evaluateOnNewDocument(()=>localStorage.setItem('tour-erp:sidebar-collapsed','false'));await page.setViewport({width:1440,height:1050});const errors: string[] = [], external: string[] = [];
        page.on('pageerror', (e: any) => errors.push(e.message));
        await page.setRequestInterception(true);
        page.on('request', (r: any) => { if (r.url().startsWith(origin + '/') || r.url().startsWith('data:'))
            r.continue();
        else {
            external.push(r.url());
            r.abort();
        } });
        await page.goto(origin+'/dataset/telemetry');await verifyP04OperatorBrowser(page,db,fixture,occurrenceId,()=>{failNextDerivation=true;});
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
