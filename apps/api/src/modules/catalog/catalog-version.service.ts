import {inspectStoredBlockMovements} from '@tour/validation';
import {blockTimeSchema,inspectBlockGroups,inspectBlockResources,blockOperationContextsFromNodes,resourceChecksBlocking} from '@tour/validation';
import {assertElementReady} from './catalog-element-values';
import { createHash } from 'node:crypto';
import type { CatalogContentSource, CatalogSourceKind, Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { DomainError, createValidationError } from '../../lib/errors';

const kindSchema = z.enum(['REGION', 'PLACE', 'ROUTE', 'ELEMENT', 'BLOCK', 'JOURNEY']);
const identitySchema = z.object({ kind: kindSchema, entityId: z.string().min(1).max(191) }).strict();
const reasonSchema = z.string().trim().min(1).max(500);
const captureSchema = identitySchema.extend({
  expectedVersionNumber: z.number().int().positive().nullable().default(null),
  reason: reasonSchema,
}).strict();
const lifecycleSchema = identitySchema.extend({
  expectedRevision: z.number().int().positive(),
  usageStatus: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  draftCompleteness: z.enum(['INCOMPLETE', 'READY']).optional(),
  temporaryApproval: z.enum(['UNREVIEWED', 'TEMPORARILY_APPROVED']).optional(),
  reason: reasonSchema,
}).strict().refine(input => input.usageStatus !== undefined || input.draftCompleteness !== undefined
  || input.temporaryApproval !== undefined, '변경할 상태가 필요합니다.');
export type CaptureCatalogSourceInput = z.infer<typeof captureSchema>;
export type CatalogSourceLifecycleInput = z.infer<typeof lifecycleSchema>;

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw createValidationError('원본 버전 입력이 올바르지 않습니다.', result.error);
  return result.data;
}

// Canonical object keys prevent ordering alone from creating a content revision.
export function canonical(value: unknown): Prisma.InputJsonValue {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(item => canonical(item));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value)
    .filter(([, item]) => item !== undefined).sort(([a], [b]) => a.localeCompare(b))
    .map(([key, item]) => [key, item === null ? null : canonical(item)]));
  return value as string | number | boolean;
}
export function hash(content: Prisma.InputJsonValue) {
  return createHash('sha256').update(JSON.stringify(content)).digest('hex');
}
function state(source: CatalogContentSource) {
  return {
    currentVersionNumber: source.currentVersionNumber,
    usageStatus: source.usageStatus,
    draftCompleteness: source.draftCompleteness,
    temporaryApproval: source.temporaryApproval,
    revision: source.revision,
  };
}

/** P02.1 opt-in storage. Legacy mutation/read cutover is tracked in P02.7/P02.8. */
export class CatalogVersionService {
  constructor(private readonly prisma: PrismaClient | Prisma.TransactionClient) {}

  private async atomic<T>(operation: (service: CatalogVersionService) => Promise<T>): Promise<T> {
    const run = async (tx: Prisma.TransactionClient) => {
      await tx.catalogWriteState.update({ where: { key: 'catalog' }, data: { value: { increment: 0 } } });
      return operation(new CatalogVersionService(tx));
    };
    if (!('$transaction' in this.prisma)) return run(this.prisma);
    return this.prisma.$transaction(run, { isolationLevel: 'ReadCommitted', maxWait: 10000, timeout: 15000 });
  }

  private async snapshot(kind: CatalogSourceKind, id: string) {
    const where = { id };
    const row = await (async () => {
      switch (kind) {
        case 'REGION': return this.prisma.catalogRegion.findUnique({ where });
        case 'PLACE': return this.prisma.catalogPlace.findUnique({ where,
          include: { placeRegions: { select: { regionId: true }, orderBy: { regionId: 'asc' } } } });
        case 'ROUTE': return this.prisma.catalogRoute.findUnique({ where });
        case 'ELEMENT': return this.prisma.catalogElement.findUnique({ where, include: {
          setItems: { select: { id: true, memberElementId: true, orderIndex: true }, orderBy: { orderIndex: 'asc' } },
        } });
        case 'BLOCK': return this.prisma.catalogBlock.findUnique({ where, include: {
          setItems: { select: { id: true, memberBlockId: true, orderIndex: true }, orderBy: { orderIndex: 'asc' } },
          placements: { select: { id: true, elementId: true, dayIndex: true, orderIndex: true, startLabel: true },
            orderBy: [{ dayIndex: 'asc' }, { orderIndex: 'asc' }] },
        } });
        case 'JOURNEY': return this.prisma.catalogJourney.findUnique({ where, include: {
          placements: { select: { id: true, blockId: true, orderIndex: true, dayOffset: true }, orderBy: { orderIndex: 'asc' } },
        } });
      }
    })();
    if (!row) throw new DomainError('NOT_FOUND', '버전을 기록할 원본을 찾을 수 없습니다.');
    // Lifecycle and mutable counters are not content. Related rows retain IDs only;
    // child version pinning is deliberately introduced by P02.2/P02.3.
    const omitted = new Set(['status', 'createdAt', 'updatedAt', 'version', 'lifecycleStatus', 'usageCount',
      'valueStatusText', 'calcStatusText', 'sortOrder']);
    const content = canonical(Object.fromEntries(Object.entries(row).filter(([key]) => !omitted.has(key))));
    return { content, contentHash: hash(content), sourceUpdatedAt: row.updatedAt, usageStatus: row.status };
  }

