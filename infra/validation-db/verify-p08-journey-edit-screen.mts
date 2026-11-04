import assert from 'node:assert/strict';
import fs from 'node:fs';
import {db} from './p02-test-client.mjs';
import {CatalogPinnedService} from '../../apps/api/src/modules/catalog/catalog-pinned.service';
if(process.env.P04_SCREEN_PREVIEW!=='enabled'||process.env.P02_TEST_DATABASE!=='leaders_validation_p04_preview')throw Error('Isolated preview only');
try{
 const f=JSON.parse(fs.readFileSync(new URL('../../tmp/artifacts/validation-db/p08-3-screen-fixtures.json',import.meta.url),'utf8'));
 const before={versions:await db.catalogContentVersion.count(),revisions:await db.catalogUseRevision.count(),placements:await db.catalogVersionPlacement.count()};
 const source=await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'JOURNEY',entityId:f.journeyId}}});
 assert.equal(source.currentVersionNumber,5);
 const pinned=new CatalogPinnedService(db),old=await pinned.resolve('JOURNEY',f.journeyId,4),current=await pinned.resolve('JOURNEY',f.journeyId,5);
 const block=(tree:any,path:string)=>tree.nodes.find((n:any)=>n.kind==='BLOCK'&&n.placementPath.length===1&&n.placementPath[0]===path);
 const minutes=(tree:any,path:string)=>block(tree,path).content.blockTime.events[0].durationMinutes;
 assert.equal(minutes(old,f.firstPath),500);assert.equal(minutes(current,f.firstPath),510);assert.equal(minutes(current,f.repeatPath),480);
 assert.equal((await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'BLOCK',entityId:f.blockId}}})).currentVersionNumber,2);
 const root=await db.catalogRootUse.findUniqueOrThrow({where:{id:f.useId},include:{currentRevision:true}});assert.equal(root.currentRevisionNumber,4);
 const snapshot=root.currentRevision!.snapshot as any;assert.equal(snapshot.input.baseVersionNumber,4);assert.equal(minutes(snapshot.tree,f.firstPath),520);assert.equal(minutes(snapshot.tree,f.repeatPath),480);assert.equal(block(snapshot.tree,f.firstPath).content.name,'이 사용본에서만 바꾼 블록');
 assert.equal(snapshot.input.members.length,2);assert.deepEqual(snapshot.input.blockPlans[0].bindings,[{memberId:'actual-a',slotId:'slot-a'},{memberId:'actual-b',slotId:'slot-b'}]);assert.ok(snapshot.blockContexts.length);
 for(const id of [f.otherUseId,f.cloneId])assert.equal((await db.catalogRootUse.findUniqueOrThrow({where:{id}})).currentRevisionNumber,1);
 const previous=await db.catalogUseRevision.findUniqueOrThrow({where:{useId_number:{useId:f.useId,number:2}}});assert.equal(minutes((previous.snapshot as any).tree,f.firstPath),520);assert.notEqual(block((previous.snapshot as any).tree,f.firstPath).content.name,'이 사용본에서만 바꾼 블록');
 const child=current.nodes.find(n=>n.placementPath[0]===f.firstPath&&n.placementPath.length===2)!;assert.equal(child.fields.find(v=>v.fieldKey==='CUSTOMER_TEXT')?.value,'이 여정에만 저장한 고객 안내');assert.deepEqual(child.fields.find(v=>v.fieldKey==='COST')?.value,{amount:0,currency:'MNT'});
 assert.deepEqual({versions:await db.catalogContentVersion.count(),revisions:await db.catalogUseRevision.count(),placements:await db.catalogVersionPlacement.count()},before);
 console.log('PASS P08.3 UI/DB: JT-038 source v4→v5 first500→510/repeat480; use r2→r4 frozen basev4/local520/name/member bindings; other use+clone r1/shared blockv2 unchanged; zero cost/prose/prior revision preserved; requery created no writes');
}finally{await db.$disconnect();}
