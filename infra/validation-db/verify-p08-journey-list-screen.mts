import assert from 'node:assert/strict';
import fs from 'node:fs';
import {db} from './p02-test-client.mjs';
import {journeyWorkspace} from '../../apps/api/src/modules/catalog/catalog-journey-workspace.service';
import {pinnedPlacementInput} from '../../apps/api/src/modules/catalog/catalog-pinned.service';
if(process.env.P04_SCREEN_PREVIEW!=='enabled'||process.env.P02_TEST_DATABASE!=='leaders_validation_p04_preview')throw Error('Fixed local preview only');
try{
 const fixture=JSON.parse(fs.readFileSync(new URL('../../tmp/artifacts/validation-db/p08-1-fixtures.json',import.meta.url),'utf8'));
 const source=await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'JOURNEY',entityId:fixture.journeyId}},include:{currentVersion:true}});
 assert.equal(source.currentVersionNumber,fixture.version+1);
 assert.equal((source.currentVersion!.content as any).nightCount,1);
 const old=await db.catalogContentVersion.findUniqueOrThrow({where:{sourceKind_sourceEntityId_number:{sourceKind:'JOURNEY',sourceEntityId:fixture.journeyId,number:fixture.version}}});
 assert.equal((old.content as any).nightCount,0);
 const rows=(id:string,version:number)=>db.catalogVersionPlacement.findMany({where:{ownerKind:'JOURNEY',ownerEntityId:id,parentVersionNumber:version},include:{fields:true},orderBy:{orderIndex:'asc'}});
 const before=await rows(fixture.journeyId,fixture.version),after=await rows(fixture.journeyId,source.currentVersionNumber!);
 assert.deepEqual(pinnedPlacementInput(after),pinnedPlacementInput(before));
 const copy=await db.catalogJourney.findFirstOrThrow({where:{name:'[로컬 P08.1] 화면에서 복제한 여정'},orderBy:{createdAt:'desc'}}),copySource=await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'JOURNEY',entityId:copy.id}}});
 assert.notEqual(copy.id,fixture.journeyId);assert.equal(copySource.usageStatus,'INACTIVE');
 const duplicated=await rows(copy.id,copySource.currentVersionNumber!);
 assert.equal(duplicated.length,after.length);for(let i=0;i<after.length;i++){assert.notEqual(duplicated[i]!.placementId,after[i]!.placementId);assert.equal(duplicated[i]!.childEntityId,after[i]!.childEntityId);assert.equal(duplicated[i]!.childVersionNumber,after[i]!.childVersionNumber);}
 const versionCount=await db.catalogContentVersion.count(),useCount=await db.catalogRootUse.count();
 const result=await journeyWorkspace(db,{comparison:{saturation:'NEEDED_OVER_AVAILABLE',fatigue:'DAILY_MEAN'}}),row=result.rows.find(r=>r.id===fixture.journeyId)!,pending=result.rows.find(r=>r.id===fixture.pendingId)!;
 assert.ok(Math.abs(row.summary.saturation!-166.66666666666666)<1e-8);assert.equal(row.summary.fatigue,1.25);assert.equal(row.customer[0]!.currentText,'이 블록에서 저장한 첫날 고객 문구');assert.equal(row.customer[1]!.currentText,'저장된 체험 고객 안내');assert.equal(row.difference,true);assert.equal(pending.summary.saturation,null);assert.equal(pending.summary.saturationDays,2);assert.equal(pending.summary.totalDays,3);
 assert.equal(await db.catalogContentVersion.count(),versionCount);assert.equal(await db.catalogRootUse.count(),useCount);
 console.log('PASS P08.1 browser/DB: JT-027 v4→v5, 0→1 display nights; same pinned child versions/placement IDs; independent inactive UI clone/new placement IDs; stored text unchanged; overall166.67/fatigue1.25 vs excess300; partial2/3 pending; query created no versions/uses');
}finally{await db.$disconnect();}
