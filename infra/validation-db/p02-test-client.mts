import fs from 'node:fs';import path from 'node:path';import {createRequire}from'node:module';
const root=path.resolve(import.meta.dirname,'../..');
if(process.env.P02_TEST_DATABASE!=='leaders_validation_p02_test')throw Error('P02 tests require the disposable local wrapper');
const password=fs.readFileSync(path.join(root,'tmp/artifacts/validation-db/app-password'),'utf8').trim();
if(!/^[a-f0-9]{64}$/.test(password))throw Error('Invalid generated local password');
const {PrismaClient}=createRequire(path.join(root,'infra/prisma/package.json'))('@prisma/client');
export const db=new PrismaClient({datasources:{db:{url:`mysql://validation:${password}@127.0.0.1:13316/leaders_validation_p02_test`}}});
