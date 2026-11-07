import {z} from 'zod';

export const executionListFilters=['ALL','COMPLETED','UNABLE','UNCONFIRMED','TIME','DELAY','OUTCOMES'] as const;
const date=z.string().date();
export const catalogPerformanceInput=z.object({
 entityId:z.string().min(1).max(191),
 version:z.number().int().positive().optional(),
 from:date.optional(),
 to:date.optional(),
 zone:z.enum(['Asia/Ulaanbaatar','Asia/Hovd','Asia/Seoul','UTC']).default('Asia/Ulaanbaatar'),
 executionType:z.string().trim().min(1).max(50).optional(),
 placeId:z.string().trim().min(1).max(191).optional(),
 participation:z.enum(['ALL','ASSIGNED','NON_PARTICIPANTS','UNKNOWN']).default('ALL'),
 evidenceSource:z.enum(['ALL','PLAN','OUTCOME']).default('ALL'),
 executionList:z.enum(executionListFilters).default('ALL'),
 executionPage:z.number().int().min(1).max(100000).default(1),
 page:z.number().int().min(1).max(1000).default(1),
}).strict().refine(v=>!v.from||!v.to||v.from<=v.to,{path:['to'],message:'종료일은 시작일 이후로 입력해주세요.'});

export const performanceStatusLabels={
 VALUE:'확인된 값', ZERO:'실제 0', MISSING_DATA:'자료 없음',
 FILTER_EMPTY:'필터 결과 없음', UNINTEGRATED:'미연동', FAILED:'조회 실패',
} as const;

export type CatalogPerformanceMetric=
 | {state:'VALUE'|'ZERO';count:number;message:string}
 | {state:'MISSING_DATA'|'FILTER_EMPTY'|'UNINTEGRATED'|'FAILED';count:null;message:string};
export type CatalogPerformanceInput=z.input<typeof catalogPerformanceInput>;

export type CatalogExecutionStatus='COMPLETED'|'UNABLE'|'PLANNED_NON_PARTICIPATION'|'PARTIAL'|'IN_PROGRESS'|'REMOVED'|'SUBSTITUTED'|'MISSING'|'UPCOMING'|'AWAITING_SOURCE'|'PLAN_END_UNKNOWN'|'REVIEW';

export interface CatalogExecutionStop {
 segmentId:string; revision:number; stopId:string; start:string; end:string; reason:string;
}

export interface CatalogExecutionRow {
 useId:string; revision:number; executionId:string; placementPath:string[]; elementVersion:number|null; useName:string;
 type:string|null; places:Array<{id:string;name:string;version:number}>;
 plannedStart:string; plannedEnd:string|null; plannedMinutes:number|null; plannedParticipants:number|null;
 plannedNonParticipants:number;
 status:CatalogExecutionStatus;
 actual:{start:string|null;end:string|null;minutes:number|null;participants:number;reason:string|null}|null;
 timeSample:boolean; outcomeSample:boolean; durationDelta:number|null; startDelta:number|null;
 visitEvidence:boolean;
}

export interface CatalogExecutionPerformance {
 planState:'VALUE'|'MISSING_DATA'|'FILTER_EMPTY'|'FAILED';
 sourceState:'VALUE'|'MISSING_DATA'|'UNINTEGRATED';
 planned:number; plansWithNonParticipants:number;
 statuses:Record<CatalogExecutionStatus,number>;
 options:{types:string[];places:Array<{id:string;name:string}>};
 records:{rows:CatalogExecutionRow[];total:number;page:number;pages:number};
 exclusions:Record<'unconfirmedPlan'|'reviewOrDraft'|'duplicateRecords'|'invalidLink'|'visitOnlyRecords'|'invalidParticipantScope'|'conflictingOutcome'|'missingTime',number>;
 participantExecutions:number; participantSamples:number;
 outcomeSamples:number; timeSamples:number; startSamples:number;
 actualAverage:number|null; plannedAverage:number|null;
 overruns:number|null; lateStarts:number|null; unable:number|null;
}

export interface CatalogPerformanceReport {
 target:{id:string;name:string;currentVersion:number|null;versions:number[]};
 asOf:string;
 baseline:{version:number;minutes:number}|null;
 execution:CatalogExecutionPerformance;
 usage:{
  metric:CatalogPerformanceMetric;page:number;pages:number;
  rows:Array<{id:string;name:string;createdAt:string;revision:number;matchingRevisions:number;placements:number}>;
 };
 documents:{
  metric:CatalogPerformanceMetric;unlinked:number;unchecked:number;
  rows:Array<{id:string;number:string|null;version:number;publishedAt:string|null}>;
 };
 linkedEvidence:{
  estimates:Array<{id:string;version:number;documentId:string;documentVersion:number}>;
  contracts:Array<{id:string;documentNumber:string;estimateId:string}>;
  field:{state:'VALUE'|'MISSING_DATA'|'FAILED';stops:Record<string,CatalogExecutionStop[]>};
 };
 external:Record<'estimate'|'contract'|'departure'|'satisfaction'|'actualDuration'|'delay'|'unable',CatalogPerformanceMetric>;
}
