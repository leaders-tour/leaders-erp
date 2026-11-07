import type {Prisma} from '@prisma/client';
import {
 catalogPerformanceInput, elementActionTypeSchema, historyDateRange, setSourceMinutes, type CatalogPerformanceMetric, type CatalogPerformanceReport,
} from '@tour/validation';
import {z} from 'zod';
import {DomainError} from '../../lib/errors';
import type {CatalogResolvedActor} from './catalog-command.types';
import {parseCatalogDocumentTrace,resolveCatalogDocumentTrace} from './catalog-document-trace';
import {readPerformanceStops} from './catalog-performance-stops';
import {readExecutionPlans,summarizeExecutionPerformance} from './catalog-execution-performance';
import {catalogPolicy} from './catalog-policy';
import {canonical,hash} from './catalog-version.service';

const pageSize=10;
const placeReference=z.object({
 referenceKind:z.literal('PLACE'),fieldPath:z.enum(['defaultPlaceId','elementDefinition.fields.startLocation','elementDefinition.fields.endLocation']),
 referenceEntityId:z.string(),referenceVersionNumber:z.number().int().positive(),content:z.object({name:z.string().min(1)}),
});
const node=z.object({
 kind:z.string(),entityId:z.string(),versionNumber:z.number().int().positive(),
 placementPath:z.array(z.string()),content:z.object({name:z.string().optional(),composition:z.string().optional(),elementDefinition:z.unknown(),defaultPlaceId:z.unknown()}),
 references:z.array(z.unknown()).default([]),
});
const treeSchema=z.object({nodes:z.array(node).min(1),issues:z.array(z.object({code:z.string()}))});
const useSnapshot=z.object({tree:treeSchema});
type Tree=z.infer<typeof treeSchema>;
type Scope=z.output<typeof catalogPerformanceInput>;
type Usage=CatalogPerformanceReport['usage'];
type Documents=CatalogPerformanceReport['documents'];
type EstimateEvidence=CatalogPerformanceReport['linkedEvidence']['estimates'];
type ContractEvidence=CatalogPerformanceReport['linkedEvidence']['contracts'];
type Tx=Prisma.TransactionClient;
type DateRange=ReturnType<typeof historyDateRange>;

function status(state:'MISSING_DATA'|'FILTER_EMPTY'|'UNINTEGRATED'|'FAILED',message:string):CatalogPerformanceMetric{
 return {state,count:null,message};
}
function count(value:number,message:string):CatalogPerformanceMetric{
 return {state:value===0?'ZERO':'VALUE',count:value,message};
}
function matches(tree:Tree,scope:Scope){
 return tree.nodes.filter(n=>n.kind==='ELEMENT'&&n.entityId===scope.entityId);
}
function unknownComposition(tree:Tree){
 return tree.issues.some(i=>i.code==='UNPINNED_COMPOSITION');
}
function inRange(date:Date,range:DateRange){
 return (!range.gte||date>=range.gte)&&(!range.lt||date<range.lt);
}

