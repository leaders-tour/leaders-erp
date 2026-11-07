import { randomUUID } from 'node:crypto';
import type { Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { DomainError } from '../../lib/errors';
import { CatalogCommandService } from './catalog-command.service';
import { canonical } from './catalog-version.service';
import {managedJobOps,mayRunCatalogRows} from './catalog-job-result.service';
import { catalogPolicy } from './catalog-policy';
import type { CatalogActor, CatalogResolvedActor } from './catalog-command.types';
const rowSchema=z.object({rowKey:z.string().min(1).max(80),operation:z.string().min(1).max(40),payload:z.record(z.unknown()),dependsOn:z.array(z.string()).default([]),condition:z.object({usageStatus:z.enum(['ACTIVE','INACTIVE'])}).nullable().optional()}).strict();
const createSchema=z.object({rows:z.array(rowSchema).min(1).max(100)}).strict();
export class CatalogJobService {
  private readonly commands:CatalogCommandService;
  constructor(private readonly db:PrismaClient,actor:CatalogActor){this.commands=new CatalogCommandService(db,actor);}
  async create(input:{requestId:string;rows:unknown[]}){
    const result=await this.commands.execute({requestId:input.requestId,operation:'JOB_CREATE',payload:{rows:input.rows,reason:'대량 작업 생성'}});
    if(result.status==='FAILED')throw new DomainError(result.errorCode??'INTERNAL_ERROR',result.errorMessage??'작업 생성 실패');return result.result;
  }
  async get(id:string){const actor=await this.commands.resolvedActor();const job=await this.db.catalogJob.findUnique({where:{id},include:{rows:{orderBy:{createdAt:'asc'}}}});if(!job||job.actorKey!==actor.key)throw new DomainError('NOT_FOUND','작업을 찾을 수 없습니다.');return job;}
  async run(id:string){
    const actor=await this.commands.resolvedActor();const initial=await this.get(id);if(!mayRunCatalogRows(actor,initial.rows))throw new DomainError('FORBIDDEN','작업 실행 권한이 없습니다.');
    if(['SUCCEEDED','PARTIAL','FAILED'].includes(initial.status))return initial;
    const token=randomUUID(),policy=await catalogPolicy(this.db);
    await this.commands.locked(async tx=>{const job=await tx.catalogJob.findUniqueOrThrow({where:{id}});if(job.leaseExpiresAt&&job.leaseExpiresAt>new Date())throw new DomainError('CONFLICT','다른 실행자가 작업을 처리 중입니다.');await tx.catalogJob.update({where:{id},data:{status:'RUNNING',leaseToken:token,leaseExpiresAt:new Date(Date.now()+policy.leaseSeconds*1000)}});});
    try{
      let pending=true;
      while(pending){
        const job=await this.get(id);if(job.leaseToken!==token)throw new DomainError('CONFLICT','작업 실행권이 변경되었습니다.');
        const rows=job.rows;pending=false;
        for(const row of rows.filter(row=>['PENDING','RUNNING','RESULT_UNKNOWN'].includes(row.status))){
          pending=true;const dependencies=(row.dependsOn as string[]).map(key=>rows.find(other=>other.rowKey===key)!);
          if(dependencies.some(dep=>['FAILED','DEPENDENCY_BLOCKED','CONDITION_SKIPPED'].includes(dep.status))){
            // A blocked migration still preserves its native baseline and a durable review record.
            if(row.operation==='MIGRATE_SOURCE'){
              const receipt=await this.commands.execute({requestId:row.requestId,operation:row.operation,payload:{...(row.payload as Record<string,unknown>),reviewOnlyReason:'DEPENDENCY_FAILED'},...(row.commandId?{retryOfId:row.commandId}:{})});
              await this.db.catalogJobRow.update({where:{id:row.id},data:{status:receipt.status==='FAILED'?'FAILED':'DEPENDENCY_BLOCKED',commandId:receipt.id,errorCode:receipt.errorCode??'DEPENDENCY_FAILED'}});
            }else await this.db.catalogJobRow.update({where:{id:row.id},data:{status:'DEPENDENCY_BLOCKED',errorCode:'DEPENDENCY_FAILED'}});
            continue;
          }
          if(!dependencies.every(dep=>['SUCCEEDED','UNCHANGED'].includes(dep.status)))continue;
          await this.db.catalogJobRow.update({where:{id:row.id},data:{status:row.status==='RUNNING'?'RESULT_UNKNOWN':'RUNNING'}});
          let receipt;
          try{
            receipt=await this.commands.execute({requestId:row.requestId,operation:row.operation,payload:row.payload as Record<string,unknown>,condition:row.condition as never,
              ...(row.commandId?{retryOfId:row.commandId}:{})});
          }catch(error){await this.db.catalogJobRow.update({where:{id:row.id},data:{status:(error as {code?:string}).code==='RESULT_UNKNOWN'?'RESULT_UNKNOWN':'FAILED',errorCode:(error as {code?:string}).code??'INTERNAL_ERROR'}});}
          if(receipt)await this.db.catalogJobRow.update({where:{id:row.id},data:{status:receipt.status,commandId:receipt.id,errorCode:receipt.errorCode}});
          const lease=await this.db.catalogJob.updateMany({where:{id,leaseToken:token},data:{leaseExpiresAt:new Date(Date.now()+policy.leaseSeconds*1000)}});if(!lease.count)throw new DomainError('CONFLICT','작업 실행권이 변경되었습니다.');
        }
        if(pending){const remaining=await this.get(id);if(remaining.rows.some(row=>row.status==='RESULT_UNKNOWN'))break;}
      }
      const finished=await this.get(id);const good=finished.rows.filter(row=>['SUCCEEDED','UNCHANGED'].includes(row.status)).length;
      const unresolved=finished.rows.some(row=>['RESULT_UNKNOWN','RUNNING','PENDING'].includes(row.status));
      const failed=finished.rows.some(row=>['FAILED','DEPENDENCY_BLOCKED'].includes(row.status));
      await this.db.catalogJob.updateMany({where:{id,leaseToken:token},data:{status:unresolved?'PENDING':good===finished.rows.length?'SUCCEEDED':!good&&failed?'FAILED':'PARTIAL',leaseToken:null,leaseExpiresAt:null}});
      return this.get(id);
    }catch(error){await this.db.catalogJob.updateMany({where:{id,leaseToken:token},data:{status:'PENDING',leaseToken:null,leaseExpiresAt:null}});throw error;}
  }
  async retry(id:string,requestId:string){
    const receipt=await this.commands.execute({requestId,operation:'JOB_RETRY',payload:{jobId:id,reason:'실패 작업 재시도'}});
    if(receipt.status==='FAILED')throw new DomainError(receipt.errorCode??'INTERNAL_ERROR',receipt.errorMessage??'재시도 실패');return receipt.result;
  }
}

export async function createCatalogJob(tx:Prisma.TransactionClient,actor:CatalogResolvedActor,input:unknown,options:{retryOfId?:string;managed?:boolean}={}){
    const data=createSchema.safeParse(input);if(!data.success)throw new DomainError('VALIDATION_FAILED','작업 행 입력이 올바르지 않습니다.');
if(!['ADMIN','SYSTEM'].includes(actor.role)&&!(options.managed&&data.data.rows.every(r=>r.operation==='GPS_SAMPLE_PLACE')&&mayRunCatalogRows(actor,data.data.rows)))throw new DomainError('FORBIDDEN','대량 작업은 관리자 권한이 필요합니다.');
    const policy=await catalogPolicy(tx);if(data.data.rows.length>policy.maxBatchRows)throw new DomainError('LIMIT_EXCEEDED','작업 행 한도를 초과했습니다.');
    const keys=new Set(data.data.rows.map(row=>row.rowKey));if(keys.size!==data.data.rows.length)throw new DomainError('VALIDATION_FAILED','작업 행ID가 중복되었습니다.');
    const pending=new Map(data.data.rows.map(row=>[row.rowKey,row.dependsOn]));const done=new Set<string>();
    while(pending.size){let progress=false;for(const [key,deps]of pending){if(deps.some(dep=>!keys.has(dep)))throw new DomainError('VALIDATION_FAILED','존재하지 않는 의존 행입니다.');if(deps.every(dep=>done.has(dep))){done.add(key);pending.delete(key);progress=true;}}if(!progress)throw new DomainError('VALIDATION_FAILED','작업 의존 관계에 순환이 있습니다.');}

    return tx.catalogJob.create({data:{actorKey:actor.key,status:'PENDING',retryOfId:options.retryOfId,rows:{create:data.data.rows.map(row=>({rowKey:row.rowKey,requestId:randomUUID(),operation:row.operation,payload:canonical(row.payload),dependsOn:row.dependsOn,condition:row.condition??undefined,status:'PENDING'}))}},include:{rows:true}});
  }

export async function retryCatalogJob(tx:Prisma.TransactionClient,actor:CatalogResolvedActor,id:string){
    const source=await tx.catalogJob.findUnique({where:{id},include:{rows:true}});if(!source||source.actorKey!==actor.key)throw new DomainError('NOT_FOUND','작업을 찾을 수 없습니다.');if(source.rows.some(r=>r.operation==='USAGE_APPLY_ROW'||managedJobOps.has(r.operation)))throw new DomainError('REVIEW_REQUIRED','반영 작업은 실패 항목의 변경안을 다시 검증한 뒤 재처리해주세요.');if(source.rows.some(row=>['RUNNING','PENDING','RESULT_UNKNOWN'].includes(row.status)))throw new DomainError('CONFLICT','먼저 기존 작업의 결과를 확인해주세요.');
    return tx.catalogJob.create({data:{actorKey:source.actorKey,status:'PENDING',retryOfId:id,rows:{create:source.rows.map(row=>({rowKey:row.rowKey,operation:row.operation,payload:row.payload as never,dependsOn:row.dependsOn as never,condition:row.condition===null?undefined:row.condition as never,
      requestId:['SUCCEEDED','UNCHANGED','CONDITION_SKIPPED'].includes(row.status)?row.requestId:randomUUID(),status:['SUCCEEDED','UNCHANGED','CONDITION_SKIPPED'].includes(row.status)?row.status:'PENDING',commandId:row.commandId}))}},include:{rows:true}});
  }