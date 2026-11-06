import {blockAnalysis} from './catalog-block-analysis.service';
import {assertBlockMovements} from './catalog-block-movement.service';
import {inspectStoredBlockMovements} from '@tour/validation';
import {buildBlockResourceContext,crossBlockResourceChecks} from './catalog-block-resources.service';
import {assertBlockGroupPlaces,assertBlockResourceRoutes} from './catalog-block-groups.service';
import { createHash, randomUUID } from 'node:crypto';
import type { Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { catalogPlacementExecutionKey } from '@tour/domain';
import {blockTimeSchema,bindBlockMembers,inspectBlockGroups,blockResourceProfileSchema,newBlockResourcePlan} from '@tour/validation';
import { DomainError } from '../../lib/errors';
import { canonical, hash } from './catalog-version.service';
import { CatalogPinnedService } from './catalog-pinned.service';
import type { CatalogResolvedActor } from './catalog-command.types';
const id=z.string().min(1).max(191);
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value=>{const d=new Date(value+'T00:00:00.000Z');return !Number.isNaN(+d)&&d.toISOString().slice(0,10)===value;},'실제 달력 날짜가 필요합니다.');
const zone=z.string().min(1).max(80).refine(value=>{try{new Intl.DateTimeFormat('en',{timeZone:value});return true;}catch{return false;}},'올바른 IANA 시간대가 필요합니다.');
const member=z.object({id,name:z.string().min(1).max(120),kind:z.enum(['TRAVELER','GUIDE','EMPLOYEE']).optional()}).strict();
const blockPlan=z.object({placementPath:z.array(id).max(32),definition:blockTimeSchema,bindings:z.array(z.object({slotId:id,memberId:id}).strict()).max(200),resourceBindings:z.array(z.object({slotId:id,resourceId:id}).strict()).max(100).optional()}).strict();
const resource=z.object({id,label:z.string().min(1).max(120),kind:z.string().min(1).max(40),quantity:z.number().int().min(0).max(10000),profile:blockResourceProfileSchema.optional(),memberId:id.nullable().optional()}).strict();
const reference=z.object({key:z.string().min(1).max(100),value:z.unknown(),unit:z.string().min(1).max(80),source:z.string().min(1).max(200),sourceVersion:z.string().min(1).max(191),observedAt:z.string().datetime({offset:true}).transform(value=>new Date(value).toISOString())}).strict();
const override=z.object({placementPath:z.array(id).min(1).max(32),startAt:z.string().datetime({offset:true}).transform(value=>new Date(value).toISOString()).nullable().optional(),memberIds:z.array(id).optional(),resourceIds:z.array(id).optional(),customerText:z.string().max(2000).nullable().optional()}).strict();
const values=z.object({baseVersionNumber:z.number().int().positive(),basisDate:date,timeZone:zone,mode:z.enum(['REVIEW','LIVE']),draftState:z.enum(['DRAFT','READY']),members:z.array(member).max(200),resources:z.array(resource).max(100),externalReferences:z.array(reference).max(100),overrides:z.array(override).max(1000),journeyDraft:z.unknown().optional(),usageFieldEdits:z.unknown().optional(),usageReferenceEdits:z.unknown().optional(),blockPlans:z.array(blockPlan).max(100).optional()}).strict();
export const catalogUseValuesSchema=values;
const create=values.extend({journeyId:id.optional(),blockId:id.optional(),reason:z.string().trim().min(1).max(500)}).strict().refine(v=>!!v.journeyId!==!!v.blockId,'블록 또는 여정 원본 하나를 선택해주세요.');
const save=values.extend({useId:id,expectedRevision:z.number().int().positive(),reason:z.string().trim().min(1).max(500)}).strict();
const clone=z.object({useId:id,expectedRevision:z.number().int().positive(),reason:z.string().trim().min(1).max(500)}).strict();
function parse<T>(schema:z.ZodType<T>,payload:unknown):T{const result=schema.safeParse(payload);if(!result.success)throw new DomainError('VALIDATION_FAILED','사용본의 날짜·시간대·멤버·자원·근거 입력을 확인해주세요.');return result.data;}
function unique(items:string[],label:string){if(new Set(items).size!==items.length)throw new DomainError('VALIDATION_FAILED',`${label} 식별자가 중복되었습니다.`);}
function fingerprint(value:string){return createHash('sha256').update(value).digest('hex');}
export class CatalogUseService {
 constructor(private readonly db:PrismaClient|Prisma.TransactionClient){}
 async get(useId:string,number:number|undefined,actor:CatalogResolvedActor){
  const root=await this.db.catalogRootUse.findUnique({where:{id:useId}});
  if(!root||(root.ownerEmployeeId!==actor.employeeId&&actor.role!=='ADMIN'))throw new DomainError('NOT_FOUND','접근 가능한 사용본을 찾을 수 없습니다.');
  const revision=await this.db.catalogUseRevision.findUnique({where:{useId_number:{useId,number:number??root.currentRevisionNumber??0}},include:{executions:true}});
  if(!revision)throw new DomainError('NOT_FOUND','사용본 개정이 없습니다.');
  if(hash(canonical(revision.snapshot))!==revision.contentHash)throw new DomainError('INTEGRITY_ERROR','사용본 스냅샷 해시가 일치하지 않습니다.');
  return {...root,revision};
 }
 private async build(journeyId:string,input:z.infer<typeof values>,useId:string,sourceKind:'JOURNEY'|'BLOCK'='JOURNEY',previousTree?:Awaited<ReturnType<CatalogPinnedService['resolve']>>){
  unique(input.members.map(row=>row.id),'멤버');unique(input.resources.map(row=>row.id),'자원');unique(input.externalReferences.map(row=>row.key),'외부 근거');unique(input.overrides.map(row=>JSON.stringify(row.placementPath)),'배치 경로');
  let tree=await new CatalogPinnedService(this.db).resolve(sourceKind,journeyId,input.baseVersionNumber);
  if(input.journeyDraft!==undefined){if(sourceKind!=='JOURNEY')throw new DomainError('VALIDATION_FAILED','여정 내부 편집은 여정 사용본에서만 적용합니다.');const {journeyDraftTree}=await import('./catalog-journey-edit.service');const applied=await journeyDraftTree(this.db as Prisma.TransactionClient,journeyId,input.baseVersionNumber,input.journeyDraft,previousTree);tree=applied.tree;input={...input,journeyDraft:applied.draft};}

  const referenceBase=tree;
  if(input.usageReferenceEdits!==undefined){const {applyAdoptionReferences}=await import('./catalog-adoption-branches');tree=await applyAdoptionReferences(this.db as Prisma.TransactionClient,tree,input.usageReferenceEdits);}
  if(input.usageFieldEdits!==undefined){const {applyUsageFieldEdits}=await import('./catalog-adoption-tree');tree=await applyUsageFieldEdits(this.db as Prisma.TransactionClient,tree,input.usageFieldEdits,input as unknown as Record<string,unknown>,[],referenceBase);}
  const members=new Set(input.members.map(row=>row.id)),resources=new Set(input.resources.map(row=>row.id));
  const paths=new Set(tree.nodes.filter(node=>node.placementId).map(node=>JSON.stringify(node.placementPath)));
  for(const row of input.overrides){if(!paths.has(JSON.stringify(row.placementPath)))throw new DomainError('VALIDATION_FAILED','사용본 개별값의 배치 경로가 기준 여정에 없습니다.');
   if(row.memberIds?.some(value=>!members.has(value))||row.resourceIds?.some(value=>!resources.has(value)))throw new DomainError('VALIDATION_FAILED','사용본에 없는 멤버·자원을 배정할 수 없습니다.');
   if(row.memberIds)unique(row.memberIds,'배정 멤버');if(row.resourceIds)unique(row.resourceIds,'배정 자원');
  }
  if(input.draftState==='READY'&&tree.nodes.some(n=>n.kind==='BLOCK'&&(blockTimeSchema.safeParse(n.content.blockTime).data?.groups?.members.length||blockTimeSchema.safeParse(n.content.blockTime).data?.resources?.assignments.length)&&!(input.blockPlans??[]).some(p=>JSON.stringify(p.placementPath)===JSON.stringify(n.placementPath))))throw new DomainError('REVIEW_REQUIRED','실제 멤버와 연결하지 않은 블록 참여 조건이 있습니다.');
  if(input.blockPlans?.length&&input.members.some(m=>!m.kind))throw new DomainError('VALIDATION_FAILED','블록 참여 연결에는 모든 멤버의 여행자·가이드·직원 역할이 필요합니다.');
  const resourceContexts:NonNullable<ReturnType<typeof buildBlockResourceContext>>[]=[],unboundResources:Array<{code:string;message:string;placementPath:string[];fieldPath:string}>=[];
  const blockContexts:Array<{placementPath:string[];slices:Array<ReturnType<typeof bindBlockMembers>[number]&{templateExecutionId:string}>;issues:ReturnType<typeof inspectBlockGroups>}>=[];unique((input.blockPlans??[]).map(p=>JSON.stringify(p.placementPath)),'블록 참여 경로');
  for(const plan of input.blockPlans??[]){const node=tree.nodes.find(n=>n.kind==='BLOCK'&&JSON.stringify(n.placementPath)===JSON.stringify(plan.placementPath));if(!node)throw new DomainError('VALIDATION_FAILED','사용본 기준 트리에 없는 블록 경로입니다.');const base=blockTimeSchema.safeParse(node.content.blockTime);if(!base.success)throw new DomainError('REVIEW_REQUIRED','기준 블록의 시간·참여 설정을 먼저 검토해주세요.');if(base.data.groups?.members.length&&!plan.definition.groups?.members.length)throw new DomainError('VALIDATION_FAILED','기준 참여 슬롯을 빈 구성으로 지울 수 없습니다.');const a=base.data.events.map(e=>[e.placementKey,e.executionId]),b=plan.definition.events.map(e=>[e.placementKey,e.executionId]);if(hash(canonical(a))!==hash(canonical(b)))throw new DomainError('VALIDATION_FAILED','사용본 참여 편집으로 고정 실행·배치 식별을 교체할 수 없습니다.');
   if(base.data.movement?.links.some(l=>!plan.definition.movement?.links.some(n=>n.executionId===l.executionId)))throw new DomainError('VALIDATION_FAILED','사용본 참여 편집으로 기존 연결 이동 근거를 제거할 수 없습니다.');await assertBlockMovements(this.db,plan.definition,base.data,undefined,tree.nodes.filter(n=>n.kind==='ELEMENT'&&n.placementPath.length===plan.placementPath.length+1&&plan.placementPath.every((id,i)=>n.placementPath[i]===id)).map(n=>({clientKey:n.placementId!,childEntityId:n.entityId,childVersionNumber:n.versionNumber})));
   await assertBlockGroupPlaces(this.db,plan.definition);await assertBlockResourceRoutes(this.db,plan.definition);
   const resourceDefinition=input.blockPlans?.some(p=>p.definition.resources)?{...plan.definition,resources:plan.definition.resources??newBlockResourcePlan()}:plan.definition;let resourceContext:ReturnType<typeof buildBlockResourceContext>=null;try{resourceContext=buildBlockResourceContext(resourceDefinition,plan.resourceBindings??[],input.resources,plan.bindings,tree.nodes,plan.placementPath,input.basisDate,node.absoluteDayOffset,input.draftState==='READY');}catch(e){if(input.draftState==='READY')throw e;unboundResources.push({code:'RESOURCE_BINDING',message:(e as Error).message,placementPath:plan.placementPath,fieldPath:'RESOURCES'});}if(resourceContext){const executionMap=new Map(plan.definition.events.map(e=>[e.executionId,fingerprint(catalogPlacementExecutionKey(useId,[...plan.placementPath,e.placementKey]))]));resourceContext.flows=resourceContext.flows.map(f=>({...f,executionId:executionMap.get(f.executionId)!}));resourceContext.checks=resourceContext.checks.map(c=>({...c,executionIds:c.executionIds.map(id=>executionMap.get(id)!)}));resourceContext.usages=resourceContext.usages.map(u=>({...u,executionId:u.executionId===null?null:executionMap.get(u.executionId)!}));resourceContext.commonCosts=resourceContext.commonCosts.map(c=>({...c,executionIds:c.executionIds.map(id=>executionMap.get(id)!)}));resourceContexts.push(resourceContext);}
   let slices;try{slices=bindBlockMembers(plan.definition,plan.bindings,input.members);}catch(error){throw new DomainError('VALIDATION_FAILED',(error as Error).message);}if(input.draftState==='READY'&&inspectStoredBlockMovements(plan.definition).length)throw new DomainError('REVIEW_REQUIRED','연결 이동의 선후 시각·위치를 검토해주세요.');const concurrency=plan.definition.analysis?.relations.links.length?(await blockAnalysis(this.db,{entityId:node.entityId,expectedVersionNumber:node.versionNumber,definition:plan.definition,placements:tree.nodes.filter(n=>n.kind==='ELEMENT'&&n.placementPath.length===plan.placementPath.length+1&&plan.placementPath.every((id,i)=>n.placementPath[i]===id)).map(n=>({clientKey:n.placementId!,placementId:n.placementId,role:'BLOCK_ELEMENT',childKind:'ELEMENT',childEntityId:n.entityId,childVersionNumber:n.versionNumber,dayOffset:n.dayOffset,fromKey:null,toKey:null,fields:[]}))},{pinned:true})).permittedOverlaps:[];const issues=inspectBlockGroups(plan.definition,concurrency);if(input.draftState==='READY'&&issues.length)throw new DomainError('REVIEW_REQUIRED','블록 참여·위치 충돌을 검토한 뒤 사용본을 완료해주세요.');blockContexts.push({placementPath:plan.placementPath,slices:slices.map(s=>({...s,templateExecutionId:s.executionId,executionId:fingerprint(catalogPlacementExecutionKey(useId,[...plan.placementPath,s.placementKey]))})),issues:issues.map(issue=>({...issue,memberIds:issue.memberIds.map(id=>plan.bindings.find(b=>b.slotId===id)!.memberId),executionIds:issue.executionIds.map(id=>fingerprint(catalogPlacementExecutionKey(useId,[...plan.placementPath,plan.definition.events.find(e=>e.executionId===id)!.placementKey])))}))});
  }
  const crossResourceChecks=crossBlockResourceChecks(resourceContexts);if(input.draftState==='READY'&&crossResourceChecks.some(c=>c.status!=='PASS'))throw new DomainError('REVIEW_REQUIRED','블록 사이 자원·이동 충돌을 검토해주세요.');
  const normalized={...input,...(input.blockPlans?{blockPlans:input.blockPlans.map(p=>({...p,bindings:[...p.bindings].sort((a,b)=>a.slotId.localeCompare(b.slotId)),...(p.resourceBindings?{resourceBindings:[...p.resourceBindings].sort((a,b)=>a.slotId.localeCompare(b.slotId))}:{})})).sort((a,b)=>JSON.stringify(a.placementPath).localeCompare(JSON.stringify(b.placementPath)))}:{}),members:[...input.members].sort((a,b)=>a.id.localeCompare(b.id)),resources:[...input.resources].sort((a,b)=>a.id.localeCompare(b.id)),externalReferences:[...input.externalReferences].sort((a,b)=>a.key.localeCompare(b.key)),overrides:[...input.overrides].map(row=>({...row,...(row.memberIds?{memberIds:[...row.memberIds].sort()}:{}),...(row.resourceIds?{resourceIds:[...row.resourceIds].sort()}:{} )})).sort((a,b)=>JSON.stringify(a.placementPath).localeCompare(JSON.stringify(b.placementPath)))};
  // Freeze the resolved definition and external facts together. Reads never consult latest data.
  const executions=tree.nodes.filter(node=>node.placementId).map(node=>({pathHash:fingerprint(JSON.stringify(node.placementPath)),placementPath:node.placementPath,executionId:fingerprint(catalogPlacementExecutionKey(useId,node.placementPath))}));
  const contexts=new Map(normalized.overrides.map(row=>[JSON.stringify(row.placementPath),row]));
  const mapping:Record<string,string>={START_TIME:'startAt',PARTICIPANTS:'memberIds',RESOURCES:'resourceIds',CUSTOMER_TEXT:'customerText'};
  const remaining=tree.issues.filter(issue=>issue.code!=='UNRESOLVED_FIELD'||!issue.fieldPath||!mapping[issue.fieldPath]
    ||!Object.prototype.hasOwnProperty.call(contexts.get(JSON.stringify(issue.placementPath))??{},mapping[issue.fieldPath]!));
  if(input.draftState==='READY'&&remaining.length)throw new DomainError('REVIEW_REQUIRED','미고정 참조·미정 적용값을 보완한 뒤 사용본을 완료해주세요.');
  const participationIssues=[...(input.blockPlans??[]).flatMap(p=>inspectStoredBlockMovements(p.definition).map(i=>({code:'BLOCK_MOVEMENT_REVIEW',message:i.message,placementPath:p.placementPath,fieldPath:'START_TIME'}))),...blockContexts.flatMap(c=>c.issues.map(issue=>({code:'BLOCK_PARTICIPATION_REVIEW',message:issue.message,placementPath:c.placementPath,fieldPath:'PARTICIPANTS'}))),...tree.nodes.filter(n=>n.kind==='BLOCK'&&(blockTimeSchema.safeParse(n.content.blockTime).data?.groups?.members.length||blockTimeSchema.safeParse(n.content.blockTime).data?.resources?.assignments.length)&&!blockContexts.some(c=>JSON.stringify(c.placementPath)===JSON.stringify(n.placementPath))).map(n=>({code:'BLOCK_MEMBERS_UNBOUND',message:'시험 슬롯을 실제 멤버 ID와 연결해주세요.',placementPath:n.placementPath,fieldPath:'PARTICIPANTS'}))];
  const appliedTree={...tree,issues:[...remaining,...participationIssues,...unboundResources,...[...resourceContexts.flatMap(c=>c.checks.filter(c=>c.status!=='PASS')),...crossResourceChecks].map(c=>({code:'BLOCK_RESOURCE_REVIEW',message:c.message,placementPath:[],fieldPath:'RESOURCES'}))],complete:remaining.length===0&&participationIssues.length===0&&unboundResources.length===0&&resourceContexts.every(c=>c.checks.every(check=>check.status==='PASS'))&&!crossResourceChecks.length,nodes:tree.nodes.map(node=>({...node,useContext:contexts.get(JSON.stringify(node.placementPath))??null}))};
  let journeyReport:unknown; if(sourceKind==='JOURNEY'&&tree.nodes[0]?.content.journeyAnalysis){const {journeyAnalysisFromTree}=await import('./catalog-journey-analysis.service');const report=await journeyAnalysisFromTree(this.db as Prisma.TransactionClient,tree,input);if(input.draftState==='READY'&&report.state!=='READY')throw new DomainError('REVIEW_REQUIRED','여정 통합 계산의 오류·미정·문구 검토를 완료한 뒤 사용 준비로 저장해주세요.');journeyReport=report;}
  const snapshot=canonical({...(journeyReport?{journeyAnalysis:journeyReport}:{}),schemaVersion:1,...(sourceKind==='JOURNEY'?{journeyId}:{blockId:journeyId}),input:normalized,definitionTree:tree,tree:appliedTree,executions,...(input.blockPlans?{blockContexts,...(resourceContexts.length?{resourceContexts,crossResourceChecks}: {})}: {})});
  return {snapshot,contentHash:hash(snapshot),executions};
 }
 async command(operation:'ROOT_CREATE'|'ROOT_SAVE'|'ROOT_CLONE',payload:Record<string,unknown>,actor:CatalogResolvedActor){
  if(!actor.employeeId)throw new DomainError('FORBIDDEN','실제 직원 소유자 없이 사용본을 생성할 수 없습니다.');
  if(operation==='ROOT_CREATE'){
   const data=parse(create,payload);const {journeyId,blockId,reason,...input}=data,sourceKind=blockId?'BLOCK' as const:'JOURNEY' as const,sourceId=(blockId??journeyId)!;const useId=randomUUID();
   const built=await this.build(sourceId,input,useId,sourceKind);
   await this.db.catalogRootUse.create({data:{id:useId,ownerEmployeeId:actor.employeeId,sourceKind,sourceEntityId:sourceId}});
   await this.persist(useId,sourceId,1,input.baseVersionNumber,built,sourceKind);
   return this.get(useId,1,actor);
  }
  if(operation==='ROOT_CLONE'){
   const data=parse(clone,payload);const old=await this.get(data.useId,undefined,actor);
   if(old.currentRevisionNumber!==data.expectedRevision)throw new DomainError('CONFLICT','사용본이 변경되었습니다.');
   const input=(old.revision.snapshot as {input:unknown}).input;const useId=randomUUID();
   const checked=parse(values,input);const built=await this.build(old.sourceEntityId,checked,useId,old.sourceKind==='BLOCK'?'BLOCK':'JOURNEY',(old.revision.snapshot as unknown as {tree:Awaited<ReturnType<CatalogPinnedService['resolve']>>}).tree);
   await this.db.catalogRootUse.create({data:{id:useId,ownerEmployeeId:actor.employeeId,sourceKind:old.sourceKind,sourceEntityId:old.sourceEntityId}});
   await this.persist(useId,old.sourceEntityId,1,checked.baseVersionNumber,built,old.sourceKind==='BLOCK'?'BLOCK':'JOURNEY');return this.get(useId,1,actor);
  }
  const data=parse(save,payload);const old=await this.get(data.useId,undefined,actor);
  if(old.currentRevisionNumber!==data.expectedRevision)throw new DomainError('CONFLICT','사용본 기준 개정이 바뀌었습니다.');
  const {useId,expectedRevision,reason,...input}=data;if(input.usageReferenceEdits===undefined)input.usageReferenceEdits=(old.revision.snapshot as unknown as {input:{usageReferenceEdits?:unknown}}).input.usageReferenceEdits;if(input.usageFieldEdits===undefined)input.usageFieldEdits=(old.revision.snapshot as unknown as {input:{usageFieldEdits?:unknown}}).input.usageFieldEdits;if(input.usageFieldEdits){const {reconcileUsageEdits}=await import('./catalog-adoption-tree');input.usageFieldEdits=reconcileUsageEdits((old.revision.snapshot as unknown as {tree:Awaited<ReturnType<CatalogPinnedService['resolve']>>}).tree,input.usageFieldEdits,input as unknown as Record<string,unknown>);}const built=await this.build(old.sourceEntityId,input,useId,old.sourceKind==='BLOCK'?'BLOCK':'JOURNEY',(old.revision.snapshot as unknown as {tree:Awaited<ReturnType<CatalogPinnedService['resolve']>>}).tree);
  if(built.contentHash===old.revision.contentHash)return old;
  const number=expectedRevision+1;await this.persist(useId,old.sourceEntityId,number,input.baseVersionNumber,built,old.sourceKind==='BLOCK'?'BLOCK':'JOURNEY');return this.get(useId,number,actor);
 }
 private async persist(useId:string,journeyId:string,number:number,baseVersionNumber:number,built:Awaited<ReturnType<CatalogUseService['build']>>,sourceKind:'JOURNEY'|'BLOCK'='JOURNEY'){
  await this.db.catalogUseRevision.create({data:{useId,number,sourceKind,sourceEntityId:journeyId,baseVersionNumber,contentHash:built.contentHash,snapshot:built.snapshot}});
  for(const row of built.executions)await this.db.catalogUseExecution.create({data:{useId,revisionNumber:number,...row}});
  await this.db.catalogRootUse.update({where:{id:useId},data:{currentRevisionNumber:number}});
 }
}