async function readUses(tx:Tx,scope:Scope,actor:CatalogResolvedActor,range:DateRange,limit:number,nodeLimit:number,now:number):Promise<{usage:Usage;execution:CatalogPerformanceReport['execution']}>{
 const empty={page:1,pages:1,rows:[]};
 const uses=await tx.catalogRootUse.findMany({
  where:{currentRevisionNumber:{not:null},...(actor.role==='ADMIN'?{}:{ownerEmployeeId:actor.employeeId??'NONE'})},
  select:{id:true,createdAt:true,currentRevisionNumber:true},take:limit+1,
 });
 const blank=(metric:CatalogPerformanceMetric)=>({usage:{...empty,metric},execution:emptyExecution(metric.state==='FAILED'?'FAILED':'MISSING_DATA')});
 if(uses.length>limit)return blank(status('FAILED','저장 사용본 조회 한도를 초과했습니다.'));
 const created=new Map(uses.map(use=>[use.id,use]));
 // Read bounded keys first, then load snapshots without asking MySQL to sort large JSON.
 const revisions=await tx.catalogUseRevision.findMany({
  where:{useId:{in:[...created.keys()]}},select:{useId:true,number:true},take:limit+1,
 });
 if(revisions.length>limit)return blank(status('FAILED','사용본 개정 조회 한도를 초과했습니다.'));
 if(!revisions.length)return blank(status('MISSING_DATA','접근 가능한 저장 사용본이 없습니다.'));
 const plans:ReturnType<typeof readExecutionPlans>['plans']=[];
 let unconfirmed=0,excluded=0;
 const found=new Map<string,Usage['rows'][number]>();
 let hasElement=false,hasInRange=false,unchecked=false,readNodes=0;
 for(let offset=0;offset<revisions.length;offset+=50){
  const snapshots=await tx.catalogUseRevision.findMany({where:{OR:revisions.slice(offset,offset+50)}});
  for(const revision of snapshots){
   if(hash(canonical(revision.snapshot))!==revision.contentHash)throw new Error('Invalid use snapshot hash');
   const {tree}=useSnapshot.parse(revision.snapshot),root=tree.nodes[0]!;
   if(root.kind!==revision.sourceKind||root.entityId!==revision.sourceEntityId||root.versionNumber!==revision.baseVersionNumber||root.placementPath.length)throw new Error('Invalid use root');
   readNodes+=tree.nodes.length;
   if(readNodes>nodeLimit)return blank(status('FAILED','사용본 배치 조회 한도를 초과했습니다.'));
   const elements=matches(tree,scope),use=created.get(revision.useId)!;
   const {createdAt}=use;
   const selected=elements.filter(n=>scope.version===undefined||n.versionNumber===scope.version);
   if(selected.length&&use.currentRevisionNumber===revision.number){
    const metadata=new Map(selected.map(node=>{
     const definition=z.object({type:elementActionTypeSchema}).safeParse(node.content.elementDefinition);
     const places=new Map<string,{id:string;name:string;version:number}>();
     for(const raw of node.references){
      const ref=placeReference.safeParse(raw);
      if(!ref.success)continue;
      const {referenceEntityId:id,referenceVersionNumber:version,content:{name}}=ref.data;
      places.set(id,{id,name,version});
     }
     return [JSON.stringify(node.placementPath),{elementVersion:node.versionNumber,placementPath:node.placementPath,useName:root.content.name??'저장 사용본',
      type:node.content.composition==='SET'?'SET':definition.success?definition.data.type:null,places:[...places.values()]}];
    }));
    const result=readExecutionPlans(revision.snapshot,revision.useId,revision.number,revision.sourceKind,selected.map(n=>n.placementPath),metadata);
    for(const plan of result.plans)if(inRange(new Date(plan.start*60000),range))plans.push(plan);
    unconfirmed+=result.unconfirmed;
    excluded+=result.excluded;
   }
   hasElement||=elements.length>0;
   if(!inRange(createdAt,range))continue;
   hasInRange=true;
   unchecked||=unknownComposition(tree);
   if(!selected.length)continue;
   const row=found.get(revision.useId);
   if(row&&row.revision>revision.number){row.matchingRevisions++;continue;}
   found.set(revision.useId,{id:revision.useId,name:root.content.name??'저장 사용본',createdAt:createdAt.toISOString(),
    revision:revision.number,matchingRevisions:(row?.matchingRevisions??0)+1,placements:selected.length});
  }
 }
 const execution=summarizeExecutionPerformance(plans,now/60000,null,unconfirmed,excluded,scope);
 if(!found.size){
  if(unchecked)return {execution,usage:{...empty,metric:status('MISSING_DATA','고정 배치가 없는 기존 구성이 있어 선택 범위의 건수를 확인할 수 없습니다.')}};
  return {execution,usage:{...empty,metric:hasElement||!hasInRange?status('FILTER_EMPTY','선택한 기간·버전에 해당하는 사용본이 없습니다.')
   :count(0,'접근 가능한 저장 사용본의 고정 구성에서 이 요소가 사용된 기록이 0건입니다.')}};
 }
 const sorted=[...found.values()].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||a.id.localeCompare(b.id));
 const pages=Math.ceil(sorted.length/pageSize),page=Math.min(scope.page,pages);
 return {execution,usage:{metric:count(found.size,unchecked?'고정 구성에서 확인된 사용본 수입니다. 기준 배치가 없는 기존 구성은 별도 확인이 필요합니다.':'사용본 생성일 기준 · 같은 사용본의 여러 배치·개정은 한 건'),
  page,pages,rows:sorted.slice((page-1)*pageSize,page*pageSize)}};
}

