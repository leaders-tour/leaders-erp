import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {db} from './p02-test-client.mjs';
import {CatalogCommandService} from '../../apps/api/src/modules/catalog/catalog-command.service';
import {CatalogElementService} from '../../apps/api/src/modules/catalog/catalog-element.service';
import {CatalogPinnedService} from '../../apps/api/src/modules/catalog/catalog-pinned.service';
if(process.env.P04_SCREEN_PREVIEW!=='enabled'||process.env.P02_TEST_DATABASE!=='leaders_validation_p04_preview')throw Error('Fixed local preview only');
const q=(amount:number|null,unit:string)=>({mode:'FIXED',amount,unit});
try{
 const ids=JSON.parse(fs.readFileSync(new URL('../../tmp/artifacts/validation-db/p05-element-test-ids.json',import.meta.url),'utf8')) as string[];
 const employee=await db.employee.findFirstOrThrow({where:{name:'P04 synthetic admin',role:'ADMIN'}}),commands=new CatalogCommandService(db,{employeeId:employee.id});
 const place=await db.catalogContentSource.findFirstOrThrow({where:{kind:'PLACE',usageStatus:'ACTIVE',currentVersionNumber:{not:null}}});
 const hotel=await db.accommodation.findFirstOrThrow({where:{name:'[로컬 UI 검증] 연결 숙소'},include:{options:true}});
 const baseline={sources:await db.catalogContentSource.findMany({where:{entityId:{notIn:ids}},orderBy:{entityId:'asc'}}),versions:await db.catalogContentVersion.findMany({orderBy:{id:'asc'}}),gps:await db.catalogTelemetryOccurrence.findMany({orderBy:{id:'asc'}}),hotels:await db.accommodation.findMany({include:{options:true},orderBy:{id:'asc'}})};
 const examples=[
  ['MEETING','START',{startLocation:{mode:'FIXED',id:place.entityId},counterpartRole:'GUIDE',meetingTasks:['HEADCOUNT'],duration:q(0,'MIN')}],
  ['BOARDING','BOARD',{transport:'TRAIN',boardingSupport:['LUGGAGE']}],
  ['MOVEMENT','VEHICLE',{startLocation:{mode:'PREVIOUS_END'},endLocation:{mode:'NEXT_START'},routeMode:'MATCH',vehicleCount:q(2,'VEHICLE'),fuelEfficiency:q(10,'KM_PER_L'),distance:q(null,'KM')}],
  ['MEAL','LUNCH',{mealStyle:'PACKED',mealExecution:'ON_BOARD',menu:'UNINTEGRATED',provision:'PROVIDED',customerCharge:'NONE',costMode:'REFERENCE'}],
  ['SIGHTSEEING','GUIDED',{guideLanguage:'KO',guideRole:'LOCAL_GUIDE',ticketRequired:'YES',ticketType:'UNINTEGRATED'}],
  ['EXPERIENCE','ATV',{locationShape:'PATH',routeMode:'MATCH',distance:q(5,'KM'),sessionMode:'ROTATION',capacity:q(5,'PERSON'),sessionDuration:q(20,'MIN'),participationLimits:[{metric:'HEIGHT',operator:'MIN',amount:120,unit:'CM'}],resources:[{kind:'HELMET',quantity:{mode:'REFERENCE',rule:'PARTICIPANT_COUNT'}}]}],
  ['LODGING_PROCEDURE','CHECK_IN',{lodgingMode:'LINKED',procedureTime:'ACCOMMODATION',earlyProcedure:'REFERENCE'}],
  ['OVERNIGHT','STAY',{lodgingMode:'FIXED',accommodationId:hotel.id,roomOptionId:hotel.options[0].id,billingBasis:'NIGHT',nights:q(1,'NIGHT'),stayBoundary:'RELATIVE',stayStartDay:q(-1,'DAY')}],
  ['FREE_REST','REST',{endMode:'CONNECTED',rejoinRequired:'YES',rejoinLocation:{mode:'NEXT_START'}}],
  ['WAITING','GROUP_REJOIN',{endMode:'CLOCK',endClock:'23:40',delayThreshold:q(null,'MIN')}],
 ] as const;
 for(let i=0;i<examples.length;i++){
  const [type,action,fields]=examples[i]!,id=ids[i]!;
  const source=await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'ELEMENT',entityId:id}},include:{currentVersion:true}}),c=source.currentVersion!.content as Record<string,any>;
  const payload={kind:'ELEMENT',entityId:id,expectedVersionNumber:source.currentVersionNumber,reason:'P05.2 정형 항목 로컬 검증',values:{name:c.name,customerText:c.customerText,defaultPlaceId:'startLocation'in fields?(fields.startLocation.mode==='FIXED'?fields.startLocation.id:null):c.defaultPlaceId,definition:{...c.elementDefinition,type,action,fields}}};
  const preview=await commands.preview('ELEMENT_SAVE',payload);
  assert.equal((await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind:'ELEMENT',entityId:id}}})).currentVersionNumber,source.currentVersionNumber);
  const saved=await commands.execute({operation:'ELEMENT_SAVE',payload,previewId:preview.id,requestId:randomUUID()});assert.ok(['SUCCEEDED','UNCHANGED'].includes(saved.status),saved.errorMessage??saved.status);
  const version=(saved.result as {currentVersionNumber:number}).currentVersionNumber;
  const current=await db.catalogContentVersion.findUniqueOrThrow({where:{sourceKind_sourceEntityId_number:{sourceKind:'ELEMENT',sourceEntityId:id,number:version}}});
  assert.deepEqual((current.content as Record<string,any>).elementDefinition.fields,fields);
  if(i===0)assert.equal(await db.catalogVersionReference.count({where:{ownerKind:'ELEMENT',ownerEntityId:id,ownerVersionNumber:version,fieldPath:'elementDefinition.fields.startLocation'}}),1);
  if(i===7)assert.equal((current.content as Record<string,any>).elementReferenceEvidence['elementDefinition.fields.roomOptionId'].accommodationId,hotel.id);
  const graph=await new CatalogPinnedService(db).resolve('ELEMENT',id,version);assert.equal(graph.issues.length,0);
  const malformed={...payload,expectedVersionNumber:version,values:{...payload.values,definition:{...payload.values.definition,fields:{...fields,actualTravelerIds:['not-allowed']}}}};
  assert.equal((await commands.execute({operation:'ELEMENT_SAVE',payload:malformed,requestId:randomUUID()})).status,'FAILED');
  const omitted={...payload,expectedVersionNumber:version,values:{...payload.values,definition:{schemaVersion:1,type,action,participation:'INHERIT',note:''}}};
  assert.equal((await commands.execute({operation:'ELEMENT_SAVE',payload:omitted,requestId:randomUUID()})).status,'FAILED');
 }
 await new CatalogElementService(db).lookups();await new CatalogElementService(db).index();
 assert.deepEqual(await db.catalogContentSource.findMany({where:{entityId:{notIn:ids}},orderBy:{entityId:'asc'}}),baseline.sources);
 assert.deepEqual(await db.catalogContentVersion.findMany({where:{id:{in:baseline.versions.map((r:any)=>r.id)}},orderBy:{id:'asc'}}),baseline.versions);
 assert.deepEqual(await db.catalogTelemetryOccurrence.findMany({orderBy:{id:'asc'}}),baseline.gps);
 assert.deepEqual(await db.accommodation.findMany({include:{options:true},orderBy:{id:'asc'}}),baseline.hotels);
 console.log('PASS P05.2 ten typed definitions save/read; nested pinned references; lodging/room evidence; old-client omission and invalid fields rejected; prior versions and other source/GPS/lodging unchanged');
}finally{await db.$disconnect();}
