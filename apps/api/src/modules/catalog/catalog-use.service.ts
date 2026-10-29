import { createHash, randomUUID } from 'node:crypto';
import type { Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { catalogPlacementExecutionKey } from '@tour/domain';
import { DomainError } from '../../lib/errors';
import { canonical, hash } from './catalog-version.service';
import { CatalogPinnedService } from './catalog-pinned.service';
import type { CatalogResolvedActor } from './catalog-command.types';
const id=z.string().min(1).max(191);
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value=>{const d=new Date(value+'T00:00:00.000Z');return !Number.isNaN(+d)&&d.toISOString().slice(0,10)===value;},'실제 달력 날짜가 필요합니다.');
const zone=z.string().min(1).max(80).refine(value=>{try{new Intl.DateTimeFormat('en',{timeZone:value});return true;}catch{return false;}},'올바른 IANA 시간대가 필요합니다.');
const member=z.object({id,name:z.string().min(1).max(120)}).strict();
const resource=z.object({id,label:z.string().min(1).max(120),kind:z.string().min(1).max(40),quantity:z.number().int().min(0).max(10000)}).strict();
const reference=z.object({key:z.string().min(1).max(100),value:z.unknown(),unit:z.string().min(1).max(80),source:z.string().min(1).max(200),sourceVersion:z.string().min(1).max(191),observedAt:z.string().datetime({offset:true}).transform(value=>new Date(value).toISOString())}).strict();
const override=z.object({placementPath:z.array(id).min(1).max(32),startAt:z.string().datetime({offset:true}).transform(value=>new Date(value).toISOString()).nullable().optional(),memberIds:z.array(id).optional(),resourceIds:z.array(id).optional(),customerText:z.string().max(2000).nullable().optional()}).strict();
const values=z.object({baseVersionNumber:z.number().int().positive(),basisDate:date,timeZone:zone,mode:z.enum(['REVIEW','LIVE']),draftState:z.enum(['DRAFT','READY']),members:z.array(member).max(200),resources:z.array(resource).max(100),externalReferences:z.array(reference).max(100),overrides:z.array(override).max(1000)}).strict();
const create=values.extend({journeyId:id,reason:z.string().trim().min(1).max(500)}).strict();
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
 private async build(journeyId:string,input:z.infer<typeof values>,useId:string){
  unique(input.members.map(row=>row.id),'멤버');unique(input.resources.map(row=>row.id),'자원');unique(input.externalReferences.map(row=>row.key),'외부 근거');unique(input.overrides.map(row=>JSON.stringify(row.placementPath)),'배치 경로');
  const tree=await new CatalogPinnedService(this.db).resolve('JOURNEY',journeyId,input.baseVersionNumber);
  const members=new Set(input.members.map(row=>row.id)),resources=new Set(input.resources.map(row=>row.id));
  const paths=new Set(tree.nodes.filter(node=>node.placementId).map(node=>JSON.stringify(node.placementPath)));
  for(const row of input.overrides){if(!paths.has(JSON.stringify(row.placementPath)))throw new DomainError('VALIDATION_FAILED','사용본 개별값의 배치 경로가 기준 여정에 없습니다.');
   if(row.memberIds?.some(value=>!members.has(value))||row.resourceIds?.some(value=>!resources.has(value)))throw new DomainError('VALIDATION_FAILED','사용본에 없는 멤버·자원을 배정할 수 없습니다.');
   if(row.memberIds)unique(row.memberIds,'배정 멤버');if(row.resourceIds)unique(row.resourceIds,'배정 자원');
  }
  const normalized={...input,members:[...input.members].sort((a,b)=>a.id.localeCompare(b.id)),resources:[...input.resources].sort((a,b)=>a.id.localeCompare(b.id)),externalReferences:[...input.externalReferences].sort((a,b)=>a.key.localeCompare(b.key)),overrides:[...input.overrides].map(row=>({...row,...(row.memberIds?{memberIds:[...row.memberIds].sort()}:{}),...(row.resourceIds?{resourceIds:[...row.resourceIds].sort()}:{} )})).sort((a,b)=>JSON.stringify(a.placementPath).localeCompare(JSON.stringify(b.placementPath)))};
  // Freeze the resolved definition and external facts together. Reads never consult latest data.
  const executions=tree.nodes.filter(node=>node.placementId).map(node=>({pathHash:fingerprint(JSON.stringify(node.placementPath)),placementPath:node.placementPath,executionId:fingerprint(catalogPlacementExecutionKey(useId,node.placementPath))}));
  const contexts=new Map(normalized.overrides.map(row=>[JSON.stringify(row.placementPath),row]));
  const mapping:Record<string,string>={START_TIME:'startAt',PARTICIPANTS:'memberIds',RESOURCES:'resourceIds',CUSTOMER_TEXT:'customerText'};
  const remaining=tree.issues.filter(issue=>issue.code!=='UNRESOLVED_FIELD'||!issue.fieldPath||!mapping[issue.fieldPath]
    ||!Object.prototype.hasOwnProperty.call(contexts.get(JSON.stringify(issue.placementPath))??{},mapping[issue.fieldPath]!));
  if(input.draftState==='READY'&&remaining.length)throw new DomainError('REVIEW_REQUIRED','미고정 참조·미정 적용값을 보완한 뒤 사용본을 완료해주세요.');
  const appliedTree={...tree,issues:remaining,complete:remaining.length===0,nodes:tree.nodes.map(node=>({...node,useContext:contexts.get(JSON.stringify(node.placementPath))??null}))};
  const snapshot=canonical({schemaVersion:1,journeyId,input:normalized,definitionTree:tree,tree:appliedTree,executions});
  return {snapshot,contentHash:hash(snapshot),executions};
 }
 async command(operation:'ROOT_CREATE'|'ROOT_SAVE'|'ROOT_CLONE',payload:Record<string,unknown>,actor:CatalogResolvedActor){
  if(!actor.employeeId)throw new DomainError('FORBIDDEN','실제 직원 소유자 없이 사용본을 생성할 수 없습니다.');
  if(operation==='ROOT_CREATE'){
   const data=parse(create,payload);const {journeyId,reason,...input}=data;const useId=randomUUID();
   const built=await this.build(journeyId,input,useId);
   await this.db.catalogRootUse.create({data:{id:useId,ownerEmployeeId:actor.employeeId,sourceKind:'JOURNEY',sourceEntityId:journeyId}});
   await this.persist(useId,journeyId,1,input.baseVersionNumber,built);
   return this.get(useId,1,actor);
  }
  if(operation==='ROOT_CLONE'){
   const data=parse(clone,payload);const old=await this.get(data.useId,undefined,actor);
   if(old.currentRevisionNumber!==data.expectedRevision)throw new DomainError('CONFLICT','사용본이 변경되었습니다.');
   const input=(old.revision.snapshot as {input:unknown}).input;const useId=randomUUID();
   const checked=parse(values,input);const built=await this.build(old.sourceEntityId,checked,useId);
   await this.db.catalogRootUse.create({data:{id:useId,ownerEmployeeId:actor.employeeId,sourceKind:'JOURNEY',sourceEntityId:old.sourceEntityId}});
   await this.persist(useId,old.sourceEntityId,1,checked.baseVersionNumber,built);return this.get(useId,1,actor);
  }
  const data=parse(save,payload);const old=await this.get(data.useId,undefined,actor);
  if(old.currentRevisionNumber!==data.expectedRevision)throw new DomainError('CONFLICT','사용본 기준 개정이 바뀌었습니다.');
  const {useId,expectedRevision,reason,...input}=data;const built=await this.build(old.sourceEntityId,input,useId);
  if(built.contentHash===old.revision.contentHash)return old;
  const number=expectedRevision+1;await this.persist(useId,old.sourceEntityId,number,input.baseVersionNumber,built);return this.get(useId,number,actor);
 }
 private async persist(useId:string,journeyId:string,number:number,baseVersionNumber:number,built:Awaited<ReturnType<CatalogUseService['build']>>){
  await this.db.catalogUseRevision.create({data:{useId,number,sourceKind:'JOURNEY',sourceEntityId:journeyId,baseVersionNumber,contentHash:built.contentHash,snapshot:built.snapshot}});
  for(const row of built.executions)await this.db.catalogUseExecution.create({data:{useId,revisionNumber:number,...row}});
  await this.db.catalogRootUse.update({where:{id:useId},data:{currentRevisionNumber:number}});
 }
}
