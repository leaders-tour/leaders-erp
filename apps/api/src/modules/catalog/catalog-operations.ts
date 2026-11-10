import {createFieldJob,fieldPlace,fieldRoute} from './catalog-field-jobs.service';
import {createManagedRetry,createTelemetryJob,mayRunCatalogRows} from './catalog-job-result.service';
import {createCompositionJob,applyComposition} from './catalog-composition.service';
import {createCsvJob,applyCsvRow} from './catalog-csv.service';
import {createBulkJob,applyBulkRow} from './catalog-bulk.service';
import {restoreCommand} from './catalog-history.service';
import {temporaryCommand} from './catalog-temporary-element.service';
import {createAdoptionJob,applyAdoptionJobRow,adoptionJob} from './catalog-adoption-job.service';
import {applyCatalogAdoption} from './catalog-adoption.service';
import {saveJourneyTime} from './catalog-journey-time.service';
import {saveJourneyDefaults} from './catalog-journey-workspace.service';
import {convertLegacyBlock} from './catalog-block-legacy.service';
import {saveBlockTime} from './catalog-block-time.service';
import {saveMealRelations} from './catalog-meal-relations.service';
import {savePhraseRules} from './catalog-phrase-rules.service';
import {saveCustomerDisplay} from './catalog-display.service';
import {CatalogTelemetryService} from './catalog-telemetry.service';
import {saveElementSet} from './catalog-set.service';
import {CatalogElementService} from './catalog-element.service';
import {CatalogPlaceService} from './catalog-place.service';
import { CatalogMigrationService } from './catalog-migration.service';
import { createCatalogSource } from './catalog-create-source';
import { catalogFieldCommand } from './catalog-field-command';
import { CatalogUseService } from './catalog-use.service';
import { createCatalogJob, retryCatalogJob } from './catalog-job.service';
import type { Prisma } from '@prisma/client';
import { DomainError } from '../../lib/errors';
import { canonical, hash } from './catalog-version.service';
import { CatalogVersionService } from './catalog-version.service';
import { CatalogPlacementService } from './catalog-placement.service';
import { CatalogPinnedService } from './catalog-pinned.service';
import { catalogPolicySchema } from './catalog-policy';
import type { CatalogResolvedActor } from './catalog-command.types';

