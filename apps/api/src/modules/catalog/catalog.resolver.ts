import {fieldJobPlan} from './catalog-field-jobs.service';
import {managedJobResult,managedJobCsv,managedRetryOptions,managedRetryPlan} from './catalog-job-result.service';
import {compositionPlan,compositionExport,compositionJob} from './catalog-composition.service';
import {csvPlan,csvExport,csvJob} from './catalog-csv.service';
import {bulkIndex,bulkPlan,bulkJobResult} from './catalog-bulk.service';
import {catalogHistory,historyDetail,versionWork,historyTarget,restoreOptions,buildRestore,managementPlan} from './catalog-history.service';
import {temporaryCopyPreview,temporaryElementList,temporaryElementDetail} from './catalog-temporary-element.service';
import {adoptionDependencyOptions,buildAdoptionJobPlan,adoptionRetryPlan,adoptionJobResult} from './catalog-adoption-job.service';
import {buildCatalogAdoption,catalogAdoptionOptions} from './catalog-adoption.service';
import {catalogUsageReport} from './catalog-usage.service';
import {catalogPerformance} from './catalog-performance.service';
import {journeyWorkspace} from './catalog-journey-workspace.service';
import {previewLegacyBlock} from './catalog-block-legacy.service';
import {blockAnalysis} from './catalog-block-analysis.service';
import {blockMovementOptions} from './catalog-block-movement.service';
import {catalogOperationPreview} from './catalog-operation-preview';
import {catalogFormulaUseInputs,catalogFormulaUses} from './catalog-formula-inputs';
import {elementValueAnalysis} from './catalog-element-values';
import {CatalogElementService} from './catalog-element.service';
import {elementListContext} from './catalog-element-listing';
import {previewRawTransfer, type TransferReader} from './catalog-raw-transfer';
import{fetchLeaderstepsEvidence}from'./catalog-telemetry-adapter';
import {CatalogTelemetryService} from './catalog-telemetry.service';
import {CatalogPlaceService} from './catalog-place.service';
import { DomainError } from '../../lib/errors';
import { CatalogUseService } from './catalog-use.service';
import { CatalogCommandService } from './catalog-command.service';
import { CatalogJobService } from './catalog-job.service';
import { catalogPolicy } from './catalog-policy';
import { requireStaffOrAbove } from '../../lib/auth-guards';
import type { CatalogSourceKind } from '@prisma/client';
import type { AppContext } from '../../context';
import { CatalogService } from './catalog.service';
import { CatalogPinnedService, type SaveCatalogSourceContentInput, type AdoptCatalogPlacementLatestInput } from './catalog-pinned.service';
import { CatalogPlacementService, type SaveCatalogPlacementsInput } from './catalog-placement.service';
import { CatalogVersionService, type CaptureCatalogSourceInput, type CatalogSourceLifecycleInput } from './catalog-version.service';

type CatalogUsageStatus = 'ACTIVE' | 'INACTIVE';
type CatalogPlaceType =
  | 'LODGING'
  | 'RESTAURANT'
  | 'EXPERIENCE'
  | 'MEETING'
  | 'GATE'
  | 'MART'
  | 'HOSPITAL'
  | 'AIRPORT'
  | 'OTHER'
  | 'AREA';

interface StatusArgs {
  status?: CatalogUsageStatus;
}

interface PlacesArgs extends StatusArgs {
  placeType?: CatalogPlaceType;
}

interface IdArgs {
  id: string;
}

interface ElementUsageArgs {
  elementId: string;
}

interface ChangeLogArgs {
  targetType?: string;
  targetId?: string;
}

type CatalogVisitLinkStatus = 'AUTO' | 'REVIEW' | 'UNLINKED' | 'MANUAL';