function emptyExecution(planState:'MISSING_DATA'|'FAILED') {
 return {...summarizeExecutionPerformance([],0,null,0,0),planState};
}

async function readDocuments(tx:Tx,scope:Scope,actor:CatalogResolvedActor,range:DateRange,limit:number):Promise<Documents&{estimates:EstimateEvidence}>{
 const empty={unlinked:0,unchecked:0,rows:[],estimates:[]};
 const documents=await tx.confirmationDocument.findMany({
  where:{status:{in:['PUBLISHED','ARCHIVED']},...(actor.role==='ADMIN'?{}:{createdByEmployeeId:actor.employeeId??'NONE'})},
  select:{id:true,documentNumber:true,versionNumber:true,publishedAt:true,planVersion:{select:{id:true,versionNumber:true}}},
  take:limit+1,
 });
 if(documents.length>limit)return {...empty,metric:status('FAILED','확정서 조회 한도를 초과했습니다.')};
 if(!documents.length)return {...empty,metric:status('MISSING_DATA','접근 가능한 발행·보관 확정서가 없습니다.')};
 let unlinked=0,unchecked=0,traceCount=0,hasElement=false,matched=0;
 const rows:Documents['rows']=[];
 const estimates=new Map<string,EstimateEvidence[number]>();
 documents.sort((a,b)=>(b.publishedAt?.getTime()??0)-(a.publishedAt?.getTime()??0)||a.id.localeCompare(b.id));
 const selectedDocs=documents.filter(doc=>!doc.publishedAt||inRange(doc.publishedAt,range));
 for(let offset=0;offset<selectedDocs.length;offset+=50){
 const page=selectedDocs.slice(offset,offset+50);
 const snapshots=await tx.confirmationDocument.findMany({where:{id:{in:page.map(d=>d.id)}},select:{id:true,snapshot:true}});
 const byId=new Map(snapshots.map(d=>[d.id,d.snapshot]));
 for(const doc of page){
  const trace=parseCatalogDocumentTrace(byId.get(doc.id));
  if(!trace){unlinked++;continue;}
  if(!trace.success||(!doc.publishedAt&&(range.gte||range.lt))){unchecked++;continue;}
  try{
   const {tree}=await resolveCatalogDocumentTrace(tx,trace.data,actor);
   const checked=treeSchema.parse(tree),nodes=matches(checked,scope);
   traceCount++;
   if(unknownComposition(checked))unchecked++;
   hasElement||=nodes.length>0;
   if(!nodes.some(n=>scope.version===undefined||scope.version===n.versionNumber))continue;
   matched++;
   if(doc.planVersion&&!estimates.has(doc.planVersion.id)){
    estimates.set(doc.planVersion.id,{id:doc.planVersion.id,version:doc.planVersion.versionNumber,documentId:doc.id,documentVersion:doc.versionNumber});
   }
   if(rows.length<pageSize)rows.push({id:doc.id,number:doc.documentNumber,version:doc.versionNumber,publishedAt:doc.publishedAt?.toISOString()??null});
  }catch(error){
   if(!(error instanceof z.ZodError)&&!(error instanceof DomainError&&['NOT_FOUND','FORBIDDEN','INTEGRITY_ERROR','REVIEW_REQUIRED'].includes(error.code)))throw error;
   unchecked++;
  }
 }
 }
 const metric=matched?count(matched,'선택 요소의 고정 구성이 확인된 확정서 버전 수입니다.')
  :unchecked?status('MISSING_DATA','확정서의 추적키·고정 구성·발행일을 확인할 수 없는 자료가 있습니다.')
  :unlinked?status('UNINTEGRATED','선택 범위에 카탈로그 추적키가 없는 확정서가 있습니다.')
  :!traceCount||hasElement||scope.from||scope.to||scope.version!==undefined?status('FILTER_EMPTY','선택한 발행 기간·원본 버전에 맞는 확정서가 없습니다.')
  :count(0,'확인 가능한 확정서의 고정 구성에서 이 요소가 연결된 기록이 0건입니다.');
 return {metric,unlinked,unchecked,rows,estimates:[...estimates.values()]};
}

