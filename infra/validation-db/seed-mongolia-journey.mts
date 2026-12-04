import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { db } from './p02-test-client.mjs';
import { CatalogCommandService } from '../../apps/api/src/modules/catalog/catalog-command.service';
import { CatalogPinnedService } from '../../apps/api/src/modules/catalog/catalog-pinned.service';
import { journeyWorkspace } from '../../apps/api/src/modules/catalog/catalog-journey-workspace.service';
import { newBlockTime, newBlockAnalysis, newJourneyTime, sourceJourneyTiming } from '../../packages/validation/src/index';

if (process.env.P04_SCREEN_PREVIEW !== 'enabled' || process.env.P02_TEST_DATABASE !== 'leaders_validation_p04_preview') {
  throw Error('로컬 화면 검증 DB에서만 실행할 수 있습니다.');
}

// Names are employee-facing. Stable request IDs let interrupted runs resume without copying records.
function key(label: string) {
  const hash = createHash('sha256').update('mongolia-central-demo-v1/' + label).digest('hex');
  return [hash.slice(0,8), hash.slice(8,12), '4'+hash.slice(13,16), '8'+hash.slice(17,20), hash.slice(20,32)].join('-');
}
const title = '몽골 초원과 미니사막 4박 5일';
const activities = {
  meet: ['칭기즈칸 공항에서 가이드 만나기','MEETING','START',30,'입국장을 나오면 이름표를 든 가이드가 기다립니다.'],
  city: ['울란바토르 시내로 이동','MOVEMENT','VEHICLE',90,'전용 차량으로 울란바토르 시내로 이동합니다.'],
  hotel: ['울란바토르 호텔 체크인','LODGING_PROCEDURE','CHECK_IN',30,'호텔에서 객실 키를 받고 짐을 풉니다.'],
  dunes: ['엘승타사르하이로 이동','MOVEMENT','VEHICLE',330,'중간에 휴게소에 들러 쉬면서 미니사막으로 이동합니다.'],
  lunch: ['현지 식당에서 점심','MEAL','LUNCH',60,'현지 식당에서 점심을 먹습니다.'],
  camel: ['모래언덕 낙타 체험','EXPERIENCE','CAMEL',50,'현지 안내자와 함께 낙타를 타고 모래언덕을 돌아봅니다.'],
  ger: ['게르 캠프 체크인','LODGING_PROCEDURE','CHECK_IN',30,'게르를 배정받고 식당과 공용 시설 위치를 확인합니다.'],
  stars: ['게르 앞 별빛 산책','FREE_REST','FREE_TIME',60,'따뜻한 옷을 챙겨 캠프 주변에서 밤하늘을 봅니다.'],
  breakfast: ['게르 캠프 아침 식사','MEAL','BREAKFAST',45,'캠프 식당에서 아침을 먹습니다.'],
  templeDrive: ['카라코룸으로 이동','MOVEMENT','VEHICLE',90,'차량으로 옛 수도 카라코룸을 찾아갑니다.'],
  temple: ['에르데네조 사원 해설 산책','SIGHTSEEING','GUIDED',80,'가이드의 설명을 들으며 사원 경내를 걷습니다.'],
  campReturn: ['미니사막 캠프로 돌아오기','MOVEMENT','VEHICLE',90,'오후에는 머물던 게르 캠프로 돌아갑니다.'],
  capitalReturn: ['울란바토르로 돌아오기','MOVEMENT','VEHICLE',330,'초원길을 따라 울란바토르로 돌아갑니다.'],
  square: ['수흐바타르 광장 자유 산책','FREE_REST','FREE_TIME',null,'광장을 자유롭게 둘러봅니다. 모이는 시각은 당일 가이드와 정합니다.'],
  depart: ['칭기즈칸 공항으로 이동','MOVEMENT','VEHICLE',90,'호텔 로비에서 짐을 싣고 공항으로 출발합니다.'],
  farewell: ['공항에서 가이드와 작별','MEETING','END',20,'출국장 위치를 안내받은 뒤 개별 수속을 진행합니다.'],
} as const;
type Activity = keyof typeof activities;
const days: {name:string; events:[Activity,string][]}[] = [
  {name:'울란바토르 도착', events:[['meet','14:00'],['city','14:30'],['hotel','16:00']]},
  {name:'미니사막 낙타 체험과 게르의 밤',events:[['dunes','07:00'],['lunch','12:30'],['camel','15:00'],['ger','16:20'],['stars','23:30']]},
  {name:'카라코룸 사원 나들이',events:[['breakfast','08:00'],['templeDrive','09:00'],['temple','10:40'],['lunch','12:30'],['campReturn','14:00']]},
  {name:'울란바토르 귀환과 광장 산책',events:[['breakfast','07:00'],['capitalReturn','08:00'],['hotel','14:00'],['square','16:00']]},
  {name:'호텔에서 공항으로',events:[['depart','08:00'],['farewell','09:30']]},
];
try {
  const employee = await db.employee.findFirstOrThrow({where:{name:'P04 synthetic admin',role:'ADMIN'}});
  const bus = new CatalogCommandService(db,{employeeId:employee.id});
  async function run(operation:string, label:string, payload:Record<string,unknown>) {
    const receipt = await bus.execute({operation,requestId:key(label),payload:{reason:'몽골 여행 화면 체험용 예시 등록',...payload}});
    assert.ok(['SUCCEEDED','UNCHANGED'].includes(receipt.status),label+' '+receipt.errorMessage);
    return receipt.result as {entityId:string;currentVersionNumber:number};
  }
  async function activate(kind:'ELEMENT'|'BLOCK', entityId:string) {
    const source = await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind,entityId}}});
    if(source.usageStatus!=='ACTIVE' || source.draftCompleteness!=='READY'){
      await run('LIFECYCLE','activate/'+entityId+'/'+source.revision,{kind,entityId,expectedRevision:source.revision,usageStatus:'ACTIVE',draftCompleteness:'READY'});
    }
    return (await db.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind,entityId}}})).currentVersionNumber!;
  }
  const leaves = new Map<Activity,{id:string;version:number}>();
  for(const id of Object.keys(activities) as Activity[]) {
    const [name,type,action,minutes,customerText]=activities[id];
    const saved=await run('ELEMENT_SAVE','activity/'+id,{kind:'ELEMENT',entityId:null,expectedVersionNumber:null,values:{name,customerText,defaultPlaceId:null,definition:{schemaVersion:1,type,action,participation:'INHERIT',note:'',fields:{duration:{mode:'FIXED',amount:minutes,unit:'MIN'}}}}});
    const extras: Record<string,Record<string,unknown>> = {
      MEETING:{counterpartRole:'GUIDE'},
      MOVEMENT:{routeMode:'MATCH',distance:{mode:'DEFERRED'}},
      LODGING_PROCEDURE:{lodgingMode:'DEFERRED',procedureTime:'DEFERRED'},
      MEAL:{mealStyle:'LOCAL',mealExecution:'INDEPENDENT'},
      EXPERIENCE:{locationShape:'FIXED',sessionMode:'SINGLE'},
      SIGHTSEEING:{guideRole:'LOCAL_GUIDE',guideLanguage:'KO'},
      FREE_REST:{endMode:minutes===null?'CONNECTED':'DURATION',rejoinRequired:'DEFERRED'},
    };
    const fields={startLocation:{mode:'DEFERRED'},endLocation:{mode:type==='MOVEMENT'?'NEXT_START':'SAME_START'},
      countryRule:'DEFERRED',timezoneRule:'ULAANBAATAR',duration:minutes===null?{mode:'DEFERRED'}:{mode:'FIXED',unit:'MIN',amount:minutes},
      provision:'PROVIDED',customerCharge:'INCLUDED',costMode:'DEFERRED',...extras[type]};
    await run('ELEMENT_SAVE','configure/'+id+(type==='MOVEMENT'?'/road':''),{kind:'ELEMENT',entityId:saved.entityId,expectedVersionNumber:saved.currentVersionNumber,
      values:{name,customerText,defaultPlaceId:null,definition:{schemaVersion:1,type,action,participation:'INHERIT',note:'',fields}}});
    leaves.set(id,{id:saved.entityId,version:await activate('ELEMENT',saved.entityId)});
  }
  const placements=[];
  for(const [i,day] of days.entries()){
    const rows=day.events.map(([id,clock])=>{
      const leaf=leaves.get(id)!;
      const [hour,minute]=clock.split(':').map(Number);
      const placementKey=key(day.name+'/'+id);
      return {event:{executionId:key('event/'+placementKey),placementKey,start:{mode:'FIXED',day:1,minute:hour!*60+minute!},end:{mode:'UNSET'},durationMinutes:activities[id][3]},
        placement:{clientKey:placementKey,placementId:null,role:'BLOCK_ELEMENT',childKind:'ELEMENT',childEntityId:leaf.id,childVersionNumber:leaf.version,dayOffset:0,fromKey:null,toKey:null,fields:[]}};
    });
    const saved=await run('BLOCK_TIME_SAVE','block/'+i,{kind:'BLOCK',entityId:null,expectedVersionNumber:null,name:day.name,
      definition:{...newBlockTime(),dayCount:i===1?2:1,events:rows.map(r=>r.event),analysis:{...newBlockAnalysis(),includedExecutionIds:rows.map(r=>r.event.executionId)}},placements:rows.map(r=>r.placement)});
    placements.push({clientKey:key('day/'+i),placementId:null,role:'JOURNEY_BLOCK',childKind:'BLOCK',childEntityId:saved.entityId,childVersionNumber:await activate('BLOCK',saved.entityId),dayOffset:i,fromKey:null,toKey:null,fields:[]});
  }
  const journey=await run('JOURNEY_DEFAULTS_SAVE','journey',{kind:'JOURNEY',entityId:null,expectedVersionNumber:null,name:title,dayCount:5,nightCount:4});
  await run('JOURNEY_TIME_SAVE','schedule',{kind:'JOURNEY',entityId:journey.entityId,expectedVersionNumber:journey.currentVersionNumber,name:title,dayCount:5,nightCount:4,
    definition:{...newJourneyTime(5),entries:placements.map(p=>sourceJourneyTiming(p.clientKey))},placements});
  const row=(await journeyWorkspace(db,{})).rows.find(r=>r.id===journey.entityId)!;
  assert.equal(row.name,title);
  const tree=await new CatalogPinnedService(db).resolve('JOURNEY',row.id,row.version!);
  assert.equal(tree.nodes.filter(n=>n.kind==='BLOCK').length,days.length);
  assert.equal(tree.nodes.filter(n=>n.kind==='ELEMENT').length,days.flatMap(d=>d.events).length);
  console.log(row.code,row.id,'—',leaves.size,'활동,',placements.length,'블록,',tree.nodes.filter(n=>n.kind==='ELEMENT').length,'활동 배치');
} finally {await db.$disconnect();}