function orderByPrimary<T extends { id: string }>(rows: T[], primaryId?: string | null): T[] {
  const seen = new Set<string>();
  const unique = rows.filter((row) => {
    if (!row.id || seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
  if (!primaryId) return unique;
  return [...unique.filter((row) => row.id === primaryId), ...unique.filter((row) => row.id !== primaryId)];
}

interface VisitLinkListArgs {
  statuses?: CatalogVisitLinkStatus[];
  regionId?: string | null;
  projectId?: string | null;
}

export const catalogResolver = {
  Query: {
    catalogOperationPreview:(_p:unknown,args:{input:unknown},ctx:AppContext)=>{requireStaffOrAbove(ctx);return catalogOperationPreview(ctx.prisma,args.input);},
    catalogFormulaUses:(_p:unknown,_a:unknown,ctx:AppContext)=>{requireStaffOrAbove(ctx);return catalogFormulaUses(ctx.prisma);},
    catalogFormulaUseInputs:(_p:unknown,args:{input:unknown},ctx:AppContext)=>{requireStaffOrAbove(ctx);return catalogFormulaUseInputs(ctx.prisma,args.input);},
    catalogTelemetryRawTransferPreview:async(_p:unknown,args:{input:unknown},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();const reader=(ctx as AppContext & {telemetryTransferReader?:TransferReader}).telemetryTransferReader;return previewRawTransfer(ctx.prisma,actor,args.input,reader);},
    catalogTelemetrySourcePreview:async(_p:unknown,args:{input:any},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();if(actor.role!=='ADMIN')throw new DomainError('FORBIDDEN','원천 수집은 관리자 권한이 필요합니다.');const snapshot=await fetchLeaderstepsEvidence(args.input.query);const preview=await new CatalogTelemetryService(ctx.prisma).importPreview({source:snapshot,context:args.input.context},actor);return {...preview,sourceFetch:snapshot.fetch};},
    catalogTelemetryHistory:async(_p:unknown,args:{input:Record<string,unknown>},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return new CatalogTelemetryService(ctx.prisma).history(args.input,actor);},
    catalogTelemetryImportPreview:async(_p:unknown,args:{input:Record<string,unknown>},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return new CatalogTelemetryService(ctx.prisma).importPreview(args.input,actor);},
    catalogTelemetryWorkspace:async(_p:unknown,args:{filters:Record<string,unknown>},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return new CatalogTelemetryService(ctx.prisma).workspace(args.filters??{},actor);},
    catalogTelemetryVisitDecisionPreview: async (_: unknown, args: { input: Record<string, unknown> }, ctx: AppContext) => {
        const actor = await new CatalogCommandService(ctx.prisma, { employeeId: requireStaffOrAbove(ctx).id }).resolvedActor();
        return new CatalogTelemetryService(ctx.prisma).visitDecisionPreview(args.input, actor);
    },
    catalogTelemetryPreview:async(_p:unknown,args:{input:Record<string,unknown>},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return new CatalogTelemetryService(ctx.prisma).preview(args.input,actor);},
    catalogBlockLegacyPreview:(_p:unknown,args:{input:unknown},ctx:AppContext)=>{requireStaffOrAbove(ctx);return previewLegacyBlock(ctx.prisma,args.input);},
    catalogJourneyMovementOptions:async(_p:unknown,args:{input:unknown},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();const {journeyMovementOptions}=await import('./catalog-journey-movement.service');return journeyMovementOptions(ctx.prisma,args.input,actor);},
    catalogJourneyAnalysis:async(_p:unknown,args:{input:unknown},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();const {previewJourneyAnalysis}=await import('./catalog-journey-analysis.service');return previewJourneyAnalysis(ctx.prisma,args.input,actor);},
    catalogJourneyTimePreview:async(_p:unknown,args:{input:unknown},ctx:AppContext)=>{requireStaffOrAbove(ctx);const {previewJourneyTime}=await import('./catalog-journey-time.service');return (await previewJourneyTime(ctx.prisma,args.input)).report;},
    catalogJourneyWorkspace:(_p:unknown,args:{input:unknown},ctx:AppContext)=>{requireStaffOrAbove(ctx);return journeyWorkspace(ctx.prisma,args.input);},
    catalogBlockAnalysis:(_p:unknown,args:{input:unknown},ctx:AppContext)=>{requireStaffOrAbove(ctx);return blockAnalysis(ctx.prisma,args.input);},
    catalogBlockMovementOptions:async(_p:unknown,args:{input:unknown},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return blockMovementOptions(ctx.prisma,args.input,actor);},
    catalogTelemetryRouteRepresentatives: async (_: unknown, args: { routeIds: string[] }, ctx: AppContext) => {
        const actor = await new CatalogCommandService(ctx.prisma, { employeeId: requireStaffOrAbove(ctx).id }).resolvedActor();
        return new CatalogTelemetryService(ctx.prisma).routeRepresentatives(args.routeIds, actor);
    },
    catalogTelemetryEstimate:async(_p:unknown,args:{routeId:string;filters?:Record<string,string>},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return new CatalogTelemetryService(ctx.prisma).estimate(args.routeId,actor,args.filters??{});},
    catalogElementValueAnalysis:async(_p:unknown,args:{input:unknown},ctx:AppContext)=>{requireStaffOrAbove(ctx);return elementValueAnalysis(ctx.prisma,args.input);},
    catalogElementLookups:async(_p:unknown,_a:unknown,ctx:AppContext)=>{requireStaffOrAbove(ctx);return new CatalogElementService(ctx.prisma).lookups();},
    catalogElementWorkspace: async(_p:unknown,_a:unknown,ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return new CatalogElementService(ctx.prisma).index(actor);},
    catalogElementListContext: async(_p:unknown,_a:unknown,ctx:AppContext)=>{requireStaffOrAbove(ctx);return ctx.prisma.$transaction(tx=>elementListContext(tx),{isolationLevel:'RepeatableRead',timeout:15000});},
    catalogPlaceWorkspace: async(_p:unknown,_a:unknown,ctx:AppContext)=>{requireStaffOrAbove(ctx);const service=new CatalogPlaceService(ctx.prisma);return {places:await service.index('PLACE'),regions:await service.index('REGION'),accommodations:await ctx.prisma.accommodation.findMany({select:{id:true,name:true,region:true,destination:true}})};},
    catalogParentPlacePreview:(_p:unknown,args:{parentId:string;current:Record<string,unknown>},ctx:AppContext)=>{requireStaffOrAbove(ctx);return new CatalogPlaceService(ctx.prisma).parentPreview(args.parentId,args.current);},
    catalogAccommodationEvidence:(_p:unknown,args:{id:string;filters:Record<string,string>},ctx:AppContext)=>{requireStaffOrAbove(ctx);return new CatalogPlaceService(ctx.prisma).accommodation(args.id,args.filters);},
    catalogFieldJobPlan:async(_p:unknown,args:{input:unknown},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();const plan=await ctx.prisma.$transaction(tx=>fieldJobPlan(tx,args.input,actor));return {planHash:plan.planHash,comparisons:plan.comparisons,routes:plan.rows.filter(r=>r.operation==='FIELD_ROUTE_ROW').map(r=>r.payload.name)};},
    catalogManagedJob:async(_p:unknown,args:{id:string},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return ctx.prisma.$transaction(tx=>managedJobResult(tx,args.id,actor));},
    catalogManagedJobCsv:async(_p:unknown,args:{id:string;reviewOnly:boolean},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return ctx.prisma.$transaction(tx=>managedJobCsv(tx,args.id,actor,args.reviewOnly));},
    catalogManagedRetryOptions:async(_p:unknown,args:{id:string},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return ctx.prisma.$transaction(tx=>managedRetryOptions(tx,args.id,actor));},
    catalogManagedRetryPlan:async(_p:unknown,args:{input:unknown},ctx:AppContext)=>{
      const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();
      const plan=await ctx.prisma.$transaction(tx=>managedRetryPlan(tx,args.input,actor));
      for(const row of plan.prepared)if(row.operation==='COMPOSITION_APPLY'){
        const simulation=await compositionPlan(ctx.prisma,row.payload.input,actor);
        if(simulation.planHash!==row.payload.planHash)throw new DomainError('STALE_PREVIEW','구성 기준이 변경되었습니다. 다시 검증해주세요.');
        if((simulation.counts as {errors:number}).errors)throw new DomainError('REVIEW_REQUIRED',((simulation.results as Array<{message?:string}>).find(r=>r.message)?.message??'구성 내용을 다시 확인해주세요.'));
        const item=plan.preview.find(r=>r.rowKey===row.rowKey);
        if(item)item.comparison={...(item.comparison as object),composition:(simulation.results as Array<Record<string,unknown>>).map(r=>({name:r.name,beforeCount:r.beforeCount,afterCount:r.afterCount,status:r.status}))};
      }
      return {jobId:plan.jobId,preview:plan.preview,planHash:plan.planHash};
    },
    catalogCompositionPlan:async(_p:unknown,args:{input:unknown},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return compositionPlan(ctx.prisma,args.input,actor);},
    catalogCompositionExport:async(_p:unknown,args:{input:unknown},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return ctx.prisma.$transaction(tx=>compositionExport(tx,args.input,actor));},
    catalogCompositionJob:async(_p:unknown,args:{id:string},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return ctx.prisma.$transaction(tx=>compositionJob(tx,args.id,actor));},
    catalogCsvPlan:async(_p:unknown,args:{input:unknown},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return ctx.prisma.$transaction(tx=>csvPlan(tx,args.input,actor),{isolationLevel:'RepeatableRead',timeout:60000});},
    catalogCsvExport:async(_p:unknown,args:{input:unknown},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return ctx.prisma.$transaction(tx=>csvExport(tx,args.input,actor),{isolationLevel:'RepeatableRead',timeout:60000});},
    catalogCsvJob:async(_p:unknown,args:{id:string},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return ctx.prisma.$transaction(tx=>csvJob(tx,args.id,actor),{isolationLevel:'RepeatableRead',timeout:60000});},
    catalogBulkJob:async(_p:unknown,args:{id:string},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return ctx.prisma.$transaction(tx=>bulkJobResult(tx,args.id,actor),{isolationLevel:'RepeatableRead',timeout:60000});},
    catalogBulkIndex:async(_p:unknown,args:{input:unknown},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return ctx.prisma.$transaction(tx=>bulkIndex(tx,args.input,actor),{isolationLevel:'RepeatableRead',timeout:60000});},
    catalogBulkPlan:async(_p:unknown,args:{input:unknown},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return ctx.prisma.$transaction(tx=>bulkPlan(tx,args.input,actor),{isolationLevel:'RepeatableRead',timeout:60000});},
    catalogSourceIndex: async (_p:unknown,args:{kind:CatalogSourceKind},ctx:AppContext) => {
      requireStaffOrAbove(ctx);
      const rows=await ctx.prisma.catalogContentSource.findMany({where:{kind:args.kind,currentVersionNumber:{not:null}},include:{currentVersion:true},orderBy:{entityId:'asc'},take:(await catalogPolicy(ctx.prisma)).maxReadNodes});
      return Promise.all(rows.map(async row=>({...row,content:((row.currentVersion!.content as Record<string,unknown>).usageFieldEdits||(row.currentVersion!.content as Record<string,unknown>).usageReferenceEdits)?(await new CatalogPinnedService(ctx.prisma).resolve(row.kind,row.entityId,row.currentVersionNumber!)).nodes[0]!.content:row.currentVersion!.content})));
    },
    catalogMigrationReview: (_p:unknown,_a:unknown,ctx:AppContext) => {
      requireStaffOrAbove(ctx);return ctx.prisma.catalogMigrationRecord.findMany({orderBy:{updatedAt:'desc'},take:1000});
    },
    catalogJourneyUses:async(_p:unknown,args:{journeyId:string},ctx:AppContext)=>{const commands=new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}),actor=await commands.resolvedActor();const roots=await ctx.prisma.catalogRootUse.findMany({where:{sourceKind:'JOURNEY',sourceEntityId:args.journeyId,...(actor.role==='ADMIN'?{}:{ownerEmployeeId:actor.employeeId!})},orderBy:{createdAt:'desc'},take:100});return Promise.all(roots.map(async r=>{const use=await new CatalogUseService(ctx.prisma).get(r.id,undefined,actor),input=(use.revision.snapshot as {input:{basisDate?:string;mode?:string}}).input;return {id:r.id,revision:use.currentRevisionNumber,basisDate:input.basisDate,mode:input.mode};}));},
    catalogRootUse: async (_p:unknown,args:{id:string;number?:number},ctx:AppContext) => {
      const commands=new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id});
      return new CatalogUseService(ctx.prisma).get(args.id,args.number,await commands.resolvedActor());
    },
    catalogExecutionPolicy: (_p: unknown, _a: unknown, ctx: AppContext) => { requireStaffOrAbove(ctx); return catalogPolicy(ctx.prisma); },
    catalogCommandResult: (_p: unknown, args: { requestId: string }, ctx: AppContext) => new CatalogCommandService(ctx.prisma, {employeeId:requireStaffOrAbove(ctx).id}).request(args.requestId),
    catalogCommandAudit: (_p: unknown, args: {kind:string;entityId:string}, ctx: AppContext) => new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).audit(args.kind,args.entityId),
    catalogJob: (_p: unknown, args: {id:string}, ctx: AppContext) => new CatalogJobService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).get(args.id),
    catalogPinnedVersion: (_parent: unknown, args: { kind: CatalogSourceKind; entityId: string; number: number }, ctx: AppContext) =>
      new CatalogPinnedService(ctx.prisma).resolve(args.kind, args.entityId, args.number),
    catalogVersionPlacements: (_parent: unknown, args: { kind: CatalogSourceKind; entityId: string; number: number }, ctx: AppContext) =>
      new CatalogPlacementService(ctx.prisma).list(args.kind, args.entityId, args.number),
    catalogContentSource: (_parent: unknown, args: { kind: CatalogSourceKind; entityId: string }, ctx: AppContext) =>
      new CatalogVersionService(ctx.prisma).getSource(args.kind, args.entityId),
    catalogContentVersion: (_parent: unknown, args: { kind: CatalogSourceKind; entityId: string; number: number }, ctx: AppContext) =>
      new CatalogVersionService(ctx.prisma).getVersion(args.kind, args.entityId, args.number),
    catalogRegions: (_parent: unknown, args: StatusArgs, ctx: AppContext) =>
      new CatalogService(ctx.prisma).listRegions(args.status),
    catalogPlaces: (_parent: unknown, args: PlacesArgs, ctx: AppContext) =>
      new CatalogService(ctx.prisma).listPlaces(args.status, args.placeType),
    catalogRoutes: (_parent: unknown, args: StatusArgs, ctx: AppContext) =>
      new CatalogService(ctx.prisma).listRoutes(args.status),
    catalogRoute: (_parent: unknown, args: IdArgs, ctx: AppContext) =>
      new CatalogService(ctx.prisma).getRoute(args.id),
    catalogElements: (_parent: unknown, args: StatusArgs, ctx: AppContext) =>
      new CatalogService(ctx.prisma).listElements(args.status),
    catalogBlocks: (_parent: unknown, args: StatusArgs, ctx: AppContext) =>
      new CatalogService(ctx.prisma).listBlocks(args.status),
    catalogJourneys: (_parent: unknown, args: StatusArgs, ctx: AppContext) =>
      new CatalogService(ctx.prisma).listJourneys(args.status),
    catalogAdoptionDependencyOptions:async(_p:unknown,args:{input:unknown},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return ctx.prisma.$transaction(tx=>adoptionDependencyOptions(tx,args.input,actor),{isolationLevel:'RepeatableRead',timeout:60000});},
    catalogAdoptionJobPlan:async(_p:unknown,args:{input:unknown},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return ctx.prisma.$transaction(async tx=>{const p=await buildAdoptionJobPlan(tx,args.input,actor);return {...p,preparedRows:undefined};},{isolationLevel:'RepeatableRead',timeout:60000});},
    catalogAdoptionRetryPlan:async(_p:unknown,args:{id:string},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return ctx.prisma.$transaction(async tx=>{const p=await adoptionRetryPlan(tx,args.id,actor);return {...p,preparedRows:undefined};},{isolationLevel:'RepeatableRead',timeout:60000});},
    catalogAdoptionJob:async(_p:unknown,args:{id:string},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return adoptionJobResult(ctx.prisma,args.id,actor);},
    catalogAdoptionJobs:async(_p:unknown,_args:unknown,ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();const jobs=await ctx.prisma.catalogJob.findMany({where:{actorKey:actor.key,rows:{some:{operation:'USAGE_APPLY_ROW'},every:{operation:'USAGE_APPLY_ROW'}}},orderBy:{createdAt:'desc'},take:25});return Promise.all(jobs.map(j=>adoptionJobResult(ctx.prisma,j.id,actor)));},
    catalogHistory:async(_p:unknown,args:{input:unknown},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return ctx.prisma.$transaction(tx=>catalogHistory(tx,args.input,actor),{isolationLevel:'RepeatableRead',timeout:60000});},
    catalogHistoryDetail:async(_p:unknown,args:{id:string},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return ctx.prisma.$transaction(tx=>historyDetail(tx,args.id,actor),{isolationLevel:'RepeatableRead',timeout:60000});},
    catalogVersionWork:async(_p:unknown,args:{kind:CatalogSourceKind;id:string;number:number},ctx:AppContext)=>{
      const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();
      return ctx.prisma.$transaction(tx=>versionWork(tx,args.kind,args.id,args.number,actor));
    },
    catalogHistoryTarget:async(_p:unknown,args:{kind:'REGION'|'PLACE'|'ROUTE'|'ELEMENT'|'BLOCK'|'JOURNEY';id:string},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return ctx.prisma.$transaction(tx=>historyTarget(tx,args.kind,args.id,actor),{isolationLevel:'RepeatableRead',timeout:60000});},
    catalogRestoreOptions:async(_p:unknown,args:{input:unknown},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return ctx.prisma.$transaction(tx=>restoreOptions(tx,args.input,actor),{isolationLevel:'RepeatableRead',timeout:60000});},
    catalogRestorePlan:async(_p:unknown,args:{input:unknown},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return ctx.prisma.$transaction(async tx=>{const p=await buildRestore(tx,args.input,actor);return {planHash:p.planHash,...p.summary};},{isolationLevel:'RepeatableRead',timeout:60000});},
    catalogManagementPlan:async(_p:unknown,args:{input:unknown},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return ctx.prisma.$transaction(tx=>managementPlan(tx,args.input,actor),{isolationLevel:'RepeatableRead',timeout:60000});},
    catalogTemporaryCopyPreview:async(_p:unknown,args:{input:unknown},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return ctx.prisma.$transaction(tx=>temporaryCopyPreview(tx,args.input,actor),{isolationLevel:'RepeatableRead',timeout:60000});},
    catalogTemporaryElements:async(_p:unknown,_a:unknown,ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return temporaryElementList(ctx.prisma,actor);},
    catalogTemporaryElement:async(_p:unknown,args:{id:string},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return ctx.prisma.$transaction(tx=>temporaryElementDetail(tx,args.id,actor),{isolationLevel:'RepeatableRead',timeout:60000});},
    catalogAdoptionOptions:async(_p:unknown,args:{input:unknown},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return ctx.prisma.$transaction(tx=>catalogAdoptionOptions(tx,args.input,actor),{isolationLevel:'RepeatableRead',timeout:60000});},
    catalogAdoptionPlan:async(_p:unknown,args:{input:unknown},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return ctx.prisma.$transaction(async tx=>(await buildCatalogAdoption(tx,args.input,actor)).plan,{isolationLevel:'RepeatableRead',timeout:60000});},
    catalogPerformance: async(_p:unknown,args:{input:unknown},ctx:AppContext)=>{
      const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();
      return ctx.prisma.$transaction(tx=>catalogPerformance(tx,args.input,actor),{isolationLevel:'RepeatableRead',timeout:60000});
    },
    catalogUsageReport: async(_p:unknown,args:{input:unknown},ctx:AppContext)=>{const actor=await new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).resolvedActor();return ctx.prisma.$transaction(tx=>catalogUsageReport(tx,args.input,actor),{isolationLevel:'RepeatableRead',timeout:60000});},
    catalogElementUsages: (_parent: unknown, args: ElementUsageArgs, ctx: AppContext) =>
      new CatalogService(ctx.prisma).elementUsages(args.elementId),
    catalogChangeLogs: (_parent: unknown, args: ChangeLogArgs, ctx: AppContext) =>
      new CatalogService(ctx.prisma).listChangeLogs(args.targetType, args.targetId),
    catalogVisitLinks: (_parent: unknown, args: VisitLinkListArgs, ctx: AppContext) =>
      new CatalogService(ctx.prisma).listVisitLinks(args),
    catalogRouteObservations: (
      _parent: unknown,
      args: { regionId?: string | null; projectId?: string | null; routeId?: string | null },
      ctx: AppContext,
    ) => new CatalogService(ctx.prisma).listRouteObservations(args),
  },
  Mutation: {
    prepareCatalogCommand: (_p: unknown, args: {operation:string;payload:Record<string,unknown>},ctx:AppContext) => new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).preview(args.operation,args.payload),
    executeCatalogCommand: (_p: unknown, args: {input:import('./catalog-command.types').CatalogExecuteInput},ctx:AppContext) => new CatalogCommandService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).execute(args.input),
    runCatalogAdoptionJob:async(_p:unknown,args:{id:string;requestId:string},ctx:AppContext)=>{const actor={employeeId:requireStaffOrAbove(ctx).id},commands=new CatalogCommandService(ctx.prisma,actor),receipt=await commands.execute({requestId:args.requestId,operation:'USAGE_JOB_RUN',payload:{jobId:args.id,reason:'선택 반영 작업 실행·결과 확인'}});if(receipt.status==='FAILED')throw new DomainError(receipt.errorCode??'INTERNAL_ERROR',receipt.errorMessage??'반영 작업 실행 실패');await new CatalogJobService(ctx.prisma,actor).run(args.id);return adoptionJobResult(ctx.prisma,args.id,await commands.resolvedActor());},
    runCatalogJob: async (_p: unknown,args:{id:string;requestId:string},ctx:AppContext) => {
      const actor={employeeId:requireStaffOrAbove(ctx).id};
      const receipt=await new CatalogCommandService(ctx.prisma,actor).execute({requestId:args.requestId,operation:'JOB_RUN',payload:{jobId:args.id,reason:'작업 실행'}});
      if(receipt.status==='FAILED')throw new Error(receipt.errorMessage??'작업 실행 실패');
      return new CatalogJobService(ctx.prisma,actor).run(args.id);
    },
    retryCatalogJob: (_p: unknown,args:{id:string;requestId:string},ctx:AppContext) => new CatalogJobService(ctx.prisma,{employeeId:requireStaffOrAbove(ctx).id}).retry(args.id,args.requestId),
    saveCatalogSourceContent: (_parent: unknown, args: { input: SaveCatalogSourceContentInput }, ctx: AppContext) =>
      new CatalogPinnedService(ctx.prisma).saveOwnContent(args.input),
    adoptCatalogPlacementLatest: (_parent: unknown, args: { input: AdoptCatalogPlacementLatestInput }, ctx: AppContext) =>
      new CatalogPinnedService(ctx.prisma).adoptLatest(args.input),
    saveCatalogVersionPlacements: (_parent: unknown, args: { input: SaveCatalogPlacementsInput }, ctx: AppContext) =>
      new CatalogPlacementService(ctx.prisma).save(args.input),
    captureCatalogSourceVersion: (_parent: unknown, args: { input: CaptureCatalogSourceInput }, ctx: AppContext) =>
      new CatalogVersionService(ctx.prisma).capture(args.input),
    updateCatalogSourceLifecycle: (_parent: unknown, args: { input: CatalogSourceLifecycleInput }, ctx: AppContext) =>
      new CatalogVersionService(ctx.prisma).updateLifecycle(args.input),
    createCatalogRegion: (_parent: unknown, args: { input: never }, ctx: AppContext) =>
      new CatalogService(ctx.prisma).createRegion(args.input),
    updateCatalogRegion: (_parent: unknown, args: IdArgs & { input: never }, ctx: AppContext) =>
      new CatalogService(ctx.prisma).updateRegion(args.id, args.input),
    createCatalogPlace: (_parent: unknown, args: { input: never }, ctx: AppContext) =>
      new CatalogService(ctx.prisma).createPlace(args.input),
    updateCatalogPlace: (_parent: unknown, args: IdArgs & { input: never }, ctx: AppContext) =>
      new CatalogService(ctx.prisma).updatePlace(args.id, args.input),
    createCatalogRoute: (_parent: unknown, args: { input: never }, ctx: AppContext) =>
      new CatalogService(ctx.prisma).createRoute(args.input),
    updateCatalogRoute: (_parent: unknown, args: IdArgs & { input: never }, ctx: AppContext) =>
      new CatalogService(ctx.prisma).updateRoute(args.id, args.input),
    createCatalogElement: (_parent: unknown, args: { input: never }, ctx: AppContext) =>
      new CatalogService(ctx.prisma).createElement(args.input),
    updateCatalogElement: (_parent: unknown, args: IdArgs & { input: never }, ctx: AppContext) =>
      new CatalogService(ctx.prisma).updateElement(args.id, args.input),
    addCatalogElementSetItem: (_parent: unknown, args: { input: never }, ctx: AppContext) =>
      new CatalogService(ctx.prisma).addElementSetItem(args.input),
    removeCatalogElementSetItem: (_parent: unknown, args: IdArgs, ctx: AppContext) =>
      new CatalogService(ctx.prisma).removeElementSetItem(args.id),
    createCatalogBlock: (_parent: unknown, args: { input: never }, ctx: AppContext) =>
      new CatalogService(ctx.prisma).createBlock(args.input),
    updateCatalogBlock: (_parent: unknown, args: IdArgs & { input: never }, ctx: AppContext) =>
      new CatalogService(ctx.prisma).updateBlock(args.id, args.input),
    addCatalogBlockDay: (_parent: unknown, args: IdArgs, ctx: AppContext) =>
      new CatalogService(ctx.prisma).addBlockDay(args.id),
    addCatalogBlockPlacement: (_parent: unknown, args: { input: never }, ctx: AppContext) =>
      new CatalogService(ctx.prisma).addBlockPlacement(args.input),
    removeCatalogBlockPlacement: (_parent: unknown, args: IdArgs, ctx: AppContext) =>
      new CatalogService(ctx.prisma).removeBlockPlacement(args.id),
    createCatalogJourney: (_parent: unknown, args: { input: never }, ctx: AppContext) =>
      new CatalogService(ctx.prisma).createJourney(args.input),
    updateCatalogJourney: (_parent: unknown, args: IdArgs & { input: never }, ctx: AppContext) =>
      new CatalogService(ctx.prisma).updateJourney(args.id, args.input),
    addCatalogJourneyPlacement: (_parent: unknown, args: { input: never }, ctx: AppContext) =>
      new CatalogService(ctx.prisma).addJourneyPlacement(args.input),
    removeCatalogJourneyPlacement: (_parent: unknown, args: IdArgs, ctx: AppContext) =>
      new CatalogService(ctx.prisma).removeJourneyPlacement(args.id),
    batchUpdateCatalogPlaces: (_parent: unknown, args: { input: never }, ctx: AppContext) =>
      new CatalogService(ctx.prisma).batchUpdatePlaces(args.input),
    deleteCatalogPlaces: (_parent: unknown, args: { input: never }, ctx: AppContext) =>
      new CatalogService(ctx.prisma).deletePlaces(args.input),
    analyzeCatalogVisitLinks: (_parent: unknown, args: { input?: never }, ctx: AppContext) =>
      new CatalogService(ctx.prisma).analyzeVisitLinks(args.input ?? {}),
    confirmCatalogVisitLink: (_parent: unknown, args: { input: never }, ctx: AppContext) =>
      new CatalogService(ctx.prisma).confirmVisitLink(args.input),
    clearCatalogVisitLink: (_parent: unknown, args: IdArgs, ctx: AppContext) =>
      new CatalogService(ctx.prisma).clearVisitLink(args.id),
    analyzeCatalogRouteObservations: (_parent: unknown, args: { input?: never }, ctx: AppContext) =>
      new CatalogService(ctx.prisma).analyzeRouteObservations(args.input ?? {}),
    updateCatalogRouteObservation: (
      _parent: unknown,
      args: IdArgs & { input: never },
      ctx: AppContext,
    ) => new CatalogService(ctx.prisma).updateRouteObservation(args.id, args.input),
  },
  CatalogElement: {
    setItems: (parent: { setItems?: unknown[] }) => parent.setItems ?? [],
    lifecycleStatus: (parent: { lifecycleStatus?: string }) => parent.lifecycleStatus ?? 'ACTIVE',
  },
  CatalogBlock: {
    setItems: (parent: { setItems?: unknown[] }) => parent.setItems ?? [],
    placements: (parent: { placements?: unknown[] }) => parent.placements ?? [],
  },
  CatalogJourney: {
    placements: (parent: { placements?: unknown[] }) => parent.placements ?? [],
  },
  CatalogPlace: {
    accommodation: (parent: { accommodation?: unknown }) => parent.accommodation ?? null,
    regions: (parent: {
      regionId?: string | null;
      regions?: Array<{ id: string; name: string }>;
      placeRegions?: Array<{ region?: { id: string; name: string } | null }>;
      region?: { id: string; name: string } | null;
    }) => {
      if (parent.regions && parent.regions.length > 0) return orderByPrimary(parent.regions, parent.regionId);
      const fromLinks = (parent.placeRegions ?? [])
        .map((link) => link.region)
        .filter((row): row is { id: string; name: string } => Boolean(row));
      if (fromLinks.length > 0) return orderByPrimary(fromLinks, parent.regionId);
      return parent.region ? [parent.region] : [];
    },
    regionIds: (parent: {
      regionId?: string | null;
      regionIds?: string[];
      regions?: Array<{ id: string }>;
      placeRegions?: Array<{ regionId?: string; region?: { id: string } | null }>;
    }) => {
      const fromIds = parent.regionIds && parent.regionIds.length > 0 ? parent.regionIds : null;
      const fromRegions =
        parent.regions && parent.regions.length > 0 ? parent.regions.map((row) => row.id) : null;
      const fromLinks = (parent.placeRegions ?? [])
        .map((link) => link.region?.id ?? link.regionId)
        .filter((id): id is string => Boolean(id));
      const ids = fromIds ?? fromRegions ?? (fromLinks.length > 0 ? fromLinks : parent.regionId ? [parent.regionId] : []);
      return orderByPrimary(
        ids.map((id) => ({ id })),
        parent.regionId,
      ).map((row) => row.id);
    },
  },
  CatalogVisitLink: {
    candidates: (parent: { candidates?: unknown }) => parseVisitLinkCandidates(parent.candidates),
  },
  CatalogRoute: {
    observationCount: (parent: { observationCount?: number }) => parent.observationCount ?? 0,
    usableCount: (parent: { usableCount?: number }) => parent.usableCount ?? 0,
    estimateMode: (parent: { estimateMode?: string | null }) => parent.estimateMode ?? 'AUTO',
    bufferMinutes: (parent: { bufferMinutes?: number | null }) => parent.bufferMinutes ?? 0,
  },
  CatalogRouteObservation: {
    path: (parent: { path?: unknown }) => parseObservationPath(parent.path),
    manualIncludeOverride: (parent: { manualIncludeOverride?: boolean | null }) =>
      parent.manualIncludeOverride ?? false,
  },
};