async function readContracts(tx:Tx,estimates:EstimateEvidence,limit:number):Promise<{metric:CatalogPerformanceMetric;rows:ContractEvidence}>{
 const rows=await tx.contractDocumentStatus.findMany({
  where:{manualMatchedPlanVersionId:{in:estimates.map(row=>row.id)},manualMatchedAt:{not:null},
   manualMatchedByEmployeeId:{not:null},reviewTrashedAt:null},
  select:{id:true,documentNumberNorm:true,manualMatchedPlanVersionId:true,manualMatchedAt:true,computedAt:true,status:true,submittedCount:true},
  orderBy:{id:'asc'},take:limit+1,
 });
 if(rows.length>limit)return {metric:status('FAILED','계약 근거 조회 한도를 초과했습니다.'),rows:[]};
 if(!rows.length)return {metric:status('UNINTEGRATED','계약 업무에서 같은 견적 버전에 명시적으로 연결된 문서가 필요합니다.'),rows:[]};
 const verified=rows.filter(row=>row.manualMatchedAt&&row.computedAt>=row.manualMatchedAt);
 const completed=verified.filter(row=>row.status==='COMPLETED'&&row.submittedCount>0);
 if(!completed.length&&verified.length!==rows.length)return {metric:status('MISSING_DATA','최근 직원 연결의 계약 상태를 확인 중입니다.'),rows:[]};
 return {metric:count(completed.length,'발행 확정서의 견적 버전에 직원이 연결한 제출 완료 계약 문서 수입니다.'),
  rows:completed.slice(0,pageSize).map(row=>({id:row.id,documentNumber:row.documentNumberNorm,estimateId:row.manualMatchedPlanVersionId!}))};
}

