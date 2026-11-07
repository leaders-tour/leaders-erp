import type {Prisma,PrismaClient,CatalogSourceKind} from '@prisma/client';
import {z} from 'zod';
import {compositionRecords,compositionInputSchema,compositionScopeSchema,compositionColumns,COMPOSITION_VERSION,csvWrite,parseCatalogCsv,newCatalogSetDefinition,newBlockTime,newJourneyTime,sourceJourneyTiming,resolveBlockTime,catalogSetDefinitionSchema,blockTimeSchema,journeyTimeSchema,catalogElementSaveSchema,calculateSet,effectiveSetApplications,testPhraseRules,phraseContextFromNode,inspectBlockGroups,inspectBlockResources,blockOperationContextsFromNodes,CSV_MAX_BYTES,type CompositionInput} from '@tour/validation';
import {CatalogVersionService,canonical,hash} from './catalog-version.service';
import {CatalogPinnedService,pinnedPlacementInput} from './catalog-pinned.service';
import {saveElementSet} from './catalog-set.service';
import {blockAnalysis} from './catalog-block-analysis.service';
import {journeyAnalysisFromTree} from './catalog-journey-analysis.service';
import {saveBlockTime} from './catalog-block-time.service';
import {saveJourneyTime} from './catalog-journey-time.service';
import {saveJourneyDefaults} from './catalog-journey-workspace.service';
import {CatalogElementService} from './catalog-element.service';
import {catalogPolicy} from './catalog-policy';
import type {CatalogResolvedActor} from './catalog-command.types';
import {DomainError} from '../../lib/errors';
type Tx=Prisma.TransactionClient;
const rec=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const nativeKind=(k:string):CatalogSourceKind=>k==='SET'?'ELEMENT':k as CatalogSourceKind;
const fail=(s:string):never=>{throw new DomainError('VALIDATION_FAILED',s);};
function guard(actor:CatalogResolvedActor){if(!['ADMIN','SYSTEM'].includes(actor.role))throw new DomainError('FORBIDDEN','중첩 구성 파일은 관리자 권한이 필요합니다.');}
function integer(s:string|undefined,label:string,min=0,max=43200){if(!s||!/^\d+$/.test(s)||!Number.isSafeInteger(Number(s))||Number(s)<min||Number(s)>max)fail(`${label}: ${min}~${max} 정수를 입력해주세요.`);return Number(s);}
function objectCell(s:string,label:string){try{return JSON.parse(s) as unknown;}catch{return fail(`${label}: 유효한 JSON 정의가 필요합니다.`);}}
function executionKey(input:CompositionInput,key:string){const h=hash(canonical([input.text,key]));return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;}
function clock(s:string){if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(s))fail('시각은 HH:mm 형식입니다.');const [h,m]=s.split(':').map(Number);return h!*60+m!;}
interface Saved{kind:string;id:string;version:number;created:boolean;}
type Review = {
 totals:Array<{unit:string;amount:number|null}>;
 minutes:number|null;
 daily:Array<{day:number;minutes:number|null}>;
 complete:boolean;
 issues:string[];
 candidateCount:number;
 candidates:Array<{name:string;proposal:string|null;review:boolean}>;
};
async function reviewParent(tx:Tx,kind:CatalogSourceKind,id:string,version:number):Promise<Review>{
 const tree=await new CatalogPinnedService(tx).resolve(kind,id,version),content=tree.nodes[0]!.content;
 const summarize=(totals:Review['totals'],minutes:number|null,complete:boolean,issues:string[],candidates:Review['candidates'],daily:Review['daily']=[]):Review=>{
  const relevant=candidates.filter(c=>c.proposal!==null||c.review);
  return {totals,minutes,daily,complete:complete&&tree.complete,issues:[...new Set([...issues,...tree.issues.map(i=>i.message)])],
   candidateCount:relevant.length,candidates:relevant.slice(0,20)};
 };
 if(kind==='JOURNEY'){
  const report=await journeyAnalysisFromTree(tx,tree);
  return summarize(report.summary.totals,null,report.summary.complete,report.issues.map(i=>i.message),report.events,report.days.map(d=>({day:d.day,minutes:d.needed})));
 }
 if(kind==='BLOCK'){
  const definition=blockTimeSchema.parse(content.blockTime);
  const rows=await tx.catalogVersionPlacement.findMany({where:{ownerKind:kind,ownerEntityId:id,parentVersionNumber:version},include:{fields:true}});
  const placements=pinnedPlacementInput(rows).map(p=>({...p,clientKey:p.placementId!}));
  const report=await blockAnalysis(tx,{entityId:id,expectedVersionNumber:version,definition,placements});
  const issues=[...report.issues,...inspectBlockGroups(definition,report.permittedOverlaps).map(i=>i.message),
   ...inspectBlockResources(definition,blockOperationContextsFromNodes(definition,tree.nodes)).filter(r=>r.status!=='PASS').map(r=>r.message)];
  return summarize(report.summary.totals,null,report.summary.complete,issues,report.events.map(e=>({...e,review:e.review||e.proposalIssues.length>0})),
   report.days.map(d=>({day:d.day,minutes:d.occupied})));
 }
 const nodes=tree.nodes.map(n=>({path:n.placementPath,content:n.content,fields:n.fields}));
 const calculation=calculateSet(nodes.filter(n=>n.path.length),effectiveSetApplications(nodes,{}));
 const candidates=nodes.flatMap(n=>{
  if(!n.content.phraseRules)return [];
  const context=phraseContextFromNode(n,nodes);
  if(!n.path.length)context.duration=calculation.minutes;
  const result=testPhraseRules(n.content.phraseRules,context,'');
  return [{name:String(n.content.name),proposal:result.candidate,review:result.issues.length>0}];
 });
 return summarize(Object.entries(calculation.costs).map(([unit,amount])=>({unit,amount})),
  calculation.minutes,calculation.costComplete&&calculation.minutes!==null,calculation.issues,candidates);
}
interface ParentResult{key:string;rowNumber:number;kind:string;name:string;id:string|null;version:number|null;status:string;message:string|null;beforeCount:number;afterCount:number;operations:Array<{rowNumber:number;key:string;action:string;path:string[];child:string;dayOffset:number;executionId:string|null;participation:unknown;timing?:string}>;review?:Review;configurationBefore?:unknown;configurationAfter?:unknown;dependsOn:string[];}
async function basis(tx:Tx,d:ReturnType<typeof compositionRecords>){
 const refs=new Map<string,{kind:CatalogSourceKind;entityId:string}>();for(const r of d.selected){const v=r.values;if(v.record!=='PLACEMENT'&&v.id)refs.set(v.kind+':'+v.id,{kind:nativeKind(v.kind!),entityId:v.id});if(v.childId)refs.set(v.childKind+':'+v.childId,{kind:nativeKind(v.childKind!),entityId:v.childId});}
 const ids=new Set<string>();const collect=(v:unknown,depth=0)=>{if(depth>16)fail('정의 중첩 한도를 초과했습니다.');if(Array.isArray(v)){for(const x of v)collect(x,depth+1);}else if(v&&typeof v==='object')for(const [k,x]of Object.entries(v)){if(/Ids?$/.test(k)){if(typeof x==='string')ids.add(x);else if(Array.isArray(x))for(const id of x)if(typeof id==='string')ids.add(id);}collect(x,depth+1);}};for(const row of d.selected)for(const key of ['definition','participation'])if(row.values[key])collect(objectCell(row.values[key]!,key));if(ids.size>1000)fail('참조 범위를 나눠주세요.');const definitionHeads=ids.size?await tx.catalogContentSource.findMany({where:{entityId:{in:[...ids]}},select:{kind:true,entityId:true,currentVersionNumber:true,revision:true},orderBy:[{kind:'asc'},{entityId:'asc'}]}):[];
 const out=[];for(const r of refs.values()){if(!['ELEMENT','BLOCK','JOURNEY'].includes(r.kind))fail('하위 종류는 ELEMENT/SET/BLOCK입니다.');const h=await tx.catalogContentSource.findUnique({where:{kind_entityId:r},include:{currentVersion:true}});out.push({...r,version:h?.currentVersionNumber??null,revision:h?.revision??null,contentHash:h?.currentVersion?.contentHash??null});}return {heads:out,definitionHeads,policy:await catalogPolicy(tx)};
}
async function executeComposition(tx:Tx,input:CompositionInput,actor:CatalogResolvedActor,dry:boolean){
 const d=compositionRecords(input),saved=new Map<string,Saved>(),results:ParentResult[]=[],trusted:Array<{childEntityId:string;childVersionNumber:number}>=[];
 for(const key of d.order){const r=d.owners.find(r=>r.values.key===key)!,v=r.values,changes=d.placements.filter(p=>p.values.parentKey===key),deps=[...new Set(changes.filter(p=>p.values.action!=='EXCLUDE').map(p=>p.values.childKey).filter((s):s is string=>!!s))],summary:ParentResult={key,rowNumber:r.rowNumber,kind:v.kind!,name:v.name||v.id!,id:v.id||null,version:null,status:'ERROR',message:null,beforeCount:0,afterCount:0,operations:[],dependsOn:deps};
  if(deps.some(k=>!saved.has(k))){results.push({...summary,status:'DEPENDENCY_BLOCKED',message:'하위 원본의 오류를 먼저 해결해주세요.'});continue;}

  try{
   const kind=nativeKind(v.kind!),isNew=v.mode==='NEW';let source=isNew?null:await new CatalogVersionService(tx).getSource(kind,v.id!);
   if(!isNew&&(!source?.currentVersion||source.currentVersionNumber!==integer(v.version,'기준 내용 버전',1)||source.revision!==integer(v.revision,'기준 관리 버전',1)))throw new DomainError('CONFLICT','부모 ID·내용/관리 버전이 변경되었습니다. 최신 파일로 다시 비교해주세요.');
   if(source&&source.legacyBaseMatchesCurrent===false)fail('기존 원본의 외부 변경을 먼저 검토·이관해주세요.');
   const priorState=source?{version:source.currentVersionNumber,transfer:source.usageStatus==='ACTIVE'&&source.draftCompleteness==='READY'}:null;const content=rec(source?.currentVersion?.content);summary.configurationBefore=content.elementDefinition??content.setDefinition??content.blockTime??content.journeyTime??null;if(source&&(v.kind==='SET'?content.composition!=='SET':v.kind==='BLOCK'&&content.shape!=='DAY'))fail('부모 종류가 다릅니다. 레거시·블록 세트는 전용 편집에서 검토해주세요.');
   if(source&&await tx.catalogTemporaryElement.findFirst({where:{elementId:source.entityId,status:{not:'APPROVED'}}}))fail('임시 원본은 개별 검토·승인 흐름을 먼저 완료해주세요.');
   if(isNew){const duplicates=await tx.catalogContentSource.findMany({where:{kind,currentVersion:{is:{content:{path:'$.name',equals:v.name}}}},select:{entityId:true},take:10});if(duplicates.length&&v.duplicateAccepted!=='YES')fail('같은 이름의 기존 원본 후보가 있습니다. ID를 확인하거나 duplicateAccepted=YES로 별도 신규 등록을 명시해주세요: '+duplicates.map(d=>d.entityId).join(', '));}
   if(v.record==='SOURCE'){
    const definition=objectCell(v.definition??'','신규 요소 정의'),payload=catalogElementSaveSchema.parse({kind:'ELEMENT',entityId:null,expectedVersionNumber:null,values:{name:v.name,customerText:null,defaultPlaceId:null,definition},reason:input.reason}),s=await new CatalogElementService(tx).save(payload,actor);
    source=await new CatalogVersionService(tx).getSource('ELEMENT',s!.entityId);
   }else{
    const old=source?await tx.catalogVersionPlacement.findMany({where:{ownerKind:kind,ownerEntityId:source.entityId,parentVersionNumber:source.currentVersionNumber!},include:{fields:{orderBy:{fieldKey:'asc'}}},orderBy:{orderIndex:'asc'}}):[],prior=pinnedPlacementInput(old).map(p=>({...p,clientKey:p.placementId!})),placements=structuredClone(prior);summary.beforeCount=prior.length;
    if(old.some(p=>p.role!==(v.kind==='SET'?'SET_MEMBER':v.kind==='BLOCK'?'BLOCK_ELEMENT':'JOURNEY_BLOCK')))fail('별도 연결 이동·지원하지 않는 배치 역할은 전용 편집에서 먼저 검토해주세요.');
    const dayCount=isNew?integer(v.dayCount||'1','부모 일수',1,v.kind==='BLOCK'?30:60):Number(content.dayCount??1),name=isNew?v.name!:String(content.name),seen=new Set<string>(),removed:string[]=[],edited:string[]=[],replaced:string[]=[],ordered=new Map<string,number>();
    if(!isNew&&((v.name&&v.name!==content.name)||(v.dayCount&&Number(v.dayCount)!==dayCount)||(v.nightCount&&Number(v.nightCount)!==Number(content.nightCount??0))))fail('기존 부모의 이름·일수 변경은 기본정보 편집에서 진행해주세요. 구성 파일은 구성만 변경합니다.');
    let definition=v.definition?objectCell(v.definition,'부모 정의'):v.kind==='SET'?structuredClone(content.setDefinition??newCatalogSetDefinition()):v.kind==='BLOCK'?structuredClone(content.blockTime??{...newBlockTime(),dayCount}):structuredClone(content.journeyTime??newJourneyTime(dayCount));
    if(v.participation){if(v.kind==='BLOCK')definition={...rec(definition),groups:objectCell(v.participation,'블록 참여 범위')};else if(v.kind!=='JOURNEY')fail('세트 참여 범위는 배치 행에 지정해주세요.');}
    const setDef=v.kind==='SET'?catalogSetDefinitionSchema.parse(definition):null,block=v.kind==='BLOCK'?blockTimeSchema.parse(definition):null,journey=v.kind==='JOURNEY'?journeyTimeSchema.parse(definition):null;
    for(const change of changes){const x=change.values,action=x.action!,existing=x.placementId?prior.find(p=>p.placementId===x.placementId):undefined;
     if(x.placementId&&!existing)fail(`레코드 ${change.rowNumber}: 현재 부모에 없는 배치 ID입니다.`);if(x.placementId&&seen.has(x.placementId))fail('같은 배치에 작업을 두 번 지정할 수 없습니다. 날짜별 표현은 하나의 실행으로 합쳐주세요.');if(x.placementId)seen.add(x.placementId);
     const path=x.path?z.array(z.string()).length(1).parse(objectCell(x.path,'배치 경로')):existing?[existing.placementId!]:[];if(existing&&JSON.stringify(path)!==JSON.stringify([existing.placementId]))fail('배치 경로와 부모 소유 ID가 다릅니다. 중첩 하위는 해당 부모 행으로 분리해주세요.');if(!existing&&path.length)fail('새 구성의 실제 경로는 저장 후 생성됩니다.');
     const index=existing?placements.findIndex(p=>p.placementId===existing.placementId):-1;
     if(action==='EXCLUDE'){if(['childKey','childKind','childId','childVersion','position','dayOffset','executionId','startDay','startTime','endDay','endTime','durationMinutes','participation'].some(k=>x[k]))fail('제외 행에는 하위 선택·시각·순서를 함께 지정하지 않습니다.');placements.splice(index,1);removed.push(existing!.placementId!);if(block)block.events=block.events.filter(e=>e.placementKey!==existing!.placementId);if(journey)journey.entries=journey.entries.filter(e=>e.placementKey!==existing!.placementId);summary.operations.push({rowNumber:change.rowNumber,key:x.key!,action,path,child:existing!.childEntityId,dayOffset:existing!.dayOffset,executionId:null,participation:null});continue;}
     if(['KEEP','REORDER'].includes(action)&&['childKey','startDay','startTime','endDay','endTime','durationMinutes','participation'].some(k=>x[k]))fail('유지·정렬 행에 시각·참여·교체를 혼합하지 않습니다. UPDATE/REPLACE를 명시해주세요.');
     let child:Saved;if(x.childKey){child=saved.get(x.childKey)!;}else if(x.childId){if(!['ELEMENT','SET','BLOCK'].includes(x.childKind??''))fail('하위 종류를 명시해주세요.');const version=integer(x.childVersion,'고정 하위 버전',1),h=await tx.catalogContentVersion.findUnique({where:{sourceKind_sourceEntityId_number:{sourceKind:nativeKind(x.childKind!),sourceEntityId:x.childId,number:version}}});if(!h)fail('실제 하위 ID·고정 버전이 없습니다.');if(x.childKind==='SET'&&rec(h!.content).composition!=='SET'||x.childKind==='ELEMENT'&&rec(h!.content).composition==='SET')fail('단일 요소와 세트의 하위 종류가 다릅니다.');child={kind:x.childKind!,id:x.childId,version,created:false};}else if(existing){child={kind:existing.childKind,id:existing.childEntityId,version:existing.childVersionNumber,created:false};}else fail('추가·교체에는 하위 키 또는 실제 ID·고정 버전이 필요합니다.');
     if(['KEEP','REORDER'].includes(action)&&((x.dayOffset&&Number(x.dayOffset)!==existing!.dayOffset)||(action==='KEEP'&&x.position)))fail('유지·정렬 행은 날짜·시각 변경을 포함할 수 없습니다.');if(action==='REPLACE'&&!x.childKey&&!x.childId)fail('교체할 하위 키 또는 실제 ID·버전을 명시해주세요.');
     if(action!=='REPLACE'&&existing&&(existing.childEntityId!==child!.id||existing.childVersionNumber!==child!.version))fail('하위 원본·버전 교체는 REPLACE로 명시해주세요.');
     const replace=action==='REPLACE';if(replace&&existing!.fields.length)fail('개별값이 있는 교체는 전용 편집에서 검토해주세요. 파일에서 이전 값을 조용히 제거하지 않습니다.');
     const item=existing?structuredClone(existing):{clientKey:x.key!,placementId:null,role:(v.kind==='SET'?'SET_MEMBER':v.kind==='BLOCK'?'BLOCK_ELEMENT':'JOURNEY_BLOCK') as 'SET_MEMBER'|'BLOCK_ELEMENT'|'JOURNEY_BLOCK',childKind:nativeKind(child!.kind),childEntityId:child!.id,childVersionNumber:child!.version,dayOffset:0,fromKey:null,toKey:null,fields:[]};
     if(replace&&v.kind==='SET'){removed.push(existing!.placementId!);item.clientKey=x.key!;item.placementId=null;}
     item.childKind=nativeKind(child!.kind);item.childEntityId=child!.id;item.childVersionNumber=child!.version;if(x.dayOffset)item.dayOffset=integer(x.dayOffset,'배치 날짜 오프셋',0,59);
     if((v.kind==='SET'||v.kind==='BLOCK')&&item.childKind!=='ELEMENT'||v.kind==='JOURNEY'&&item.childKind!=='BLOCK')fail('부모 레이어와 하위 원본 종류가 다릅니다.');
     if(!existing||replace){if(x.repeatAccepted!=='YES'&&placements.some(p=>p!==placements[index]&&p.childEntityId===child!.id&&p.childVersionNumber===child!.version))fail('같은 원본의 반복 배치입니다. repeatAccepted=YES로 의도를 확인해주세요.');}
     if(x.participation){const value=objectCell(x.participation,'참여 범위');if(v.kind==='SET'){const apps=setDef!.applications??{};apps[JSON.stringify([item.clientKey])]={...(apps[JSON.stringify([item.clientKey])]??{}),participants:value} as never;setDef!.applications=apps;}else fail('블록·여정의 실제 조·참여 범위는 부모 definition의 구조화된 groups/내부 편집에 지정해주세요.');}
     if(block){let e=block.events.find(e=>e.placementKey===existing?.placementId);if(!e){e={placementKey:item.clientKey,executionId:x.executionId||executionKey(input,x.key!),start:{mode:'UNSET'},end:{mode:'UNSET'},durationMinutes:null};block.events.push(e);}if(x.executionId&&x.executionId!==e.executionId)fail('기존 실행 ID를 바꾸지 않습니다. 날짜를 넘겨도 실행은 하나입니다.');
      for(const edge of ['start','end']as const){const day=x[edge+'Day'],time=x[edge+'Time'];if(day||time){if(!day||!time)fail('시작·종료의 일차와 시각을 함께 지정해주세요.');e[edge]={mode:'FIXED',day:integer(day,'시각 일차',1,31),minute:clock(time!)};}}
      if(x.durationMinutes)e.durationMinutes=integer(x.durationMinutes,'소요시간');if(replace)edited.push(existing!.placementId!);
     }else if(journey){let e=journey.entries.find(e=>e.placementKey===existing?.placementId);if(!e){e=sourceJourneyTiming(item.clientKey);journey.entries.push(e);}if(x.startTime){e.mode='FIXED';e.minute=clock(x.startTime);e.anchorKey=null;e.gap=0;}if(['startDay','endDay','endTime','durationMinutes','executionId'].some(k=>x[k]))fail('여정 블록은 dayOffset·startTime을 사용합니다. 내부 실행은 블록 부모에서 편집해주세요.');if(replace)replaced.push(existing!.placementId!);
     }else if(['executionId','startDay','startTime','endDay','endTime','durationMinutes'].some(k=>x[k]))fail('세트의 시간·실행은 하위 원본 또는 전용 배치별 값 편집에서 지정해주세요.');
     if(existing)placements.splice(index,1,item);else placements.push(item);if(x.position)ordered.set(item.clientKey,integer(x.position,'순서',1,200));else if(action==='REORDER')fail('정렬에는 position이 필요합니다.');
     summary.operations.push({rowNumber:change.rowNumber,key:x.key!,action,path,child:x.childKey?`파일 키 ${x.childKey}`:`${child!.id} v${child!.version}`,dayOffset:item.dayOffset,executionId:block?.events.find(e=>e.placementKey===item.clientKey)?.executionId??null,participation:x.participation?objectCell(x.participation,'참여'):null,timing:block?(()=>{const e=block.events.find(e=>e.placementKey===item.clientKey)!;const p=(v:typeof e.start)=>v.mode==='FIXED'?`${v.day}일차 ${v.minute===null?'시각 미정':String(Math.floor(v.minute/60)).padStart(2,'0')+':'+String(v.minute%60).padStart(2,'0')}`:v.mode==='RELATIVE'?'다른 실행과 상대 연결':'시각 미정';return `${p(e.start)} → ${p(e.end)} · ${e.durationMinutes??'미정'}분`;})():journey?x.startTime?`지정 시작 ${x.startTime}`:'블록 원본 시각 유지':'하위 구성 기준'});
    }
    if(ordered.size){if(new Set(ordered.values()).size!==ordered.size||[...ordered.values()].some(n=>n>placements.length))fail('정렬 위치는 결과 구성 범위의 고유 순서여야 합니다.');const slots:Array<typeof placements[number]|undefined>=Array(placements.length).fill(undefined);for(const p of placements)if(ordered.has(p.clientKey))slots[ordered.get(p.clientKey)!-1]=p;const rest=placements.filter(p=>!ordered.has(p.clientKey));placements.splice(0,placements.length,...slots.map(p=>p??rest.shift()!));}
    if(block){const resolved=resolveBlockTime(block);for(const p of placements){const t=resolved.find(e=>e.placementKey===p.clientKey);if(t?.startDay!==null&&t?.startDay!==undefined)p.dayOffset=t.startDay-1;}for(const o of summary.operations){const t=resolved.find(e=>e.executionId===o.executionId);if(t?.startDay!==null&&t?.startDay!==undefined)o.dayOffset=t.startDay-1;}}
    if(setDef){const result=await saveElementSet(tx,{kind:'ELEMENT',entityId:source?.entityId??null,expectedVersionNumber:source?.currentVersionNumber??null,name,customerText:content.customerText??null,definition:setDef,placements,reason:input.reason},true,trusted);source=await new CatalogVersionService(tx).getSource('ELEMENT',result!.entityId!);}
    if(block)source=await saveBlockTime(tx,{kind:'BLOCK',entityId:source?.entityId??null,expectedVersionNumber:source?.currentVersionNumber??null,name,definition:block,placements,editedPlacementIds:edited,removedPlacementIds:removed,reason:input.reason},actor,undefined,trusted);
    if(journey){if(!source)source=await saveJourneyDefaults(tx,{kind:'JOURNEY',entityId:null,expectedVersionNumber:null,name,dayCount,nightCount:integer(v.nightCount||'0','박수',0,60),reason:input.reason});source=await saveJourneyTime(tx,{kind:'JOURNEY',entityId:source!.entityId,expectedVersionNumber:source!.currentVersionNumber,name,dayCount,nightCount:Number(content.nightCount??v.nightCount??0),definition:journey,...(v.participation?{blockEdits:objectCell(v.participation,'여정 내부 참여 편집')}:{ }),placements,excludedPlacementIds:removed,replacedPlacementIds:replaced,reason:input.reason},trusted);}
    summary.afterCount=placements.length;
   }
   if(!source?.currentVersionNumber)fail('저장 결과 버전을 확인할 수 없습니다.');
   if(!isNew&&priorState?.transfer&&priorState.version!==source!.currentVersionNumber)trusted.push({childEntityId:source!.entityId,childVersionNumber:source!.currentVersionNumber!});
   if(isNew){const h=await tx.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind,entityId:source!.entityId}}});if(h.usageStatus!=='INACTIVE'||h.draftCompleteness!=='INCOMPLETE')source=await new CatalogVersionService(tx).updateLifecycle({kind,entityId:h.entityId,expectedRevision:h.revision,usageStatus:'INACTIVE',draftCompleteness:'INCOMPLETE',reason:input.reason});trusted.push({childEntityId:source!.entityId,childVersionNumber:source!.currentVersionNumber!});}
   saved.set(key,{kind:v.kind!,id:source!.entityId,version:source!.currentVersionNumber!,created:isNew});summary.id=dry&&isNew?null:source!.entityId;summary.version=dry&&isNew?null:source!.currentVersionNumber!;summary.status=isNew?'NEW':Number(v.version)===source!.currentVersionNumber?'UNCHANGED':'UPDATE';summary.name=String(rec(source!.currentVersion?.content).name??v.name);const final=rec(source!.currentVersion?.content);summary.configurationAfter=final.elementDefinition??final.setDefinition??final.blockTime??final.journeyTime??null;if(input.scope&&summary.status==='UPDATE')summary.review=await reviewParent(tx,kind,source!.entityId,source!.currentVersionNumber!);
   results.push(summary);
  }catch(error){if(!dry)throw error;results.push({...summary,status:'ERROR',message:error instanceof z.ZodError?error.issues.map(i=>`${i.path.join('.')}: ${i.message}`).join(' · '):error instanceof Error?error.message:'구성 검증 실패'});for(const remaining of d.order.slice(d.order.indexOf(key)+1)){const o=d.owners.find(r=>r.values.key===remaining)!;results.push({...summary,key:remaining,rowNumber:o.rowNumber,name:o.values.name||o.values.id!,kind:o.values.kind!,status:'DEPENDENCY_BLOCKED',message:'앞선 구성 오류를 해결한 후 다시 검증해주세요.',id:o.values.id||null,version:null,operations:[]});}break;}
 }
 return {results,excluded:d.rows.filter(r=>d.input.excluded.includes(r.rowNumber)).map(r=>({rowNumber:r.rowNumber,key:r.values.key,action:r.values.action})),order:d.order};
}
/** Native validators run in a transaction that is always rolled back, including successful previews. */
export async function compositionPlan(db:PrismaClient,raw:unknown,actor:CatalogResolvedActor){
 guard(actor);const d=compositionRecords(raw);let result:Record<string,unknown>|undefined;const rollback=new Error('COMPOSITION_PREVIEW_ROLLBACK');
 try{await db.$transaction(async tx=>{await tx.catalogWriteState.update({where:{key:'catalog'},data:{value:{increment:0}}});if(actor.employeeId){const employee=await tx.employee.findUnique({where:{id:actor.employeeId}});if(!employee?.isActive||employee.role!=='ADMIN')throw new DomainError('FORBIDDEN','현재 관리자 권한이 필요합니다.');}const b=await basis(tx,d);if(d.rows.length>b.policy.maxBatchRows)fail('현재 정책의 파일 레코드 한도를 초과했습니다.');const output=await executeComposition(tx,d.input,actor,true);result={...output,input:d.input,planHash:hash(canonical({input:d.input,basis:b})),counts:{parents:d.owners.filter(r=>r.values.record==='PARENT').length,sources:d.owners.filter(r=>r.values.record==='SOURCE').length,placements:d.placements.length,new:output.results.filter(r=>r.status==='NEW').length,update:output.results.filter(r=>r.status==='UPDATE').length,unchanged:output.results.filter(r=>r.status==='UNCHANGED').length,errors:output.results.filter(r=>['ERROR','DEPENDENCY_BLOCKED'].includes(r.status)).length,excluded:output.excluded.length}};throw rollback;},{isolationLevel:'ReadCommitted',maxWait:10000,timeout:15000});}catch(e){if(e!==rollback)throw e;}return result!;
}
const applySchema=z.object({input:compositionInputSchema,planHash:z.string().length(64),reason:z.string().min(1)}).strict();
async function checkedInput(tx:Tx,raw:unknown,actor:CatalogResolvedActor){guard(actor);const data=applySchema.parse(raw),d=compositionRecords(data.input),b=await basis(tx,d);if(d.rows.length>b.policy.maxBatchRows)fail('파일 레코드 정책 한도를 초과했습니다.');if(hash(canonical({input:d.input,basis:b}))!==data.planHash)throw new DomainError('STALE_PREVIEW','파일·부모·하위 원본 기준이 바뀌었습니다. 다시 검증해주세요.');return {data,d};}
export async function createCompositionJob(tx:Tx,raw:unknown,actor:CatalogResolvedActor){const {data}=await checkedInput(tx,raw,actor);const {createCatalogJob}=await import('./catalog-job.service');const j=await createCatalogJob(tx,actor,{rows:[{rowKey:'composition-batch',operation:'COMPOSITION_APPLY',payload:data,dependsOn:[]}]});return {id:j.id};}
export async function applyComposition(tx:Tx,raw:unknown,actor:CatalogResolvedActor){const {data,d}=await checkedInput(tx,raw,actor),output=await executeComposition(tx,data.input,actor,false),changed=output.results.some(r=>['NEW','UPDATE'].includes(r.status));return {...output,_auditBefore:{filename:data.input.filename,fileHash:hash(canonical(data.input.text)),parents:d.owners.map(r=>({key:r.values.key,id:r.values.id||null,version:r.values.version||null}))},_auditAfter:output,_command:{status:changed?'SUCCEEDED':'UNCHANGED',changed}};}
export async function compositionJob(tx:Tx,id:string,actor:CatalogResolvedActor){guard(actor);const j=await tx.catalogJob.findUnique({where:{id},include:{rows:{include:{command:true}}}});if(!j||j.actorKey!==actor.key||j.rows.some(r=>r.operation!=='COMPOSITION_APPLY'))fail('접근 가능한 중첩 구성 작업이 없습니다.');const row=j!.rows[0]!;return {id:j!.id,status:j!.status,message:row.command?.errorMessage??row.errorCode,result:row.command?.result??null,commandId:row.commandId};}
const exportOwner=z.object({kind:z.enum(['SET','BLOCK','JOURNEY']),id:z.string().min(1).max(191)}).strict();
export async function compositionExport(tx:Tx,raw:unknown,actor:CatalogResolvedActor){
 guard(actor);
 const input=z.union([exportOwner,z.object({scope:compositionScopeSchema}).strict()]).parse(raw);
 const selected='scope' in input?input.scope:null;
 const kind='scope' in input?input.scope.kind:input.kind;
 const targets='scope' in input?input.scope.parents:[{id:input.id,version:null,revision:null}];
 const rows:Record<string,unknown>[]=[],paths=[];
 for(const [index,target] of targets.entries()){
  const native=nativeKind(kind),h=await new CatalogVersionService(tx).getSource(native,target.id);
  if(!h?.currentVersion||!h.currentVersionNumber)throw new DomainError('VALIDATION_FAILED','실제 부모 ID를 확인해주세요.');
  if(target.version!==null&&(h.currentVersionNumber!==target.version||h.revision!==target.revision))throw new DomainError('CONFLICT','선택 이후 부모 기준이 바뀌었습니다. 대량 관리에서 다시 선택해주세요.');
  const c=rec(h.currentVersion.content),key=selected?`parent-${index+1}`:'parent';
  if(selected&&(kind==='SET'&&c.composition!=='SET'||kind==='BLOCK'&&c.shape!=='DAY'||!h.legacyBaseMatchesCurrent))
   fail('선택한 원본의 종류·이관 상태를 개별 편집에서 먼저 확인해주세요.');
  const tree=await new CatalogPinnedService(tx).resolve(native,target.id,h.currentVersionNumber);
  if(!tree.complete)fail('고정 구성을 먼저 검토해주세요.');
  rows.push({formatVersion:COMPOSITION_VERSION,record:'PARENT',key,kind,mode:'UPDATE',id:target.id,version:h.currentVersionNumber,revision:h.revision,name:c.name,dayCount:c.dayCount,nightCount:c.nightCount});
  const direct=await tx.catalogVersionPlacement.findMany({where:{ownerKind:native,ownerEntityId:target.id,parentVersionNumber:h.currentVersionNumber},orderBy:{orderIndex:'asc'}});
  for(const [i,p] of direct.entries()){
   const child=tree.nodes.find(n=>n.placementPath.length===1&&n.placementId===p.placementId);
   rows.push({formatVersion:COMPOSITION_VERSION,record:'PLACEMENT',key:selected?`${key}-p${i+1}`:`p${p.orderIndex+1}`,parentKey:key,
    action:'KEEP',placementId:p.placementId,path:JSON.stringify([p.placementId]),
    childKind:p.childKind==='ELEMENT'&&child?.content.composition==='SET'?'SET':p.childKind,
    childId:p.childEntityId,childVersion:p.childVersionNumber,dayOffset:p.dayOffset});
  }
  paths.push(...tree.nodes.filter(n=>n.placementPath.length).map(n=>({...(selected?{parentId:target.id}:{}),path:n.placementPath,kind:n.kind,id:n.entityId,version:n.versionNumber,name:n.content.name})));
 }
 if(rows.length>Math.min(100,(await catalogPolicy(tx)).maxBatchRows))fail('파일 레코드 한도를 초과했습니다. 부모를 나눠 선택해주세요.');
 const text=csvWrite([Array.from(compositionColumns),...rows.map(r=>compositionColumns.map(k=>r[k]??''))]);
 if(Buffer.byteLength(text,'utf8')>CSV_MAX_BYTES)fail('파일 크기 한도를 초과했습니다. 부모를 나눠 선택해주세요.');
 return {filename:`${kind}-COMPOSITION1.csv`,text,count:rows.length-targets.length,paths};
}