export const catalogOperations = ['FIELD_JOB_CREATE','FIELD_PLACE_ROW','FIELD_ROUTE_ROW','JOB_RESULT_RETRY','TELEMETRY_JOB_CREATE','COMPOSITION_CREATE_JOB','COMPOSITION_APPLY','CSV_CREATE_JOB','CSV_SOURCE_ROW','BULK_CREATE_JOB','BULK_SOURCE_ROW','CONTENT_RESTORE','TEMP_CREATE','TEMP_SUBMIT','TEMP_REVIEW','USAGE_JOB_CREATE','USAGE_JOB_RETRY','USAGE_JOB_RUN','USAGE_APPLY_ROW','USAGE_APPLY','JOURNEY_TIME_SAVE','JOURNEY_DEFAULTS_SAVE','BLOCK_LEGACY_CONVERT','BLOCK_TIME_SAVE','MEAL_RELATIONS_SAVE','PHRASE_RULES_SAVE','CUSTOMER_DISPLAY_SAVE','ELEMENT_SET_APPLY','ELEMENT_SET_SAVE','ELEMENT_DUPLICATE','ELEMENT_SAVE','GPS_PRIMARY','GPS_REBUILD','GPS_RULE_SAVE','GPS_RULE_APPLY','GPS_SAMPLE_PLACE','GPS_POLICY_APPLY','GPS_IMPORT','GPS_POLICY_SAVE','GPS_POLICY_APPROVE','GPS_APPLY','GPS_DECIDE','GPS_SEGMENT_EDIT','GPS_STOPS_SAVE','GPS_ROUTE_PROFILE','GPS_ROUTE_REPRESENTATIVE','GPS_ROUTE_BIND','GPS_MERGE','GPS_FOLLOWUP','PLACE_SAVE','REGION_SAVE','CAPTURE','CONTENT','PLACEMENTS','LIFECYCLE','LATEST','POLICY','JOB_CREATE','JOB_RETRY','JOB_RUN','ADOPT_FIELDS','RESET_FIELDS','ROOT_CREATE','ROOT_SAVE','ROOT_CLONE','CREATE_SOURCE','MIGRATE_SOURCE','MIGRATION_JOB'] as const;
export async function catalogOperation(tx: Prisma.TransactionClient, operation: string, payload: Record<string, unknown>, _actor: CatalogResolvedActor): Promise<unknown> {
  if(operation==='CONTENT_RESTORE')return restoreCommand(tx,payload,_actor);
  if(operation.startsWith('TEMP_'))return temporaryCommand(tx,operation,payload,_actor);
  if(payload.kind==='ELEMENT'&&typeof payload.entityId==='string'&&!['ELEMENT_SAVE','LIFECYCLE'].includes(operation)){const temporary=await tx.catalogTemporaryElement.findUnique({where:{elementId:payload.entityId}});if(temporary&&temporary.status!=='APPROVED')throw new DomainError('REVIEW_REQUIRED','임시 요청의 기본값은 요소 편집에서 수정·재제출해주세요.');}
  if(operation.startsWith('GPS_'))return new CatalogTelemetryService(tx).command(operation,payload,_actor);
  switch (operation) {
    case 'COMPOSITION_CREATE_JOB':return createCompositionJob(tx,payload,_actor);
    case 'COMPOSITION_APPLY':return applyComposition(tx,payload,_actor);
    case 'CSV_CREATE_JOB':return createCsvJob(tx,payload,_actor);
    case 'CSV_SOURCE_ROW':return applyCsvRow(tx,payload,_actor);
    case 'BULK_CREATE_JOB':return createBulkJob(tx,payload,_actor);
    case 'BULK_SOURCE_ROW':return applyBulkRow(tx,payload,_actor);
    case 'USAGE_JOB_CREATE':return createAdoptionJob(tx,payload,_actor);
    case 'USAGE_JOB_RETRY':return createAdoptionJob(tx,payload,_actor,String(payload.jobId));
    case 'USAGE_JOB_RUN':return adoptionJob(tx,String(payload.jobId),_actor);
    case 'USAGE_APPLY_ROW':return applyAdoptionJobRow(tx,payload,_actor);
    case 'USAGE_APPLY':return applyCatalogAdoption(tx,payload,_actor);
    case 'JOURNEY_TIME_SAVE': return saveJourneyTime(tx,payload);
    case 'JOURNEY_DEFAULTS_SAVE':return saveJourneyDefaults(tx,payload);
    case 'BLOCK_LEGACY_CONVERT':return convertLegacyBlock(tx,payload,_actor);
    case 'BLOCK_TIME_SAVE':return saveBlockTime(tx,payload,_actor);
    case 'PLACE_SAVE':case 'REGION_SAVE':return new CatalogPlaceService(tx).save(operation,payload);
    case 'MEAL_RELATIONS_SAVE': return saveMealRelations(tx,payload);
    case 'PHRASE_RULES_SAVE': return savePhraseRules(tx,payload);
    case 'CUSTOMER_DISPLAY_SAVE': return saveCustomerDisplay(tx,payload);
    case 'ELEMENT_SET_APPLY': return saveElementSet(tx,payload,true);
    case 'ELEMENT_SET_SAVE': return saveElementSet(tx,payload);
    case 'ELEMENT_DUPLICATE': return new CatalogElementService(tx).duplicate(payload);
    case 'ELEMENT_SAVE': return new CatalogElementService(tx).save(payload,_actor);
    case 'CREATE_SOURCE': return createCatalogSource(tx,payload);
    case 'MIGRATE_SOURCE': return new CatalogMigrationService(tx).migrate(payload);
    case 'MIGRATION_JOB': return new CatalogMigrationService(tx).plan(_actor,String(payload.reason??'전체 기준 이관'));
    case 'ADOPT_FIELDS': case 'RESET_FIELDS': return catalogFieldCommand(tx,operation,payload);
    case 'ROOT_CREATE': case 'ROOT_SAVE': case 'ROOT_CLONE': return new CatalogUseService(tx).command(operation,payload,_actor);
    case 'FIELD_JOB_CREATE': return createFieldJob(tx,payload,_actor);
    case 'FIELD_PLACE_ROW': return fieldPlace(tx,payload,_actor);
    case 'FIELD_ROUTE_ROW': return fieldRoute(tx,payload,_actor);
    case 'JOB_RESULT_RETRY': return createManagedRetry(tx,payload,_actor);
    case 'TELEMETRY_JOB_CREATE': return createTelemetryJob(tx,payload,_actor);
    case 'JOB_RETRY': return retryCatalogJob(tx,_actor,String(payload.jobId));
    case 'JOB_RUN': {
      const job=await tx.catalogJob.findUnique({where:{id:String(payload.jobId)},include:{rows:{select:{operation:true}}}});
      if(!job||job.actorKey!==_actor.key)throw new DomainError('NOT_FOUND','작업을 찾을 수 없습니다.');if(!mayRunCatalogRows(_actor,job.rows)||_actor.role==='STAFF'&&!job.rows.every(r=>r.operation==='GPS_SAMPLE_PLACE'))throw new DomainError('FORBIDDEN','작업 실행 권한이 없습니다.');return job;
    }
    case 'JOB_CREATE': {
      const { rows }=payload;
      if(!Array.isArray(rows))throw new DomainError('VALIDATION_FAILED','작업 행이 필요합니다.');
      // Apply the same permission checks before durable queue registration.
      for(const row of rows){const operation=String((row as {operation?:string}).operation);if(!(catalogOperations as readonly string[]).includes(operation)||operation.startsWith('JOB_')||operation.startsWith('FIELD_')||operation==='TELEMETRY_JOB_CREATE'||operation.startsWith('USAGE_JOB_')||operation==='USAGE_APPLY_ROW'||operation==='BULK_CREATE_JOB'||operation==='CSV_CREATE_JOB'||operation==='COMPOSITION_CREATE_JOB')throw new DomainError('VALIDATION_FAILED','지원하지 않는 작업 행입니다.');}
      return createCatalogJob(tx,_actor,{rows});
    }
    case 'CAPTURE': return new CatalogVersionService(tx).capture(payload as never);
    case 'CONTENT': return new CatalogPinnedService(tx).saveOwnContent(payload as never);
    case 'PLACEMENTS': return new CatalogPlacementService(tx).save(payload as never);
    case 'LIFECYCLE': return new CatalogVersionService(tx).updateLifecycle(payload as never);
    case 'LATEST': return new CatalogPinnedService(tx).adoptLatest(payload as never);
    case 'POLICY': {
      const current = await tx.catalogPolicy.findUniqueOrThrow({where:{key:'runtime'}});
      if(payload.expectedRevision!==current.revision)throw new DomainError('CONFLICT','정책이 변경되었습니다. 다시 조회해주세요.');
      const value=catalogPolicySchema.safeParse(payload.value);
      if(!value.success)throw new DomainError('VALIDATION_FAILED','정책 값이 올바르지 않습니다.');
      if(hash(canonical(current.value))===hash(canonical(value.data)))return current;
      return tx.catalogPolicy.update({where:{key:'runtime'},data:{value:value.data,revision:{increment:1}}});
    }
    default: throw new DomainError('VALIDATION_FAILED','지원하지 않는 카탈로그 명령입니다.');
  }
}