export async function catalogPerformance(tx:Tx,raw:unknown,actor:CatalogResolvedActor):Promise<CatalogPerformanceReport>{
 const parsed=catalogPerformanceInput.safeParse(raw);
 if(!parsed.success)throw new DomainError('VALIDATION_FAILED','원본과 버전, 조회 기간을 확인해주세요.');
 const scope=parsed.data;
 const element=await tx.catalogElement.findUnique({where:{id:scope.entityId},select:{name:true,temporaryRequest:{select:{status:true,requesterEmployeeId:true}}}});
 if(!element||element.temporaryRequest&&element.temporaryRequest.status!=='APPROVED'&&actor.role!=='ADMIN'&&element.temporaryRequest.requesterEmployeeId!==actor.employeeId){
  throw new DomainError('NOT_FOUND','접근 가능한 일정요소가 없습니다.');
 }
 const policy=await catalogPolicy(tx);
 const source=await tx.catalogContentSource.findUnique({where:{kind_entityId:{kind:'ELEMENT',entityId:scope.entityId}},select:{currentVersionNumber:true}});
 const versions=(await tx.catalogContentVersion.findMany({where:{sourceKind:'ELEMENT',sourceEntityId:scope.entityId},select:{number:true},orderBy:{number:'desc'}})).map(row=>row.number);
 if(scope.version!==undefined&&!versions.includes(scope.version))throw new DomainError('NOT_FOUND','선택한 일정요소 버전이 없습니다.');
 const baselineVersion=scope.version??(versions.length===1?versions[0]:undefined);
 const baselineContent=baselineVersion===undefined?null:await tx.catalogContentVersion.findUnique({
  where:{sourceKind_sourceEntityId_number:{sourceKind:'ELEMENT',sourceEntityId:scope.entityId,number:baselineVersion}},select:{content:true},
 });
 const minutes=baselineContent?.content&&typeof baselineContent.content==='object'&&!Array.isArray(baselineContent.content)
  ?setSourceMinutes({path:[],content:baselineContent.content}):null;
 const baseline=minutes!==null&&baselineVersion!==undefined?{version:baselineVersion,minutes}:null;
 const now=Date.now();
 const range=historyDateRange(scope.from,scope.to,scope.zone);
 const noVersion=status('MISSING_DATA','이 요소의 고정 원본 버전이 없습니다.');
 const [{usage,execution},documents]=await Promise.all([
  versions.length?readUses(tx,scope,actor,range,policy.maxReadNodes,policy.maxReadNodes*policy.maxDepth,now)
   .catch(()=>({usage:{metric:status('FAILED','저장 사용본의 고정 구성을 읽지 못했습니다.'),page:1,pages:1,rows:[]},execution:emptyExecution('FAILED')})):
   {usage:{metric:noVersion,page:1,pages:1,rows:[]},execution:emptyExecution('MISSING_DATA')},
  versions.length?readDocuments(tx,scope,actor,range,policy.maxReadNodes)
   .catch(()=>({metric:status('FAILED','확정서 근거를 읽지 못했습니다.'),unlinked:0,unchecked:0,rows:[],estimates:[]})):
   {metric:noVersion,unlinked:0,unchecked:0,rows:[],estimates:[]},
 ]);
 const {estimates,...documentReport}=documents;
 const estimate=estimates.length
  ?count(estimates.length,'발행 확정서의 고정 일정과 연결된 고유 견적 버전 수입니다. 기간은 확정서 발행일을 따릅니다.')
  :documents.metric.state==='FAILED'||documents.metric.state==='FILTER_EMPTY'||documents.metric.state==='MISSING_DATA'?documents.metric
   :status('UNINTEGRATED','고정 일정과 견적 버전이 함께 연결된 발행 확정서가 필요합니다.');
 const [contracts,field]=await Promise.all([
  estimates.length?readContracts(tx,estimates,policy.maxReadNodes).catch(()=>({metric:status('FAILED','계약 근거를 읽지 못했습니다.'),rows:[]}))
   :Promise.resolve({metric:estimate.state==='UNINTEGRATED'?status('UNINTEGRATED','검증된 견적 버전과 직원이 연결한 계약 문서가 필요합니다.'):estimate,rows:[]}),
  readPerformanceStops(tx,execution.records.rows,policy.maxReadNodes).catch(():CatalogPerformanceReport['linkedEvidence']['field']=>({state:'FAILED',stops:{}})),
 ]);
 return {
  target:{id:scope.entityId,name:element.name,currentVersion:source?.currentVersionNumber??null,versions},
  usage,documents:documentReport,execution,baseline,asOf:new Date(now).toISOString(),
  linkedEvidence:{estimates:estimates.slice(0,pageSize),contracts:contracts.rows,field},
  external:{
   estimate,
   contract:contracts.metric,
   departure:status('UNINTEGRATED','여행 ID와 실제 출발 시각이 연결된 기록이 필요합니다.'),
   satisfaction:status('UNINTEGRATED','응답 ID·점수 척도와 해당 요소 실행의 연결이 필요합니다.'),
   actualDuration:status('UNINTEGRATED','실행 ID에 연결된 실제 시작·종료 기록이 필요합니다.'),
   delay:status('UNINTEGRATED','당시 예정시간과 실제 소요시간을 함께 확인한 자료가 필요합니다.'),
   unable:status('UNINTEGRATED','해당 실행의 수행 결과와 사유가 필요합니다.'),
  },
 };
}