export async function retryCompositionPayload(tx:Tx,old:Record<string,unknown>,text:unknown,reason:string,actor:CatalogResolvedActor){
 guard(actor);
 const original=compositionRecords(old.input),input=compositionInputSchema.parse({...original.input,text:text??original.input.text,reason}),updated=compositionRecords(input);
 const scope=(d:typeof original)=>d.selected.map(r=>{
  const v=r.values;
  return [v.record,v.key,v.parentKey,v.kind,v.mode,v.id,v.placementId,v.path,v.childKey,v.childKind,v.childId,v.executionId].map(x=>x??'');
 }).sort((a,b)=>String(a[1]).localeCompare(String(b[1])));
 if(hash(canonical(scope(original)))!==hash(canonical(scope(updated))))fail('재처리에서는 기존 부모·배치·하위 식별 범위를 변경할 수 없습니다.');
 const file=parseCatalogCsv(input.text),header=file.rows[0]!;
 const parents:Array<{key:string|undefined;name?:string;id?:string;previousVersion?:string;previousRevision?:string;currentVersion?:number;currentRevision?:number}>=[];
 for(const r of updated.owners){
  const v=r.values;if(v.mode!=='UPDATE'){parents.push({key:v.key,name:v.name});continue;}
  const current=await tx.catalogContentSource.findUnique({where:{kind_entityId:{kind:nativeKind(v.kind!),entityId:v.id!}}});
  if(!current?.currentVersionNumber)throw new DomainError('VALIDATION_FAILED','기존 부모의 버전을 조회할 수 없습니다.');
  parents.push({key:v.key,id:v.id,previousVersion:v.version,previousRevision:v.revision,currentVersion:current.currentVersionNumber,currentRevision:current.revision});
  file.rows[r.rowNumber-1]![header.indexOf('version')]=String(current.currentVersionNumber);
  file.rows[r.rowNumber-1]![header.indexOf('revision')]=String(current.revision);
 }
 input.text=csvWrite(file.rows);
 if(input.scope)input.scope={...input.scope,parents:input.scope.parents.map(target=>{
  const parent=parents.find(p=>p.id===target.id);
  return {...target,version:parent!.currentVersion!,revision:parent!.currentRevision!};
 })};
 const refreshed=compositionRecords(input),b=await basis(tx,refreshed);
 if(refreshed.rows.length>b.policy.maxBatchRows)fail('파일 레코드 정책 한도를 초과했습니다.');
 return {payload:{input,planHash:hash(canonical({input,basis:b})),reason},comparison:{parents,operations:refreshed.placements.map(r=>({key:r.values.key,action:r.values.action}))}};
}
