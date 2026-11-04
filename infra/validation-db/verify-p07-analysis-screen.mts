import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {db} from './p02-test-client.mjs';
import {CatalogCommandService} from '../../apps/api/src/modules/catalog/catalog-command.service';
import {pinnedPlacementInput} from '../../apps/api/src/modules/catalog/catalog-pinned.service';
import {blockAnalysis} from '../../apps/api/src/modules/catalog/catalog-block-analysis.service';
import {blockTimeSchema} from '../../packages/validation/src/index';

if(process.env.P04_SCREEN_PREVIEW!=='enabled'||process.env.P02_TEST_DATABASE!=='leaders_validation_p04_preview')throw Error('Fixed local preview required');
try {
  const fixture=JSON.parse(fs.readFileSync(new URL('../../tmp/artifacts/validation-db/p07-6-fixtures.json',import.meta.url),'utf8'));
  const source=await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'BLOCK',entityId:fixture.blockId}}});
  assert.equal(source.currentVersionNumber,fixture.version+1,'Run after one browser proposal save');
  const versions=await db.catalogContentVersion.findMany({where:{sourceKind:'BLOCK',sourceEntityId:fixture.blockId},orderBy:{number:'asc'}});
  const previous=versions.find(v=>v.number===fixture.version)!,current=versions.find(v=>v.number===source.currentVersionNumber)!;
  const before=blockTimeSchema.parse((previous.content as Record<string,unknown>).blockTime),after=blockTimeSchema.parse((current.content as Record<string,unknown>).blockTime);
  assert.deepEqual({...after,analysis:undefined},{...before,analysis:undefined});
  assert.deepEqual({...after.analysis,customer:undefined},{...before.analysis,customer:undefined});
  assert.equal(after.analysis!.customer.length,before.analysis!.customer.length+1);
  assert.ok(before.analysis!.customer.every(c=>after.analysis!.customer.some(n=>JSON.stringify(c)===JSON.stringify(n))));
  assert.equal(after.analysis!.customer.at(-1)!.text,'확인한 60분 체험 일정 안내');
  const rows=await db.catalogVersionPlacement.findMany({where:{ownerKind:'BLOCK',ownerEntityId:fixture.blockId,parentVersionNumber:source.currentVersionNumber!},include:{fields:true},orderBy:{orderIndex:'asc'}});
  const placements=pinnedPlacementInput(rows).map(p=>({...p,clientKey:p.placementId!}));
  const p={entityId:fixture.blockId,expectedVersionNumber:source.currentVersionNumber,definition:after,placements};
  const report=await blockAnalysis(db,p);
  assert.equal(report.summary.totals[0]!.amount,150000);
  assert.deepEqual(report.days.map(d=>d.occupied),[60,540,0]);
  const draft=structuredClone(p);
  draft.placements[0]!.fields=[{fieldKey:'COST',hasOverride:true,overrideValue:{amount:123,currency:'MNT'},adoptedVersionNumber:null,sourceFieldPath:null},{fieldKey:'CUSTOMER_TEXT',hasOverride:true,overrideValue:'저장 전 배치 안내',adoptedVersionNumber:null,sourceFieldPath:null}];
  const unsaved=await blockAnalysis(db,draft);
  assert.equal(unsaved.summary.totals[0]!.amount,100123);
  assert.equal(unsaved.events[0]!.currentText,'저장 전 배치 안내');
  const root=await db.catalogRootUse.findUniqueOrThrow({where:{id:fixture.useId},include:{revisions:true}});
  assert.equal(root.revisions.length,1);
  const versionCount=await db.catalogContentVersion.count(),invalid=structuredClone(after);
  invalid.analysis!.fatigue!.definition!.policy.rounding='CEIL';
  // Same formula revision with a changed definition must fail, without publishing a version.
  const staff=await db.employee.findFirstOrThrow({where:{name:'P04 synthetic admin',role:'ADMIN'}});
  const result=await new CatalogCommandService(db,{employeeId:staff.id}).execute({operation:'BLOCK_TIME_SAVE',requestId:randomUUID(),payload:{...p,kind:'BLOCK',name:'[로컬 P07.6] 일차별 계산·공통비·문구 검수',definition:invalid,reason:'P07.6 로컬 공식 개정 보호 검증'}});
  assert.equal(result.status,'FAILED');
  assert.match(result.errorMessage??'',/새.*버전/);
  assert.equal(await db.catalogContentVersion.count(),versionCount);
  assert.deepEqual(await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'BLOCK',entityId:fixture.blockId}}}),source);
  assert.deepEqual(await db.catalogRootUse.findUniqueOrThrow({where:{id:fixture.useId},include:{revisions:true}}),root);
  console.log('PASS P07.6 browser save: only one selected phrase added; times/groups/resources/costs unchanged; total150k; old root revision unchanged; invalid same-version formula rejected with no published version');
} finally {await db.$disconnect();}
