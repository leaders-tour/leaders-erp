// Real browser -> local HTTP GraphQL -> real disposable MySQL. Authentication is a synthetic local employee context.
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { catalogResolver } from '../../apps/api/src/modules/catalog/catalog.resolver';
export async function verifyP03Browser(db: any, employee: any) {
    if (process.env.P02_TEST_DATABASE !== 'leaders_validation_p02_test')
        throw Error('Disposable local wrapper required');
    const root = path.resolve(import.meta.dirname, '../..'), web = createRequire(path.join(root, 'apps/web/package.json')), api = createRequire(path.join(root, 'apps/api/package.json'));
    const { build } = createRequire(web.resolve('vite'))('esbuild'), puppeteer = api('puppeteer'), { buildSchema, graphql } = api('graphql');
    const dir = path.join(root, 'apps/api/src/schema'), schema = buildSchema(fs.readdirSync(dir).filter(n => n.endsWith('.graphql')).map(n => fs.readFileSync(path.join(dir, n), 'utf8')).join('\n'));
    const rootValue = Object.fromEntries(Object.entries({ ...catalogResolver.Query, ...catalogResolver.Mutation }).map(([name, fn]) => [name, (args: any, ctx: any) => (fn as any)(null, args, ctx)]));
    const bundle = await build({ stdin: { contents: `import React from'react';import{createRoot}from'react-dom/client';import{MemoryRouter,Routes,Route}from'react-router-dom';import{ApolloClient,ApolloProvider,InMemoryCache,HttpLink}from'@apollo/client';import{DatasetPlaceWorkspacePage}from'./src/pages/dataset/DatasetPlaceWorkspacePage';const client=new ApolloClient({link:new HttpLink({uri:window.location.origin+'/graphql'}),cache:new InMemoryCache()});createRoot(document.getElementById('root')).render(<ApolloProvider client={client}><MemoryRouter initialEntries={['/dataset/places/new']}><Routes><Route path='/dataset/places/new' element={<DatasetPlaceWorkspacePage/>}/><Route path='/dataset/places/regions/new' element={<DatasetPlaceWorkspacePage/>}/><Route path='/dataset/places/regions/:regionId/edit' element={<DatasetPlaceWorkspacePage/>}/><Route path='/dataset/places' element={<DatasetPlaceWorkspacePage/>}/></Routes></MemoryRouter></ApolloProvider>);`, resolveDir: path.join(root, 'apps/web'), loader: 'tsx' }, bundle: true, write: false, format: 'iife', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"test"', 'import.meta.env': '{}' }, plugins: [{ name: 'offline-map-auth', setup(b: any) { b.onResolve({ filter: /features\/auth\/context$|\.\.\/auth\/context$/ }, () => ({ path: 'auth', namespace: 'stub' })); b.onResolve({ filter: /\.\/DatasetPlaceMap$|\.\/DatasetPlaceFormMap$/ }, () => ({ path: 'map', namespace: 'map' })); b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: `export const useAuth=()=>({employee:${JSON.stringify({ id: employee.id, role: 'STAFF' })}});`, loader: 'js' })); b.onLoad({ filter: /.*/, namespace: 'map' }, () => ({ contents: "export const DatasetPlaceMap=()=>null;export const DatasetPlaceFormMap=()=>null;", loader: 'js' })); } }] });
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
            const result = await graphql({ schema, rootValue, contextValue: { prisma: db, employee }, source: body.query, variableValues: body.variables, operationName: body.operationName });
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify(result));
        }
        else if (req.url === '/bundle.js') {
            res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
            res.end(bundle.outputFiles[0].text);
        }
        else if (req.url === '/favicon.ico') {
            res.statusCode = 204;
            res.end();
        }
        else {
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.end('<div id="root"></div><script src="/bundle.js"></script>');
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
        const page = await browser.newPage(), errors: string[] = [], external: string[] = [];
        page.on('pageerror', (e: any) => errors.push(e.message));
        await page.setRequestInterception(true);
        page.on('request', (r: any) => { if (r.url().startsWith(origin + '/') || r.url().startsWith('data:'))
            r.continue();
        else {
            external.push(r.url());
            r.abort();
        } });
        const before = await db.catalogPlace.count();
        await page.goto(origin + '/dataset/places/new');
        try {
            await page.waitForSelector('[aria-label="장소명"]',{timeout:8000});
        } catch (error) {
            throw Error('Place form did not render. Browser errors: '+errors.join(' | '),{cause:error});
        }
        const input = async (label: string, value: string) => page.evaluate((label: string, value: string) => { const el = document.querySelector(`[aria-label="${label}"]`) as HTMLInputElement | HTMLSelectElement; if (!el)
            throw Error('Missing ' + label); Object.getOwnPropertyDescriptor(el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value')!.set!.call(el, value); el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true })); }, label, value);
        const click = async (text: string) => page.evaluate((text: string) => { const button = [...document.querySelectorAll('button')].find(b => b.textContent === text); if (!button || button.disabled)
            throw Error('Missing/disabled ' + text); button.click(); }, text);
        const hotel = await db.accommodation.findFirstOrThrow();
        await input('장소명', 'HTTP browser saved entrance');
        await input('장소 유형', 'GATE');
        await input('숙소 원본', hotel.id);
        await input('숙소 연결 용도', 'ENTRANCE');
        await input('위도', '0');
        await input('경도', '0');
        await input('변경 사유', 'P03 real HTTP database verification');
        await click('장소 저장 미리보기');
        await page.waitForFunction(() => document.body.textContent.includes('저장 전 고정 비교안'));
        assert.equal(await db.catalogPlace.count(), before, 'Preview must not save the place');
        const executed = page.waitForResponse(response =>
            response.url() === origin + '/graphql' &&
            JSON.parse(response.request().postData() ?? '{}').operationName === 'ExecuteCatalogCommand');
        await click('비교안 저장');
        const result = await (await executed).json();
        assert.equal(result.data?.executeCatalogCommand?.status, 'SUCCEEDED', JSON.stringify(result));
        assert.equal(await db.catalogPlace.count(), before + 1);
        const native = await db.catalogPlace.findFirstOrThrow({ where: { name: 'HTTP browser saved entrance' } });
        const head = await db.catalogContentSource.findUniqueOrThrow({ where: { kind_entityId: { kind: 'PLACE', entityId: native.id } }, include: { currentVersion: true } });
        assert.equal(head.currentVersion.content.accommodationId, hotel.id);
        assert.equal(head.currentVersion.content.lodgingRole, 'ENTRANCE');
        assert.equal(head.currentVersion.content.latitude, 0);
        assert.equal(head.currentVersion.content.coordinateProvenance.origin, 'MANUAL');
        assert.ok(await db.catalogCommandAudit.count({ where: { targetId: native.id } }));
        await page.waitForSelector(`[data-place-id="${native.id}"]`);
        await page.reload();
        await page.waitForSelector('[aria-label="장소명"]');
        const index = await page.evaluate(async () => { const response = await fetch('/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: 'query{catalogPlaceWorkspace}' }) }); return response.json(); });
        assert.ok(index.data.catalogPlaceWorkspace.places.some((r: any) => r.id === native.id && r.content.name === 'HTTP browser saved entrance'));
        assert.deepEqual(errors, []);
        assert.deepEqual(external, []);
        assert.ok(operations.includes('PrepareCatalogCommand') && operations.includes('ExecuteCatalogCommand'));
        console.log('PASS P03 actual browser -> loopback HTTP GraphQL -> disposable MySQL: preview has no save; GATE linked to real accommodation/ENTRANCE; zero coordinates and provenance persisted; audit recorded; fresh GraphQL requery matches. No production/external calls.');
    }
    finally {
        if (browser)
            await browser.close();
        await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
}