  async getSource(kind: CatalogSourceKind, entityId: string) {
    const identity = parse(identitySchema, { kind, entityId });
    const source = await this.prisma.catalogContentSource.findUnique({
      where: { kind_entityId: identity }, include: { currentVersion: true },
    });
    if (!source) return null;
    const current = await this.snapshot(kind, entityId);
    const legacyBaseMatchesCurrent = (source.currentVersion?.nativeContentHash ?? source.currentVersion?.contentHash) === current.contentHash;
    return { ...source, legacyBaseMatchesCurrent,
      legacyContentMatchesCurrent: source.currentVersion?.schemaVersion === 1 && legacyBaseMatchesCurrent };
  }

  getVersion(kind: CatalogSourceKind, entityId: string, number: number) {
    parse(identitySchema, { kind, entityId });
    parse(z.number().int().positive(), number);
    return this.prisma.catalogContentVersion.findUnique({
      where: { sourceKind_sourceEntityId_number: { sourceKind: kind, sourceEntityId: entityId, number } },
    });
  }

  async capture(input: CaptureCatalogSourceInput) {
    const data = parse(captureSchema, input);
    return this.atomic(async service => {
      const { kind, entityId } = data;
      const where = { kind_entityId: { kind, entityId } };
      let source = await service.prisma.catalogContentSource.findUnique({ where, include: { currentVersion: true } });
      if ((source?.currentVersionNumber ?? null) !== data.expectedVersionNumber) {
        throw new DomainError('CONFLICT', '현재 원본 버전이 바뀌었습니다. 다시 조회해주세요.');
      }
      if (source?.currentVersion && source.currentVersion.schemaVersion >= 2) {
        throw new DomainError('CONFLICT', '고정 배치를 가진 원본은 기존 상태 캡처로 덮어쓸 수 없습니다. 버전 편집 명령을 사용해주세요.');
      }
      const snapshot = await service.snapshot(kind, entityId);
      if (source?.currentVersion?.contentHash === snapshot.contentHash) return service.getSource(kind, entityId);
      const beforeState = source ? state(source) : {};
      const number = (source?.currentVersionNumber ?? 0) + 1;
      if (!source) {
        const refField = { REGION: 'regionId', PLACE: 'placeId', ROUTE: 'routeId', ELEMENT: 'elementId',
          BLOCK: 'blockId', JOURNEY: 'journeyId' }[kind];
        source = await service.prisma.catalogContentSource.create({ data: {
          kind, entityId, [refField]: entityId, usageStatus: snapshot.usageStatus,
        }, include: { currentVersion: true } });
      }
      await service.prisma.catalogContentVersion.create({ data: {
        sourceKind: kind, sourceEntityId: entityId, number, content: snapshot.content,
        contentHash: snapshot.contentHash, sourceUpdatedAt: snapshot.sourceUpdatedAt,
        origin: number === 1 ? 'CURRENT_STATE_BASELINE' : 'EXPLICIT_CHECKPOINT', reason: data.reason,
      } });
      const updated = await service.prisma.catalogContentSource.update({ where, data: {
        currentVersionNumber: number,
        draftCompleteness: 'INCOMPLETE', temporaryApproval: 'UNREVIEWED',
        ...(number > 1 ? { revision: { increment: 1 } } : {}),
      } });
      await service.prisma.catalogSourceLifecycleEvent.create({ data: {
        sourceKind: kind, sourceEntityId: entityId, versionNumber: number, revision: updated.revision,
        action: number === 1 ? 'BASELINE_CAPTURED' : 'CONTENT_CAPTURED', beforeState,
        afterState: state(updated), reason: data.reason,
      } });
      return service.getSource(kind, entityId);
    });
  }

