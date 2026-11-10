import {elementReferenceBasis} from './catalog-element-references';
import {CatalogTelemetryService} from './catalog-telemetry.service';
import { Prisma, type PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { DomainError } from '../../lib/errors';
import { canonical, hash } from './catalog-version.service';
import { catalogOperation, catalogOperations } from './catalog-operations';
import { catalogPolicy } from './catalog-policy';
import type { CatalogActor, CatalogExecuteInput, CatalogResolvedActor } from './catalog-command.types';

const inputSchema=z.object({requestId:z.string().min(1).max(191),operation:z.string().min(1).max(40),payload:z.record(z.unknown()),
  previewId:z.string().nullable().optional(),retryOfId:z.string().nullable().optional(),condition:z.object({usageStatus:z.enum(['ACTIVE','INACTIVE'])}).strict().nullable().optional()}).strict();
function json(value:unknown):Prisma.InputJsonValue {
  const text=JSON.stringify(value);if(!text||text.length>1000000)throw new DomainError('VALIDATION_FAILED','요청 크기를 초과했습니다.');
  return canonical(JSON.parse(text));
}
const jsonNull=(value:unknown)=>value===null?Prisma.JsonNull:json(value);
export class CatalogCommandService {
  constructor(private readonly db:PrismaClient,private readonly actor:CatalogActor){}
  async resolvedActor(tx:Prisma.TransactionClient|PrismaClient=this.db):Promise<CatalogResolvedActor>{
    if('system'in this.actor)return {label:this.actor.system,key:`system:${this.actor.system}`,employeeId:null,systemActor:this.actor.system,role:'SYSTEM'};
    // Hold the employee row while a command commits, so role revocation cannot race authorization.
    if (!('$transaction' in tx)) await tx.$queryRaw`SELECT id FROM Employee WHERE id=${this.actor.employeeId} FOR UPDATE`;
    const employee=await tx.employee.findUnique({where:{id:this.actor.employeeId}});
    if(!employee?.isActive)throw new DomainError('UNAUTHENTICATED','활성 직원 인증이 필요합니다.');
    return {label:employee.name,key:`employee:${employee.id}`,employeeId:employee.id,systemActor:null,role:employee.role};
  }
  authorize(actor:CatalogResolvedActor,operation:string){
    if(actor.role==='OPS_STAFF')throw new DomainError('FORBIDDEN','카탈로그 변경 권한이 없습니다.');
    if(['FIELD_JOB_CREATE','FIELD_PLACE_ROW','FIELD_ROUTE_ROW','COMPOSITION_CREATE_JOB','COMPOSITION_APPLY','CSV_CREATE_JOB','CSV_SOURCE_ROW','BULK_CREATE_JOB','BULK_SOURCE_ROW','TEMP_REVIEW','GPS_PRIMARY','GPS_ROUTE_REPRESENTATIVE','GPS_POLICY_APPLY','GPS_IMPORT','GPS_POLICY_SAVE','GPS_POLICY_APPROVE','GPS_MERGE','GPS_FOLLOWUP','LIFECYCLE','POLICY','MIGRATE_SOURCE','MIGRATION_JOB','JOB_CREATE','JOB_RETRY'].includes(operation)&&!['ADMIN','SYSTEM'].includes(actor.role))throw new DomainError('FORBIDDEN','승인·상태·대량 관리에는 관리자 권한이 필요합니다.');
    if(!(catalogOperations as readonly string[]).includes(operation))throw new DomainError('VALIDATION_FAILED','지원하지 않는 카탈로그 명령입니다.');
  }
  async locked<T>(work:(tx:Prisma.TransactionClient)=>Promise<T>):Promise<T>{
    for(let attempt=0;;attempt++)try{return await this.db.$transaction(async tx=>{
      await tx.catalogWriteState.update({where:{key:'catalog'},data:{value:{increment:0}}});return work(tx);
    },{isolationLevel:'ReadCommitted',maxWait:10000,timeout:15000});}catch(error){if((error as {code?:string}).code!=='P2034'||attempt>=2)throw error;}
  }
  private async state(tx:Prisma.TransactionClient,payload:Record<string,unknown>){
    if(typeof payload.kind==='string'&&typeof payload.entityId==='string'){
      const source=await tx.catalogContentSource.findUnique({where:{kind_entityId:{kind:payload.kind as never,entityId:payload.entityId}},include:{currentVersion:true}});
      return source??null;
    }
    if(typeof payload.useId==='string')return tx.catalogRootUse.findUnique({where:{id:payload.useId},include:{currentRevision:true}});
    if(typeof payload.jobId==='string')return tx.catalogJob.findUnique({where:{id:payload.jobId}});
    if(payload.value&&payload.expectedRevision!==undefined)return tx.catalogPolicy.findUnique({where:{key:'runtime'}});
    return null;
  }
  private async basis(tx:Prisma.TransactionClient,payload:Record<string,unknown>,actor?:CatalogResolvedActor){
    const gpsTargets=Array.isArray(payload.targets)?payload.targets:typeof payload.id==='string'?[{id:payload.id}]:[];
    const telemetryBasis=typeof payload.policyVersion==='number'||payload.segmentId||Array.isArray(payload.rows)&&payload.rows.some(r=>!!r&&typeof r==='object'&&'event' in r&&r.event)?await new CatalogTelemetryService(tx).basis(gpsTargets as Array<{id:string}>,actor):null;
    const identities=new Map<string,{kind:string;entityId:string}>();
    const collect=(value:unknown,depth=0)=>{
      if(depth>12)return;if(Array.isArray(value)){for(const row of value)collect(row,depth+1);return;}
      if(!value||typeof value!=='object')return;
      const row=value as Record<string,unknown>;
      for(const [k,i] of [['kind','entityId'],['childKind','childEntityId']] as const)if(typeof row[k]==='string'&&typeof row[i]==='string')identities.set(JSON.stringify([row[k],row[i]]),{kind:row[k] as string,entityId:row[i] as string});
      for(const item of Object.values(row))collect(item,depth+1);
    };collect(payload);
    for(const [field,kind]of [['journeyId','JOURNEY'],['blockId','BLOCK']]as const)if(typeof payload[field]==='string')identities.set(field,{kind,entityId:payload[field] as string});
    const values=payload.values as Record<string,unknown>|undefined;
    if(values){for(const [field,kind]of [['defaultPlaceId','PLACE'],['parentPlaceId','PLACE'],['parentRegionId','REGION']]as const)if(typeof values[field]==='string')identities.set(field,{kind,entityId:values[field] as string});if(Array.isArray(values.regionIds))for(const id of values.regionIds)identities.set('REGION:'+id,{kind:'REGION',entityId:String(id)});}
    const accommodation=values&&typeof values.accommodationId==='string'?await tx.accommodation.findUnique({where:{id:values.accommodationId},select:{id:true,name:true,updatedAt:true,options:{select:{id:true,roomType:true,level:true,priceOffSeason:true,pricePeakSeason:true,priceCurrencyCode:true,paymentMethod:true,capacity:true,updatedAt:true},orderBy:{id:'asc'}}}}):null;
    if(typeof payload.kind==='string'&&typeof payload.entityId==='string'){
      const rows=await tx.catalogVersionPlacement.findMany({where:{ownerKind:payload.kind as never,ownerEntityId:payload.entityId,parentVersionNumber:typeof payload.expectedVersionNumber==='number'?payload.expectedVersionNumber:undefined}});
      for(const row of rows)identities.set(JSON.stringify([row.childKind,row.childEntityId]),{kind:row.childKind,entityId:row.childEntityId});
    }
    const heads=[];
    for(const value of [...identities.values()].sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))){
      if(!['REGION','PLACE','ROUTE','ELEMENT','BLOCK','JOURNEY'].includes(value.kind))throw new DomainError('VALIDATION_FAILED','원본 종류가 올바르지 않습니다.');
      const source=await tx.catalogContentSource.findUnique({where:{kind_entityId:{kind:value.kind as never,entityId:value.entityId}}});
      heads.push({...value,version:source?.currentVersionNumber??null,revision:source?.revision??null});
    }
    const use=typeof payload.useId==='string'?await tx.catalogRootUse.findUnique({where:{id:payload.useId}}):null;
    if(use&&actor&&use.ownerEmployeeId!==actor.employeeId&&actor.role!=='ADMIN')throw new DomainError('NOT_FOUND','접근 가능한 사용본이 없습니다.');
    const policy=await catalogPolicy(tx);
    let migrationBasis:unknown=null;
    if(payload.scope==='ALL_LEGACY'){
      const select={id:true,updatedAt:true};
      migrationBasis={region:await tx.catalogRegion.findMany({select,orderBy:{id:'asc'}}),place:await tx.catalogPlace.findMany({select,orderBy:{id:'asc'}}),route:await tx.catalogRoute.findMany({select,orderBy:{id:'asc'}}),element:await tx.catalogElement.findMany({select,orderBy:{id:'asc'}}),block:await tx.catalogBlock.findMany({select,orderBy:{id:'asc'}}),journey:await tx.catalogJourney.findMany({select,orderBy:{id:'asc'}}),heads:await tx.catalogContentSource.findMany({select:{kind:true,entityId:true,currentVersionNumber:true,revision:true},orderBy:[{kind:'asc'},{entityId:'asc'}]})};
    }
    const elementFields=(values?.definition as {fields?:Record<string,unknown>}|undefined)?.fields;
    const elementBasis=elementFields?await elementReferenceBasis(tx,elementFields):null;
    return {heads,elementBasis,accommodation,telemetryBasis,useRevision:use?.currentRevisionNumber??null,policyRevision:policy.revision,migrationBasis};
  }
  async preview(operation:string,payload:Record<string,unknown>){
    return this.locked(async tx=>{
      const actor=await this.resolvedActor(tx);this.authorize(actor,operation);
      const normalized=json(payload);const policy=await catalogPolicy(tx);
      return tx.catalogCommandPreview.create({data:{actorKey:actor.key,operation,payload:normalized,payloadHash:hash(normalized),basis:json(await this.basis(tx,payload,actor)),expiresAt:new Date(Date.now()+policy.previewTtlSeconds*1000)}});
    });
  }
  async execute(raw:CatalogExecuteInput){
    const parsed=inputSchema.safeParse(raw);if(!parsed.success)throw new DomainError('VALIDATION_FAILED','명령 요청ID와 입력을 확인해주세요.');
    const input=parsed.data;if(typeof input.payload.reason!=='string'||!input.payload.reason.trim()||input.payload.reason.length>500)throw new DomainError('VALIDATION_FAILED','변경 사유가 필요합니다.');const actor=await this.resolvedActor();this.authorize(actor,input.operation);
    const payload=json(input.payload);const payloadHash=hash(json({operation:input.operation,payload,condition:input.condition??null,previewId:input.previewId??null,retryOfId:input.retryOfId??null}));
    const unique={actorKey_requestId:{actorKey:actor.key,requestId:input.requestId}};
    const existing=async(tx:Prisma.TransactionClient)=>{
      const row=await tx.catalogCommandRequest.findUnique({where:unique});
      if(row&&row.payloadHash!==payloadHash)throw new DomainError('REQUEST_ID_REUSED','같은 요청ID를 다른 내용에 사용할 수 없습니다.');return row;
    };
    let attemptBasis:Prisma.InputJsonValue|null=null;let attemptActorLabel=actor.label?.slice(0,120);
    const receipt={actorLabel:actor.label?.slice(0,120)??null,actorKey:actor.key,employeeId:actor.employeeId,systemActor:actor.systemActor,requestId:input.requestId,operation:input.operation,payloadHash,payload,
      retryOfId:input.retryOfId??null,previewId:input.previewId??null};
    try{return await this.locked(async tx=>{
      const currentActor=await this.resolvedActor(tx);attemptActorLabel=currentActor.label?.slice(0,120);this.authorize(currentActor,input.operation);
      const prior=await existing(tx);if(prior)return prior;
      if(['FIELD_PLACE_ROW','FIELD_ROUTE_ROW'].includes(input.operation)){
        const registered=await tx.catalogJobRow.findUnique({where:{jobId_rowKey:{jobId:String(input.payload.jobId),rowKey:String(input.payload.rowKey)}},include:{job:{select:{actorKey:true}}}});
        if(!registered||registered.job.actorKey!==currentActor.key||registered.requestId!==input.requestId||registered.operation!==input.operation||hash(json(registered.payload))!==hash(payload))throw new DomainError('FORBIDDEN','등록된 현장 작업의 동일 요청만 실행할 수 있습니다.');
      }

      if(input.retryOfId){const retry=await tx.catalogCommandRequest.findUnique({where:{id:input.retryOfId}});if(!retry||retry.actorKey!==actor.key||retry.operation!==input.operation||!['FAILED','DEPENDENCY_BLOCKED','RESULT_UNKNOWN'].includes(retry.status))throw new DomainError('VALIDATION_FAILED','재시도할 실패 요청이 올바르지 않습니다.');}
      if(input.previewId){const preview=await tx.catalogCommandPreview.findUnique({where:{id:input.previewId}});
        if(!preview||preview.actorKey!==actor.key||preview.operation!==input.operation||preview.payloadHash!==hash(payload)||preview.expiresAt<new Date()
          ||hash(json(preview.basis))!==hash(json(await this.basis(tx,input.payload,currentActor))))throw new DomainError('STALE_PREVIEW','미리보기 기준이 바뀌었습니다. 다시 비교해주세요.');}
      const before=await this.state(tx,input.payload);attemptBasis=before?json(before):null;
      if(input.condition&&(before as {usageStatus?:string}|null)?.usageStatus!==input.condition.usageStatus)return tx.catalogCommandRequest.create({data:{...receipt,status:'CONDITION_SKIPPED',result:{reason:'사용상태 조건 제외'}}});
      const result=await catalogOperation(tx,input.operation,input.payload,currentActor);
      const metadata=result as {id?:string;_auditBefore?:unknown;_auditAfter?:unknown;_followup?:{kind:string;payload:unknown};_followups?:Array<{kind:string;payload:unknown}>}|null;
      const creates=(['JOURNEY_DEFAULTS_SAVE','BLOCK_TIME_SAVE','ELEMENT_SET_APPLY','ELEMENT_SET_SAVE','ELEMENT_SAVE','PLACE_SAVE','REGION_SAVE'].includes(input.operation)&&(!input.payload.entityId||input.operation==='JOURNEY_DEFAULTS_SAVE'&&input.payload.duplicate===true))||['TEMP_CREATE','BLOCK_LEGACY_CONVERT','ELEMENT_DUPLICATE','USAGE_JOB_CREATE','USAGE_JOB_RETRY','JOB_CREATE','JOB_RETRY','JOB_RESULT_RETRY','TELEMETRY_JOB_CREATE','FIELD_JOB_CREATE','ROOT_CREATE','ROOT_CLONE','CREATE_SOURCE'].includes(input.operation);
      const after=creates?result:await this.state(tx,input.payload);
      const marker=(result as {_command?:{status?:'SUCCEEDED'|'UNCHANGED'|'CONDITION_SKIPPED'|'DEPENDENCY_BLOCKED';changed?:boolean}})?._command;
      const changed=marker?.changed??(hash(json(before))!==hash(json(after))||before===null&&result!==null||['TEMP_CREATE','BLOCK_LEGACY_CONVERT','ELEMENT_DUPLICATE','USAGE_JOB_CREATE','USAGE_JOB_RETRY','JOB_CREATE','JOB_RETRY','JOB_RESULT_RETRY','TELEMETRY_JOB_CREATE','FIELD_JOB_CREATE','ROOT_CREATE','ROOT_CLONE','CREATE_SOURCE'].includes(input.operation));
      const row=await tx.catalogCommandRequest.create({data:{...receipt,actorLabel:attemptActorLabel??null,attemptBasis:jsonNull(attemptBasis),status:marker?.status??(changed?'SUCCEEDED':'UNCHANGED'),result:result===null?Prisma.JsonNull:json(result)}});
      if(changed){
        await tx.catalogCommandAudit.create({data:{commandId:row.id,employeeId:actor.employeeId,systemActor:actor.systemActor,targetKind:String(input.operation.startsWith('ROOT_')?'ROOT_USE':input.payload.kind??input.operation),targetId:String(creates?((result as {entityId?:string;id?:string})?.entityId??(result as {id?:string})?.id??'runtime'):input.payload.entityId??input.payload.useId??input.payload.jobId??input.payload.id??input.payload.segmentId??input.payload.routeId??input.payload.placeId??metadata?.id??'runtime'),reason:String(input.payload.reason??input.operation).slice(0,500),beforeState:jsonNull(metadata?._auditBefore??before),afterState:jsonNull(metadata?._auditAfter??after??result)}});
        const followups = metadata?._followups ?? (metadata?._followup ? [metadata._followup] : []);
        for (const task of followups) await tx.catalogFollowup.create({data:{commandId:row.id,kind:task.kind,payload:json(task.payload),status:'PENDING'}});
        if(!followups.length&&['CONTENT','CREATE_SOURCE','PLACE_SAVE'].includes(input.operation)&&['PLACE','ROUTE'].includes(String(input.payload.kind)))await tx.catalogFollowup.create({data:{commandId:row.id,kind:'REBUILD_DERIVATIONS',payload,status:'PENDING'}});
      }
      return row;
    });}catch(error){
      if(error instanceof DomainError&&error.code==='REQUEST_ID_REUSED')throw error;
      const code=error instanceof DomainError?error.code:'INTERNAL_ERROR';const message=error instanceof DomainError?error.message.slice(0,500):'요청을 완료하지 못했습니다. 같은 요청ID로 결과를 확인해주세요.';
      try{return await this.locked(async tx=>{const prior=await existing(tx);if(prior)return prior;
        // Invalid foreign retry/preview identities are not copied into a failed receipt.
        return tx.catalogCommandRequest.create({data:{...receipt,actorLabel:attemptActorLabel??null,attemptBasis:jsonNull(attemptBasis),retryOfId:null,previewId:null,status:'FAILED',errorCode:code,errorMessage:message}});
      });}catch(recordError){if(recordError instanceof DomainError&&recordError.code==='REQUEST_ID_REUSED')throw recordError;throw new DomainError('RESULT_UNKNOWN','결과를 확인할 수 없습니다. 동일 요청ID로 다시 확인해주세요.');}
    }
  }
  async request(requestId:string){const actor=await this.resolvedActor();return this.db.catalogCommandRequest.findUnique({where:{actorKey_requestId:{actorKey:actor.key,requestId}}});}
  async audit(kind:string,id:string){const actor=await this.resolvedActor();if(actor.role==='OPS_STAFF')throw new DomainError('FORBIDDEN','이력 조회 권한이 없습니다.');
    if(kind==='ROOT_USE'){
      const root=await this.db.catalogRootUse.findUnique({where:{id}});
      if(!root||(root.ownerEmployeeId!==actor.employeeId&&actor.role!=='ADMIN'))throw new DomainError('NOT_FOUND','접근 가능한 사용본 이력이 없습니다.');
    }
    return this.db.catalogCommandAudit.findMany({where:{targetKind:kind,targetId:id,...(kind.startsWith('GPS_')&&actor.role!=='ADMIN'?{employeeId:actor.employeeId}:{})},orderBy:{createdAt:'desc'},take:100});}
}
