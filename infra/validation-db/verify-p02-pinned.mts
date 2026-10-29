// Fixed local target; all synthetic data and append-only history are rolled back.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { CatalogService } from '../../apps/api/src/modules/catalog/catalog.service';
import { CatalogVersionService } from '../../apps/api/src/modules/catalog/catalog-version.service';
import { CatalogPlacementService } from '../../apps/api/src/modules/catalog/catalog-placement.service';
import { CatalogPinnedService } from '../../apps/api/src/modules/catalog/catalog-pinned.service';
import { catalogResolver } from '../../apps/api/src/modules/catalog/catalog.resolver';
const root = path.resolve(import.meta.dirname, '../..');
const safeEnv = Object.fromEntries(['PATH', 'HOME', 'TMPDIR'].filter(k => process.env[k]).map(k => [k, process.env[k]!]));
assert.equal(spawnSync(process.execPath, [path.join(root, 'infra/validation-db/run.cjs'), 'inspect'], { env: safeEnv, stdio: 'pipe' }).status, 0, 'Local DB preflight failed');
const { PrismaClient } = createRequire(path.join(root, 'infra/prisma/package.json'))('@prisma/client');
const secret = fs.readFileSync(path.join(root, 'tmp/artifacts/validation-db/app-password'), 'utf8').trim();
assert.match(secret, /^[a-f0-9]{64}$/);
const db = new PrismaClient({ datasources: { db: { url: `mysql://validation:${secret}@127.0.0.1:13316/leaders_validation` } } });
const tag=`P023-${randomUUID()}`;
const counts=async()=>Promise.all([db.catalogContentVersion.count(),db.catalogVersionPlacement.count(),db.catalogPlacementField.count(),db.catalogSourceLifecycleEvent.count(),db.catalogPlacementIdentity.count()]);
const before=await counts();
try{
 await assert.rejects(db.$transaction(async(tx:any)=>{
  const native=new CatalogService(tx), versions=new CatalogVersionService(tx), place=new CatalogPlacementService(tx), pinned=new CatalogPinnedService(tx);
  const capture=(kind:any,entityId:string)=>versions.capture({kind,entityId,expectedVersionNumber:null,reason:tag});
  const leaf=await native.createElement({name:tag+' leaf-v1',kind:'MEETING',durationText:'60분',costRuleText:'10',customerText:'old'});
  const set=await native.createElement({name:tag+' set-v1',kind:'MIXED',composition:'SET'});
  const block=await native.createBlock({name:tag+' block-v1',dayCount:2});
  const journey=await native.createJourney({name:tag+' journey-v1',dayCount:3,nightCount:2});
  for(const [kind,row] of [['ELEMENT',leaf],['ELEMENT',set],['BLOCK',block],['JOURNEY',journey]] as const)await capture(kind,row.id);
  const field=(fieldKey:string,path:string|null,extra={})=>({fieldKey,adoptedVersionNumber:path?1:null,sourceFieldPath:path,hasOverride:false,...extra});
  const item=(clientKey:string,childKind:string,childEntityId:string,childVersionNumber:number,role:string,extra={})=>({clientKey,placementId:null,childKind,childEntityId,childVersionNumber,role,dayOffset:0,fromKey:null,toKey:null,fields:[],...extra});
  const fields=[field('DURATION','durationText'),field('COST','costRuleText'),field('CUSTOMER_TEXT','customerText',{hasOverride:true,overrideValue:null}),field('START_TIME',null,{hasOverride:true,overrideValue:0}),field('RESOURCES',null)];
  await place.save({kind:'ELEMENT',entityId:set.id,expectedVersionNumber:1,reason:tag,placements:[item('a','ELEMENT',leaf.id,1,'SET_MEMBER',{fields}),item('b','ELEMENT',leaf.id,1,'SET_MEMBER',{fields})]} as any);
  await place.save({kind:'BLOCK',entityId:block.id,expectedVersionNumber:1,reason:tag,placements:[item('set-a','ELEMENT',set.id,2,'BLOCK_ELEMENT'),item('set-b','ELEMENT',set.id,2,'BLOCK_ELEMENT',{dayOffset:1})]} as any);
  await place.save({kind:'JOURNEY',entityId:journey.id,expectedVersionNumber:1,reason:tag,placements:[item('block','BLOCK',block.id,2,'JOURNEY_BLOCK',{dayOffset:1})]} as any);
  const tree=await pinned.resolve('JOURNEY',journey.id,2);
  assert.equal(tree.nodes.length,8);assert.equal(new Set(tree.nodes.map(n=>n.nodeKey)).size,8);
  assert.equal(tree.nodes.filter(n=>n.kind==='BLOCK').length,1,'overnight range has one occurrence');
  assert.equal(tree.nodes.filter(n=>n.entityId===leaf.id).length,4,'repeat branches remain independent');
  assert.equal(tree.nodes.find(n=>n.kind==='BLOCK')!.absoluteDayOffset,1);
  assert.ok(tree.nodes.some(n=>n.entityId===leaf.id&&n.absoluteDayOffset===2));
  const firstLeaf=tree.nodes.find(n=>n.entityId===leaf.id)!;
  assert.equal(firstLeaf.fields.find(f=>f.fieldKey==='DURATION')!.value,'60분');
  assert.equal(firstLeaf.fields.find(f=>f.fieldKey==='CUSTOMER_TEXT')!.value,null);
  assert.equal(firstLeaf.fields.find(f=>f.fieldKey==='CUSTOMER_TEXT')!.origin,'OVERRIDE');
  assert.equal(firstLeaf.fields.find(f=>f.fieldKey==='START_TIME')!.value,0);
  assert.equal(firstLeaf.fields.find(f=>f.fieldKey==='RESOURCES')!.state,'UNRESOLVED');
  // Deny every live source/latest lookup during fixed tree resolution.
  const blocked=['catalogElement','catalogBlock','catalogJourney','catalogPlace','catalogRegion','catalogRoute','catalogContentSource'];
  const restored:Array<()=>void>=[];let versionReads=0;
  for(const model of blocked)for(const method of ['findUnique','findMany','findFirst']){
   const original=tx[model][method];tx[model][method]=()=>{throw Error('LIVE_LOOKUP_FORBIDDEN')};restored.push(()=>tx[model][method]=original);
  }
  const findVersion=tx.catalogContentVersion.findUnique;
  tx.catalogContentVersion.findUnique=(args:any)=>{versionReads++;return findVersion(args)};
  try{assert.deepEqual(await pinned.resolve('JOURNEY',journey.id,2),tree);assert.equal(versionReads,4,'unique pinned versions are cached across repeats');}
  finally{tx.catalogContentVersion.findUnique=findVersion;for(const restore of restored)restore();}
  const beforeRead=await countsIn(tx);
  assert.deepEqual(await catalogResolver.Query.catalogPinnedVersion(null,{kind:'JOURNEY',entityId:journey.id,number:2},{prisma:tx} as any),tree);
  assert.deepEqual(await countsIn(tx),beforeRead);
  // Own source save changes no parent and preserves native rows for the later cutover.
  const saved=await pinned.saveOwnContent({kind:'ELEMENT',entityId:leaf.id,expectedVersionNumber:1,reason:tag,values:{name:tag+' leaf-v2',durationText:'45분',costRuleText:'20',customerText:'new'}});
  assert.equal(saved?.currentVersionNumber,2);
  assert.equal((await tx.catalogElement.findUniqueOrThrow({where:{id:leaf.id}})).durationText,'60분');
  for(const [kind,row] of [['ELEMENT',set],['BLOCK',block],['JOURNEY',journey]] as const)assert.equal((await versions.getSource(kind,row.id))?.currentVersionNumber,2);
  assert.deepEqual(await pinned.resolve('JOURNEY',journey.id,2),tree);
  assert.equal((await pinned.resolve('ELEMENT',leaf.id,2)).nodes[0].content.durationText,'45분');
  assert.equal((await pinned.saveOwnContent({kind:'ELEMENT',entityId:leaf.id,expectedVersionNumber:2,reason:tag,values:{durationText:'45분'}}))?.currentVersionNumber,2);
  await assert.rejects(pinned.saveOwnContent({kind:'ELEMENT',entityId:leaf.id,expectedVersionNumber:2,reason:tag,values:{status:'INACTIVE'}}),/상태/);
  const originalSetRows=await place.list('ELEMENT',set.id,2);
  await pinned.saveOwnContent({kind:'ELEMENT',entityId:set.id,expectedVersionNumber:2,reason:tag,values:{name:tag+' set-v3'}});
  assert.deepEqual((await place.list('ELEMENT',set.id,3)).map(r=>[r.placementId,r.childVersionNumber,r.fields.map(f=>f.adoptedVersionNumber)]),originalSetRows.map(r=>[r.placementId,r.childVersionNumber,r.fields.map(f=>f.adoptedVersionNumber)]));
  assert.deepEqual(await pinned.resolve('JOURNEY',journey.id,2),tree);
  // Explicit selected latest adoption updates only one repeated use; overrides stay explicit.
  await pinned.adoptLatest({kind:'ELEMENT',entityId:set.id,expectedVersionNumber:3,reason:tag,targets:[{placementId:originalSetRows[0].placementId,expectedLatestVersionNumber:2}]});
  const updatedSet=await pinned.resolve('ELEMENT',set.id,4);
  const uses=updatedSet.nodes.filter(n=>n.entityId===leaf.id);
  assert.deepEqual(uses.map(n=>n.versionNumber),[2,1]);
  assert.deepEqual(uses.map(n=>n.fields.find(f=>f.fieldKey==='DURATION')!.value),['45분','60분']);
  assert.deepEqual(uses.map(n=>n.fields.find(f=>f.fieldKey==='COST')!.value),['20','10']);
  assert.equal(uses[0].fields.find(f=>f.fieldKey==='CUSTOMER_TEXT')!.origin,'OVERRIDE');
  assert.equal(uses[0].fields.find(f=>f.fieldKey==='CUSTOMER_TEXT')!.value,null);
  assert.equal(uses[0].fields.find(f=>f.fieldKey==='RESOURCES')!.adoptedVersionNumber,null);
  assert.deepEqual(await pinned.resolve('JOURNEY',journey.id,2),tree);
  const blockRows=await place.list('BLOCK',block.id,2);
  await pinned.adoptLatest({kind:'BLOCK',entityId:block.id,expectedVersionNumber:2,reason:tag,targets:[{placementId:blockRows[0].placementId,expectedLatestVersionNumber:4}]});
  assert.equal((await versions.getSource('JOURNEY',journey.id))?.currentVersionNumber,2);
  assert.deepEqual(await pinned.resolve('JOURNEY',journey.id,2),tree);
  const journeyRows=await place.list('JOURNEY',journey.id,2);
  await pinned.adoptLatest({kind:'JOURNEY',entityId:journey.id,expectedVersionNumber:2,reason:tag,targets:[{placementId:journeyRows[0].placementId,expectedLatestVersionNumber:3}]});
  const updated=await pinned.resolve('JOURNEY',journey.id,3);
  assert.equal(updated.nodes.filter(n=>n.entityId===leaf.id&&n.versionNumber===2).length,1);
  assert.deepEqual(await pinned.resolve('JOURNEY',journey.id,2),tree);
  await pinned.saveOwnContent({kind:'ELEMENT',entityId:leaf.id,expectedVersionNumber:2,reason:tag,values:{name:tag+' leaf-v3'}});
  await assert.rejects(pinned.adoptLatest({kind:'ELEMENT',entityId:set.id,expectedVersionNumber:4,reason:tag,targets:[{placementId:originalSetRows[1].placementId,expectedLatestVersionNumber:2}]}),(e:any)=>e.code==='CONFLICT');
  assert.equal((await versions.getSource('ELEMENT',set.id))?.currentVersionNumber,4);
  await assert.rejects(pinned.saveOwnContent({kind:'BLOCK',entityId:block.id,expectedVersionNumber:3,reason:tag,values:{dayCount:1}}),/일数|일수/);
  assert.equal((await versions.getSource('BLOCK',block.id))?.currentVersionNumber,3);
  // Unpinned references/compositions produce diagnostics, never live child reads.
  const legacy=await native.createElement({name:tag,kind:'MIXED',composition:'SET'});
  await native.addElementSetItem({setElementId:legacy.id,memberElementId:leaf.id});await capture('ELEMENT',legacy.id);
  const legacyTree=await pinned.resolve('ELEMENT',legacy.id,1);
  assert.equal(legacyTree.nodes.length,1);assert.equal(legacyTree.issues[0].code,'UNPINNED_COMPOSITION');
  await assert.rejects(pinned.saveOwnContent({kind:'ELEMENT',entityId:legacy.id,expectedVersionNumber:1,reason:tag,values:{name:'blocked'}}),/미고정/);
  const a=await native.createPlace({name:tag,placeType:'MEETING'}),b=await native.createPlace({name:tag,placeType:'MEETING'});
  const route=await native.createRoute({name:tag,fromPlaceId:a.id,toPlaceId:b.id});await capture('ROUTE',route.id);
  const refs=await pinned.resolve('ROUTE',route.id,1);
  assert.equal(refs.issues.filter(i=>i.code==='UNPINNED_REFERENCE').length,2);
  const malformed={id:'forged',setItems:[],placementManifest:{schemaVersion:1,placements:[{placementId:'missing'}]}};
  const {canonical,hash}=await import('../../apps/api/src/modules/catalog/catalog-version.service');
  await tx.catalogContentVersion.create({data:{sourceKind:'ELEMENT',sourceEntityId:leaf.id,number:999,schemaVersion:2,content:malformed,contentHash:hash(canonical(malformed)),origin:'EXPLICIT_CHECKPOINT',reason:tag,sourceUpdatedAt:new Date()}});
  await assert.rejects(pinned.resolve('ELEMENT',leaf.id,999),(e:any)=>e.code==='INTEGRITY_ERROR');
  const artifacts=path.join(root,'tmp/artifacts/p023');fs.mkdirSync(artifacts,{recursive:true});
  fs.writeFileSync(path.join(artifacts,'browser-fixture.json'),JSON.stringify({tree,updated,rootId:journey.id}),{mode:0o600});
  // Failure after publishing rolls back source content, old pins and history together.
  const original=tx.catalogSourceLifecycleEvent.create;tx.catalogSourceLifecycleEvent.create=async()=>{throw Error('INJECTED_PINNED_HISTORY_FAILURE')};
  try{await pinned.saveOwnContent({kind:'ELEMENT',entityId:set.id,expectedVersionNumber:4,reason:tag,values:{name:tag+' fail'}});}
  finally{tx.catalogSourceLifecycleEvent.create=original;}
 },{isolationLevel:'ReadCommitted',timeout:60000}),/INJECTED_PINNED_HISTORY_FAILURE/);
 assert.deepEqual(await counts(),before);
 assert.equal(await db.catalogElement.count({where:{name:{startsWith:tag}}}),0);
 console.log('PASS: pinned nested replay; no live/latest reads and cached repeats; null/zero/unresolved provenance; own content vs composition vs explicit selected latest; unchanged parents/history; stale preview and bounds rejected; unpinned/corrupt diagnostics; resolver; read-only; failure rollback and fixture clean.');
}finally{await db.$disconnect();}
async function countsIn(tx:any){return Promise.all([tx.catalogContentVersion.count(),tx.catalogVersionPlacement.count(),tx.catalogPlacementField.count(),tx.catalogSourceLifecycleEvent.count()]);}