  async updateLifecycle(input: CatalogSourceLifecycleInput) {
    const data = parse(lifecycleSchema, input);
    return this.atomic(async service => {
      const { kind, entityId } = data;
      const where = { kind_entityId: { kind, entityId } };
      const source = await service.prisma.catalogContentSource.findUnique({ where, include: { currentVersion: true } });
      if (!source?.currentVersion) throw new DomainError('NOT_FOUND', '기준 내용 버전을 먼저 기록해주세요.');
      if (source.revision !== data.expectedRevision) throw new DomainError('CONFLICT', '원본 상태가 변경되었습니다. 다시 조회해주세요.');
      const temporary=kind==='ELEMENT'?await service.prisma.catalogTemporaryElement.findUnique({where:{elementId:entityId}}):null;if(temporary&&temporary.status!=='APPROVED'&&(data.usageStatus==='ACTIVE'||data.draftCompleteness==='READY'||data.temporaryApproval==='TEMPORARILY_APPROVED'))throw new DomainError('REVIEW_REQUIRED','임시 요소는 제출본 검토·승인에서 정규 전환해주세요.');
      const next = {
        usageStatus: data.usageStatus ?? source.usageStatus,
        draftCompleteness: data.draftCompleteness ?? source.draftCompleteness,
        temporaryApproval: data.temporaryApproval ?? source.temporaryApproval,
      };
      if(kind==='BLOCK'&&(data.draftCompleteness==='READY'||data.temporaryApproval==='TEMPORARILY_APPROVED'||data.usageStatus==='ACTIVE')){const time=blockTimeSchema.safeParse((source.currentVersion.content as Record<string,unknown>).blockTime);if(time.success&&time.data.resources){const {CatalogPinnedService}=await import('./catalog-pinned.service');const tree=await new CatalogPinnedService(service.prisma).resolve('BLOCK',entityId,source.currentVersion.number);if(resourceChecksBlocking(inspectBlockResources(time.data,blockOperationContextsFromNodes(time.data,tree.nodes)),true).length)throw new DomainError('REVIEW_REQUIRED','자원·정원·이동·운영조건의 충돌과 미확인을 검토해주세요.');}if(time.success&&inspectStoredBlockMovements(time.data).length)throw new DomainError('REVIEW_REQUIRED','연결 이동과 선후 시각·위치를 검토해주세요.');let concurrency:Array<{executionIds:string[];memberIds:string[]}>=[];if(time.success&&time.data.analysis?.relations.links.length){const {blockAnalysis}=await import('./catalog-block-analysis.service');const {pinnedPlacementInput}=await import('./catalog-pinned.service');const rows=await service.prisma.catalogVersionPlacement.findMany({where:{ownerKind:'BLOCK',ownerEntityId:entityId,parentVersionNumber:source.currentVersion.number},include:{fields:true},orderBy:{orderIndex:'asc'}});concurrency=(await blockAnalysis(service.prisma,{entityId,expectedVersionNumber:source.currentVersion.number,definition:time.data,placements:pinnedPlacementInput(rows).map(p=>({...p,clientKey:p.placementId!}))})).permittedOverlaps;}if(time.success&&inspectBlockGroups(time.data,concurrency).length)throw new DomainError('REVIEW_REQUIRED','조 참여·경계·합류 위치 검토를 마친 뒤 사용 준비해주세요.');}
      if(kind==='ELEMENT'&&data.usageStatus==='ACTIVE'&&next.draftCompleteness!=='READY')throw new DomainError('VALIDATION_FAILED','사용 준비 완료로 검증한 뒤 사용 중으로 전환해주세요.');
      if(kind==='ELEMENT'&&(data.draftCompleteness==='READY'||data.temporaryApproval==='TEMPORARILY_APPROVED'||data.usageStatus==='ACTIVE'))await assertElementReady(service.prisma,entityId,source.currentVersion.number,source.currentVersion.content as Record<string,unknown>);
      if (next.temporaryApproval === 'TEMPORARILY_APPROVED') {
        if (next.draftCompleteness !== 'READY') throw new DomainError('VALIDATION_FAILED', '초안 완료 상태에서만 임시 승인할 수 있습니다.');
        if ((await service.snapshot(kind, entityId)).contentHash !== (source.currentVersion.nativeContentHash ?? source.currentVersion.contentHash)) {
          throw new DomainError('CONFLICT', '현재 내용이 기록된 버전과 다릅니다. 내용 버전을 먼저 기록해주세요.');
        }
      }
      if (next.usageStatus === source.usageStatus && next.draftCompleteness === source.draftCompleteness
        && next.temporaryApproval === source.temporaryApproval) return service.getSource(kind, entityId);
      const updated = await service.prisma.catalogContentSource.update({ where, data: { ...next, revision: { increment: 1 } } });
      await service.prisma.catalogSourceLifecycleEvent.create({ data: {
        sourceKind: kind, sourceEntityId: entityId, versionNumber: source.currentVersion.number,
        revision: updated.revision, action: 'LIFECYCLE_CHANGED', beforeState: state(source),
        afterState: state(updated), reason: data.reason,
      } });
      return service.getSource(kind, entityId);
    });
  }
}