function parseObservationPath(value: unknown): Array<{ lat: number; lng: number; at: string }> {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as { lat?: unknown; lng?: unknown; at?: unknown };
    if (typeof row.lat !== 'number' || typeof row.lng !== 'number') return [];
    return [{ lat: row.lat, lng: row.lng, at: typeof row.at === 'string' ? row.at : new Date().toISOString() }];
  });
}

function parseVisitLinkCandidates(value: unknown): Array<{ placeId: string; name: string; code: string; distanceM: number }> {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as { placeId?: unknown; name?: unknown; code?: unknown; distanceM?: unknown };
    if (typeof row.placeId !== 'string' || typeof row.name !== 'string') return [];
    return [
      {
        placeId: row.placeId,
        name: row.name,
        code: typeof row.code === 'string' ? row.code : '',
        distanceM: typeof row.distanceM === 'number' ? row.distanceM : 0,
      },
    ];
  });
}


// Existing endpoints cannot bypass request IDs, current-version guards, permissions or audit.
const unifiedCatalogMutations = new Set(['prepareCatalogCommand','executeCatalogCommand','runCatalogJob','retryCatalogJob','runCatalogAdoptionJob']);
for (const name of Object.keys(catalogResolver.Mutation)) {
  if (!unifiedCatalogMutations.has(name)) (catalogResolver.Mutation as Record<string, unknown>)[name] = () => {
    throw new DomainError('LEGACY_WRITE_DISABLED', '이전 저장 경로는 보호를 위해 중지했습니다. 각 자료의 전용 편집 화면에서 변경해주세요.');
  };
}
