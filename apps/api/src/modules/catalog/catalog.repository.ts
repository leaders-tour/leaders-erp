import type { Prisma, PrismaClient } from '@prisma/client';
import { DomainError } from '../../lib/errors';
import type {
  CatalogBlockCreateInput,
  CatalogBlockPlacementInput,
  CatalogBlockUpdateInput,
  CatalogElementCreateInput,
  CatalogElementSetItemInput,
  CatalogElementUpdateInput,
  CatalogJourneyCreateInput,
  CatalogJourneyPlacementInput,
  CatalogJourneyUpdateInput,
  CatalogPlaceBatchUpdateInput,
  CatalogPlaceCreateInput,
  CatalogPlaceUpdateInput,
  CatalogRegionCreateInput,
  CatalogRegionUpdateInput,
  CatalogRouteCreateInput,
  CatalogRouteUpdateInput,
} from '@tour/validation';

type PrismaLike = PrismaClient | Prisma.TransactionClient;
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
type CatalogVisitLinkStatus = 'AUTO' | 'REVIEW' | 'UNLINKED' | 'MANUAL';
type CatalogVisitLinkReviewReason = 'OVERLAP' | 'NONE' | 'EVIDENCE_MISSING';

export interface CatalogVisitLinkCandidateRecord {
  placeId: string;
  name: string;
  code: string;
  distanceM: number;
}

export interface CatalogVisitLinkWriteData {
  visitId: string;
  projectId: string;
  latitude: number;
  longitude: number;
  startedAt: Date;
  endedAt: Date;
  durationMs: number;
  description: string | null;
  visitRegion: string | null;
  placeId: string | null;
  status: CatalogVisitLinkStatus;
  distanceM: number | null;
  reviewReason: CatalogVisitLinkReviewReason | null;
  candidates: CatalogVisitLinkCandidateRecord[];
  analyzedAt: Date;
}

function canLinkAccommodation(placeType: CatalogPlaceType): boolean {
  return placeType === 'LODGING' || placeType === 'RESTAURANT';
}


const placeInclude = {
  region: true,
  placeRegions: { include: { region: true }, orderBy: { regionId: 'asc' as const } },
  parentPlace: true,
  accommodation: { select: { id: true, name: true, region: true, destination: true } },
} as const;

function uniqueIds(ids: readonly (string | null | undefined)[]): string[] {
  return [...new Set(ids.filter((id): id is string => Boolean(id)))];
}

function placeRegionWrites(regionIds: string[]) {
  return {
    deleteMany: {},
    ...(regionIds.length > 0 ? { create: regionIds.map((regionId) => ({ regionId })) } : {}),
  };
}

const visitLinkInclude = {
  place: { include: placeInclude },
} as const;

const observationInclude = {
  fromPlace: true,
  toPlace: true,
  route: true,
} as const;

type CatalogRouteObservationStatus = 'AUTO' | 'HOLD';
type CatalogRouteObservationHoldReason = 'GAP' | 'JUMP' | 'NO_PATH' | 'TIME_ORDER';

export interface CatalogRouteObservationWriteData {
  fromVisitLinkId: string;
  toVisitLinkId: string;
  projectId: string;
  fromPlaceId: string;
  toPlaceId: string;
  routeId: string | null;
  departedAt: Date;
  arrivedAt: Date;
  elapsedMs: number;
  distanceKm: number | null;
  maxGapMinutes: number;
  includeDistance: boolean;
  includeElapsed: boolean;
  manualIncludeOverride: boolean;
  status: CatalogRouteObservationStatus;
  holdReason: CatalogRouteObservationHoldReason | null;
  path: Array<{ lat: number; lng: number; at: string }>;
  analyzedAt: Date;
}

const elementInclude = {
  defaultPlace: true,
  setItems: {
    include: { memberElement: true },
    orderBy: { orderIndex: 'asc' as const },
  },
};

const blockInclude = {
  setItems: {
    include: { memberBlock: true },
    orderBy: { orderIndex: 'asc' as const },
  },
  placements: {
    include: { element: true },
    orderBy: [{ dayIndex: 'asc' as const }, { orderIndex: 'asc' as const }],
  },
};

const journeyInclude = {
  placements: {
    include: { block: true },
    orderBy: { orderIndex: 'asc' as const },
  },
};

export class CatalogRepository {
  constructor(private readonly prisma: PrismaLike) {}

  async lockWrites() {
    // UPDATE locks this existing row until the surrounding transaction ends.
    await this.prisma.catalogWriteState.update({ where: { key: 'catalog' }, data: { value: { increment: 0 } } });
  }

  private async nextCode(prefix: string) {
    const counter = await this.prisma.catalogWriteState.update({
      where: { key: prefix }, data: { value: { increment: 1 } },
    });
    return `${prefix}-${String(counter.value).padStart(3, '0')}`;
  }

  listRegions(status?: CatalogUsageStatus) {
    return this.prisma.catalogRegion.findMany({
      where: status ? { status } : undefined,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  listPlaces(status?: CatalogUsageStatus, placeType?: CatalogPlaceType) {
    return this.prisma.catalogPlace.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(placeType ? { placeType } : {}),
      },
      include: placeInclude,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  listRoutes(status?: CatalogUsageStatus) {
    return this.prisma.catalogRoute.findMany({
      where: status ? { status } : undefined,
      include: { region: true, fromPlace: true, toPlace: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  getRoute(id: string) {
    return this.prisma.catalogRoute.findUnique({
      where: { id },
      include: { region: true, fromPlace: true, toPlace: true },
    });
  }

  listElements(status?: CatalogUsageStatus) {
    return this.prisma.catalogElement.findMany({
      where: status ? { status } : undefined,
      include: elementInclude,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  listBlocks(status?: CatalogUsageStatus) {
    return this.prisma.catalogBlock.findMany({
      where: status ? { status } : undefined,
      include: blockInclude,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  listJourneys(status?: CatalogUsageStatus) {
    return this.prisma.catalogJourney.findMany({
      where: status ? { status } : undefined,
      include: journeyInclude,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
  }

  listChangeLogs(targetType?: string, targetId?: string) {
    return this.prisma.catalogChangeLog.findMany({
      where: {
        ...(targetType ? { targetType } : {}),
        ...(targetId ? { targetId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async createRegion(data: CatalogRegionCreateInput) {
    const count = await this.prisma.catalogRegion.count();
    return this.prisma.catalogRegion.create({
      data: {
        code: await this.nextCode('RG'),
        name: data.name,
        country: data.country ?? '몽골',
        description: data.description ?? null,
        status: data.status ?? 'ACTIVE',
        sortOrder: count + 100,
      },
    });
  }

  updateRegion(id: string, data: CatalogRegionUpdateInput) {
    return this.prisma.catalogRegion.update({
      where: { id },
      data: {
        ...(data.name != null ? { name: data.name } : {}),
        ...(data.country != null ? { country: data.country } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.status != null ? { status: data.status } : {}),
      },
    });
  }

  getPlace(id: string) {
    return this.prisma.catalogPlace.findUnique({ where: { id }, include: placeInclude });
  }

  async validatePlaceParent(id: string | null, parentId: string | null | undefined) {
    const visited = new Set<string>(id ? [id] : []);
    let current = parentId;
    while (current) {
      if (visited.has(current)) throw new DomainError('VALIDATION_FAILED', '장소 부모에 순환 참조를 만들 수 없습니다.');
      visited.add(current);
      const parent = await this.prisma.catalogPlace.findUnique({ where: { id: current }, select: { parentPlaceId: true } });
      if (!parent) throw new DomainError('NOT_FOUND', '부모 장소를 찾을 수 없습니다.');
      current = parent.parentPlaceId;
    }
  }

  async validateBlockDays(id: string, dayCount: number) {
    if (dayCount < 1 || dayCount > 30) throw new DomainError('VALIDATION_FAILED', '블록은 1~30일이어야 합니다.');
    const outside = await this.prisma.catalogBlockPlacement.findFirst({ where: { blockId: id, dayIndex: { gt: dayCount } } });
    if (outside) throw new DomainError('VALIDATION_FAILED', '기존 배치가 변경할 블록 일수 밖에 있습니다.');
    const usages = await this.prisma.catalogJourneyPlacement.findMany({ where: { blockId: id }, include: { journey: true } });
    if (usages.some(row => row.dayOffset + dayCount > row.journey.dayCount)) {
      throw new DomainError('VALIDATION_FAILED', '블록 일수 변경으로 기존 여정 범위를 벗어납니다.');
    }
  }

  async createPlace(data: CatalogPlaceCreateInput) {
    const count = await this.prisma.catalogPlace.count();
    const regionIds = uniqueIds(data.regionIds ?? (data.regionId ? [data.regionId] : []));
    return this.prisma.catalogPlace.create({
      data: {
        code: await this.nextCode('PL'),
        name: data.name,
        placeType: data.placeType,
        otherTypeLabel: data.placeType === 'OTHER' ? (data.otherTypeLabel ?? null) : null,
        country: data.country ?? '몽골',
        regionId: regionIds[0] ?? null,
        placeRegions: regionIds.length > 0 ? { create: regionIds.map((regionId) => ({ regionId })) } : undefined,
        parentPlaceId: data.parentPlaceId ?? null,
        latitude: data.latitude ?? null,
        longitude: data.longitude ?? null,
        displayName: data.displayName ?? null,
        internalNote: data.internalNote ?? null,
        accommodationId: canLinkAccommodation(data.placeType) ? (data.accommodationId ?? null) : null,
        visitJudgmentType: data.visitJudgmentType ?? null,
        visitRadiusM: data.visitRadiusM ?? null,
        visitMinStayMinutes: data.visitJudgmentType === 'PASS' ? null : (data.visitMinStayMinutes ?? null),
        status: data.status ?? 'ACTIVE',
        sortOrder: count + 100,
      },
      include: placeInclude,
    });
  }

  updatePlace(id: string, data: CatalogPlaceUpdateInput) {
    const regionIds = data.regionIds ? uniqueIds(data.regionIds) : data.regionId !== undefined ? uniqueIds([data.regionId]) : null;
    return this.prisma.catalogPlace.update({
      where: { id },
      data: {
        ...(data.name != null ? { name: data.name } : {}),
        ...(data.placeType != null ? { placeType: data.placeType } : {}),
        ...(data.placeType != null && data.placeType !== 'OTHER'
          ? { otherTypeLabel: null }
          : data.otherTypeLabel !== undefined
            ? { otherTypeLabel: data.otherTypeLabel }
            : {}),
        ...(data.country != null ? { country: data.country } : {}),
        ...(regionIds
          ? { regionId: regionIds[0] ?? null, placeRegions: placeRegionWrites(regionIds) }
          : {}),
        ...(data.parentPlaceId !== undefined ? { parentPlaceId: data.parentPlaceId } : {}),
        ...(data.latitude !== undefined ? { latitude: data.latitude } : {}),
        ...(data.longitude !== undefined ? { longitude: data.longitude } : {}),
        ...(data.displayName !== undefined ? { displayName: data.displayName } : {}),
        ...(data.internalNote !== undefined ? { internalNote: data.internalNote } : {}),
        ...(data.placeType != null && !canLinkAccommodation(data.placeType)
          ? { accommodationId: null }
          : data.accommodationId !== undefined
            ? { accommodationId: data.accommodationId }
            : {}),
        ...(data.visitJudgmentType !== undefined ? { visitJudgmentType: data.visitJudgmentType } : {}),
        ...(data.visitRadiusM !== undefined ? { visitRadiusM: data.visitRadiusM } : {}),
        ...(data.visitJudgmentType === 'PASS'
          ? { visitMinStayMinutes: null }
          : data.visitMinStayMinutes !== undefined
            ? { visitMinStayMinutes: data.visitMinStayMinutes }
            : {}),
        ...(data.status != null ? { status: data.status } : {}),
      },
      include: placeInclude,
    });
  }

  async createRoute(data: CatalogRouteCreateInput) {
    const count = await this.prisma.catalogRoute.count();
    return this.prisma.catalogRoute.create({
      data: {
        code: await this.nextCode('RT'),
        name: data.name,
        fromPlaceId: data.fromPlaceId,
        toPlaceId: data.toPlaceId,
        regionId: data.regionId ?? null,
        averageDistanceKm: data.averageDistanceKm ?? null,
        averageTravelHours: data.averageTravelHours ?? null,
        estimateMode: data.estimateMode ?? 'AUTO',
        bufferMinutes: data.bufferMinutes ?? 0,
        status: data.status ?? 'ACTIVE',
        sortOrder: count + 100,
      },
      include: { region: true, fromPlace: true, toPlace: true },
    });
  }

  async updateRoute(id: string, data: CatalogRouteUpdateInput) {
    const existing = await this.getRoute(id);
    if (existing && ((data.fromPlaceId !== undefined && data.fromPlaceId !== existing.fromPlaceId)
      || (data.toPlaceId !== undefined && data.toPlaceId !== existing.toPlaceId))) {
      if (await this.prisma.catalogRouteObservation.count({ where: { routeId: id } })) {
        throw new DomainError('VALIDATION_FAILED', '관측이 있는 경로의 출발·도착은 변경할 수 없습니다. 새 경로를 생성해주세요.');
      }
    }
    return this.prisma.catalogRoute.update({
      where: { id },
      data: {
        ...(data.name != null ? { name: data.name } : {}),
        ...(data.fromPlaceId != null ? { fromPlaceId: data.fromPlaceId } : {}),
        ...(data.toPlaceId != null ? { toPlaceId: data.toPlaceId } : {}),
        ...(data.regionId !== undefined ? { regionId: data.regionId } : {}),
        ...(data.averageDistanceKm !== undefined ? { averageDistanceKm: data.averageDistanceKm } : {}),
        ...(data.averageTravelHours !== undefined ? { averageTravelHours: data.averageTravelHours } : {}),
        ...(data.estimateMode != null ? { estimateMode: data.estimateMode } : {}),
        ...(data.bufferMinutes != null ? { bufferMinutes: data.bufferMinutes } : {}),
        ...(data.status != null ? { status: data.status } : {}),
      },
      include: { region: true, fromPlace: true, toPlace: true },
    });
  }

  async createElement(data: CatalogElementCreateInput) {
    const count = await this.prisma.catalogElement.count();
    const composition = data.composition ?? 'SINGLE';
    return this.prisma.catalogElement.create({
      data: {
        code: await this.nextCode(composition === 'SET' ? 'ES' : 'EL'),
        name: data.name,
        kind: data.kind,
        composition,
        customerText: data.customerText ?? null,
        durationText: data.durationText ?? null,
        costRuleText: data.costRuleText ?? null,
        defaultPlaceId: data.defaultPlaceId ?? null,
        lifecycleStatus: data.lifecycleStatus ?? 'ACTIVE',
        status: data.status ?? 'ACTIVE',
        valueStatusText: '설정 중',
        sortOrder: count + 100,
      },
      include: elementInclude,
    });
  }

  getElement(id: string) {
    return this.prisma.catalogElement.findUnique({ where: { id }, include: elementInclude });
  }

  listElementSetItems() {
    return this.prisma.catalogElementItem.findMany({
      select: { setElementId: true, memberElementId: true },
    });
  }

  updateElement(id: string, data: CatalogElementUpdateInput) {
    return this.prisma.catalogElement.update({
      where: { id },
      data: {
        ...(data.name != null ? { name: data.name } : {}),
        ...(data.kind != null ? { kind: data.kind } : {}),
        ...(data.composition != null ? { composition: data.composition } : {}),
        ...(data.customerText !== undefined ? { customerText: data.customerText } : {}),
        ...(data.durationText !== undefined ? { durationText: data.durationText } : {}),
        ...(data.costRuleText !== undefined ? { costRuleText: data.costRuleText } : {}),
        ...(data.defaultPlaceId !== undefined ? { defaultPlaceId: data.defaultPlaceId } : {}),
        ...(data.status != null ? { status: data.status } : {}),
        version: { increment: 1 },
      },
      include: elementInclude,
    });
  }

  async addElementSetItem(data: CatalogElementSetItemInput) {
    const last = await this.prisma.catalogElementItem.findFirst({
      where: { setElementId: data.setElementId },
      orderBy: { orderIndex: 'desc' },
    });
    await this.prisma.catalogElement.update({
      where: { id: data.setElementId },
      data: { composition: 'SET', version: { increment: 1 } },
    });
    await this.prisma.catalogElementItem.create({
      data: {
        setElementId: data.setElementId,
        memberElementId: data.memberElementId,
        orderIndex: (last?.orderIndex ?? -1) + 1,
      },
    });
    return this.getElement(data.setElementId);
  }

  async removeElementSetItem(id: string) {
    const item = await this.prisma.catalogElementItem.findUnique({ where: { id } });
    if (!item) return null;
    await this.prisma.catalogElementItem.delete({ where: { id } });
    await this.prisma.catalogElement.update({
      where: { id: item.setElementId },
      data: { version: { increment: 1 } },
    });
    return this.getElement(item.setElementId);
  }

  async createBlock(data: CatalogBlockCreateInput) {
    const count = await this.prisma.catalogBlock.count();
    const dayCount = data.dayCount ?? 1;
    return this.prisma.catalogBlock.create({
      data: {
        code: await this.nextCode('BL'),
        name: data.name,
        shape: 'DAY',
        dayCount,
        fromLabel: data.fromLabel ?? null,
        toLabel: data.toLabel ?? null,
        status: data.status ?? 'ACTIVE',
        calcStatusText: '계산 대기',
        sortOrder: count + 100,
      },
      include: blockInclude,
    });
  }

  getBlock(id: string) {
    return this.prisma.catalogBlock.findUnique({ where: { id }, include: blockInclude });
  }

  async updateBlock(id: string, data: CatalogBlockUpdateInput) {
    if (data.dayCount !== undefined) await this.validateBlockDays(id, data.dayCount);
    return this.prisma.catalogBlock.update({
      where: { id },
      data: {
        ...(data.name != null ? { name: data.name } : {}),
        ...(data.dayCount != null ? { dayCount: data.dayCount } : {}),
        ...(data.fromLabel !== undefined ? { fromLabel: data.fromLabel } : {}),
        ...(data.toLabel !== undefined ? { toLabel: data.toLabel } : {}),
        ...(data.status != null ? { status: data.status } : {}),
        version: { increment: 1 },
      },
      include: blockInclude,
    });
  }

  async addBlockDay(id: string) {
    const block = await this.prisma.catalogBlock.findUnique({ where: { id } });
    if (!block) return null;
    await this.validateBlockDays(id, block.dayCount + 1);
    return this.prisma.catalogBlock.update({
      where: { id },
      data: { dayCount: block.dayCount + 1, version: { increment: 1 } },
      include: blockInclude,
    });
  }

  async addBlockPlacement(data: CatalogBlockPlacementInput) {
    const dayIndex = data.dayIndex ?? 1;
    const block = await this.getBlock(data.blockId);
    if (!block) throw new DomainError('NOT_FOUND', '블록을 찾을 수 없습니다.');
    if (dayIndex < 1 || dayIndex > block.dayCount) throw new DomainError('VALIDATION_FAILED', '배치 일차가 블록 범위를 벗어납니다.');
    const last = await this.prisma.catalogBlockPlacement.findFirst({
      where: { blockId: data.blockId, dayIndex },
      orderBy: { orderIndex: 'desc' },
    });
    await this.prisma.catalogBlockPlacement.create({
      data: {
        blockId: data.blockId,
        elementId: data.elementId,
        dayIndex,
        orderIndex: (last?.orderIndex ?? -1) + 1,
        startLabel: data.startLabel ?? null,
      },
    });
    await this.prisma.catalogBlock.update({
      where: { id: data.blockId },
      data: { version: { increment: 1 } },
    });
    return this.getBlock(data.blockId);
  }

  async removeBlockPlacement(id: string) {
    const row = await this.prisma.catalogBlockPlacement.findUnique({ where: { id } });
    if (!row) return null;
    await this.prisma.catalogBlockPlacement.delete({ where: { id } });
    await this.prisma.catalogBlock.update({
      where: { id: row.blockId },
      data: { version: { increment: 1 } },
    });
    return this.getBlock(row.blockId);
  }

  async createJourney(data: CatalogJourneyCreateInput) {
    const count = await this.prisma.catalogJourney.count();
    return this.prisma.catalogJourney.create({
      data: {
        code: await this.nextCode('JT'),
        name: data.name,
        nightCount: data.nightCount ?? 0,
        dayCount: data.dayCount ?? 1,
        status: data.status ?? 'ACTIVE',
        calcStatusText: '미정',
        sortOrder: count + 100,
      },
      include: journeyInclude,
    });
  }

  getJourney(id: string) {
    return this.prisma.catalogJourney.findUnique({ where: { id }, include: journeyInclude });
  }

  async updateJourney(id: string, data: CatalogJourneyUpdateInput) {
    if (data.dayCount !== undefined) {
      const existing = await this.getJourney(id);
      if (existing?.placements.some(row => row.dayOffset + row.block.dayCount > data.dayCount!)) {
        throw new DomainError('VALIDATION_FAILED', '기존 블록 배치가 변경할 여정 범위를 벗어납니다.');
      }
    }
    return this.prisma.catalogJourney.update({
      where: { id },
      data: {
        ...(data.name != null ? { name: data.name } : {}),
        ...(data.nightCount != null ? { nightCount: data.nightCount } : {}),
        ...(data.dayCount != null ? { dayCount: data.dayCount } : {}),
        ...(data.status != null ? { status: data.status } : {}),
        version: { increment: 1 },
      },
      include: journeyInclude,
    });
  }

  async addJourneyPlacement(data: CatalogJourneyPlacementInput) {
    const journey = await this.getJourney(data.journeyId);
    const block = await this.getBlock(data.blockId);
    if (!journey || !block) throw new DomainError('NOT_FOUND', '여정 또는 블록을 찾을 수 없습니다.');
    if ((data.dayOffset ?? 0) + block.dayCount > journey.dayCount) {
      throw new DomainError('VALIDATION_FAILED', '블록 배치가 여정 일수 범위를 벗어납니다.');
    }
    const last = await this.prisma.catalogJourneyPlacement.findFirst({
      where: { journeyId: data.journeyId },
      orderBy: { orderIndex: 'desc' },
    });
    await this.prisma.catalogJourneyPlacement.create({
      data: {
        journeyId: data.journeyId,
        blockId: data.blockId,
        orderIndex: (last?.orderIndex ?? -1) + 1,
        dayOffset: data.dayOffset ?? 0,
      },
    });
    await this.prisma.catalogJourney.update({
      where: { id: data.journeyId },
      data: { version: { increment: 1 } },
    });
    return this.getJourney(data.journeyId);
  }

  async removeJourneyPlacement(id: string) {
    const row = await this.prisma.catalogJourneyPlacement.findUnique({ where: { id } });
    if (!row) return null;
    await this.prisma.catalogJourneyPlacement.delete({ where: { id } });
    await this.prisma.catalogJourney.update({
      where: { id: row.journeyId },
      data: { version: { increment: 1 } },
    });
    return this.getJourney(row.journeyId);
  }

  async elementUsages(elementId: string) {
    const setParents = await this.prisma.catalogElementItem.findMany({
      where: { memberElementId: elementId },
      include: { setElement: true },
    });
    const blockParents = await this.prisma.catalogBlockPlacement.findMany({
      where: { elementId },
      include: { block: true },
    });
    return [
      ...setParents.map((row) => ({
        id: row.setElement.id,
        kind: 'ELEMENT_SET',
        name: row.setElement.name,
        code: row.setElement.code,
      })),
      ...blockParents.map((row) => ({
        id: row.block.id,
        kind: 'BLOCK',
        name: row.block.name,
        code: row.block.code,
      })),
    ];
  }

  async batchUpdatePlaces(input: CatalogPlaceBatchUpdateInput) {
    const results: Array<{ id: string | null; ok: boolean; message: string }> = [];
    for (const id of input.ids) {
      try {
        await this.prisma.catalogPlace.update({
          where: { id },
          data: {
            ...(input.status != null ? { status: input.status } : {}),
            ...(input.regionId !== undefined
              ? {
                  regionId: input.regionId,
                  placeRegions: placeRegionWrites(uniqueIds([input.regionId])),
                }
              : {}),
          },
        });
        results.push({ id, ok: true, message: '성공' });
      } catch (error) {
        results.push({ id, ok: false, message: error instanceof Error ? error.message : '실패' });
      }
    }
    return results;
  }

  async deletePlaces(ids: string[]) {
    // Keep the legacy mutation safe: FK cascades can destroy routes and visit links.
    // Permanent deletion remains disabled until a dedicated retention workflow exists.
    return [...new Set(ids)].map((id) => ({
      id,
      ok: false,
      message: '참조 자료 보호를 위해 영구 삭제할 수 없습니다. 사용 안 함으로 변경해주세요.',
    }));
  }

  writeLog(entry: { targetType: string; targetId: string; action: string; summary: string }) {
    return this.prisma.catalogChangeLog.create({
      data: { actorLabel: 'staff', ...entry },
    });
  }

  listVisitLinks(filter: {
    statuses?: CatalogVisitLinkStatus[];
    regionId?: string | null;
    projectId?: string | null;
    visitRegion?: string | null;
  }) {
    const statusFilter = filter.statuses && filter.statuses.length > 0 ? { status: { in: filter.statuses } } : {};
    const regionFilter =
      filter.regionId || filter.visitRegion
        ? {
            OR: [
              ...(filter.visitRegion ? [{ visitRegion: filter.visitRegion }] : []),
              ...(filter.regionId
                ? [
                    {
                      place: {
                        OR: [
                          { regionId: filter.regionId },
                          { placeRegions: { some: { regionId: filter.regionId } } },
                        ],
                      },
                    },
                  ]
                : []),
            ],
          }
        : {};
    return this.prisma.catalogVisitLink.findMany({
      where: {
        ...statusFilter,
        ...regionFilter,
        ...(filter.projectId ? { projectId: filter.projectId } : {}),
      },
      include: visitLinkInclude,
      orderBy: [{ startedAt: 'asc' }],
    });
  }

  getVisitLink(id: string) {
    return this.prisma.catalogVisitLink.findUnique({
      where: { id },
      include: visitLinkInclude,
    });
  }

  async listVisitLinksByVisitIds(visitIds: string[]) {
    if (visitIds.length === 0) return [];
    const rows: Array<{ visitId: string; status: CatalogVisitLinkStatus }> = [];
    for (let index = 0; index < visitIds.length; index += 500) {
      const chunk = visitIds.slice(index, index + 500);
      const found = await this.prisma.catalogVisitLink.findMany({
        where: { visitId: { in: chunk } },
        select: { visitId: true, status: true },
      });
      rows.push(...found);
    }
    return rows;
  }

  async invalidateProjectObservations(projectIds: string[]) {
    return this.prisma.catalogRouteObservation.updateMany({
      where: { projectId: { in: projectIds }, invalidatedAt: null },
      data: { invalidatedAt: new Date(), invalidationReason: 'VISIT_LINK_CHANGED' },
    });
  }

  async upsertVisitLink(data: CatalogVisitLinkWriteData) {
    const existing = await this.prisma.catalogVisitLink.findUnique({ where: { visitId: data.visitId } });
    if (existing?.status === 'MANUAL') return existing;
    if (!existing || existing.placeId !== data.placeId || existing.projectId !== data.projectId
      || existing.status !== data.status || existing.latitude !== data.latitude || existing.longitude !== data.longitude
      || existing.startedAt.getTime() !== data.startedAt.getTime() || existing.endedAt.getTime() !== data.endedAt.getTime()) {
      await this.invalidateProjectObservations([...new Set([data.projectId, ...(existing ? [existing.projectId] : [])])]);
    }
    const payload = {
      projectId: data.projectId,
      latitude: data.latitude,
      longitude: data.longitude,
      startedAt: data.startedAt,
      endedAt: data.endedAt,
      durationMs: data.durationMs,
      description: data.description,
      visitRegion: data.visitRegion,
      placeId: data.placeId,
      status: data.status,
      distanceM: data.distanceM,
      reviewReason: data.reviewReason,
      candidates: data.candidates as unknown as Prisma.InputJsonValue,
      analyzedAt: data.analyzedAt,
    };
    return this.prisma.catalogVisitLink.upsert({
      where: { visitId: data.visitId },
      create: { visitId: data.visitId, ...payload },
      update: payload,
      include: visitLinkInclude,
    });
  }

  async updateVisitLink(
    id: string,
    data: {
      placeId: string | null;
      status: CatalogVisitLinkStatus;
      distanceM: number | null;
      reviewReason: CatalogVisitLinkReviewReason | null;
    },
  ) {
    const existing = await this.prisma.catalogVisitLink.findUniqueOrThrow({ where: { id } });
    if (existing.placeId !== data.placeId || existing.status !== data.status) {
      await this.invalidateProjectObservations([existing.projectId]);
    }
    return this.prisma.catalogVisitLink.update({
      where: { id },
      data,
      include: visitLinkInclude,
    });
  }

  async listObservations(filter: { regionId?: string | null; projectId?: string | null; routeId?: string | null }) {
    const where = {
      ...(filter.projectId ? { projectId: filter.projectId } : {}),
      ...(filter.routeId ? { routeId: filter.routeId } : {}),
        ...(filter.regionId
          ? {
              OR: [
                { fromPlace: { regionId: filter.regionId } },
                { toPlace: { regionId: filter.regionId } },
                { fromPlace: { placeRegions: { some: { regionId: filter.regionId } } } },
                { toPlace: { placeRegions: { some: { regionId: filter.regionId } } } },
              ],
            }
          : {}),
    };
    const ordered = await this.prisma.catalogRouteObservation.findMany({
      where,
      select: { id: true },
      orderBy: [{ departedAt: 'asc' }],
    });
    if (ordered.length === 0) return [];
    const rows = await this.prisma.catalogRouteObservation.findMany({
      where: { id: { in: ordered.map((row) => row.id) } },
      include: observationInclude,
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return ordered.flatMap((row) => {
      const match = byId.get(row.id);
      return match ? [match] : [];
    });
  }

  listObservationStatRows() {
    return this.prisma.catalogRouteObservation.findMany({
      where: { invalidatedAt: null },
      select: {
        routeId: true,
        status: true,
        includeElapsed: true,
        includeDistance: true,
        elapsedMs: true,
        distanceKm: true,
      },
    });
  }

  listObservationStatRowsForRoute(routeId: string) {
    return this.prisma.catalogRouteObservation.findMany({
      where: { routeId, invalidatedAt: null },
      select: {
        routeId: true,
        status: true,
        includeElapsed: true,
        includeDistance: true,
        elapsedMs: true,
        distanceKm: true,
      },
    });
  }

  listObservationsByVisitLinkIds(fromVisitLinkIds: string[]) {
    if (fromVisitLinkIds.length === 0) return Promise.resolve([]);
    return this.prisma.catalogRouteObservation.findMany({
      where: { fromVisitLinkId: { in: fromVisitLinkIds } },
      select: {
        fromVisitLinkId: true,
        toVisitLinkId: true,
        invalidatedAt: true,
        status: true,
        includeElapsed: true,
        includeDistance: true,
        manualIncludeOverride: true,
      },
    });
  }

  getObservation(id: string) {
    return this.prisma.catalogRouteObservation.findUnique({
      where: { id },
      include: observationInclude,
    });
  }

  updateObservation(
    id: string,
    data: {
      includeElapsed?: boolean;
      includeDistance?: boolean;
      manualIncludeOverride?: boolean;
    },
  ) {
    return this.prisma.catalogRouteObservation.update({
      where: { id },
      data: {
        ...(data.includeElapsed !== undefined ? { includeElapsed: data.includeElapsed } : {}),
        ...(data.includeDistance !== undefined ? { includeDistance: data.includeDistance } : {}),
        ...(data.manualIncludeOverride !== undefined ? { manualIncludeOverride: data.manualIncludeOverride } : {}),
      },
      include: observationInclude,
    });
  }

  findRouteByPlaces(fromPlaceId: string, toPlaceId: string) {
    return this.prisma.catalogRoute.findFirst({
      where: { fromPlaceId, toPlaceId },
      orderBy: { sortOrder: 'asc' },
    });
  }

  async upsertObservation(data: CatalogRouteObservationWriteData) {
    const existing = await this.prisma.catalogRouteObservation.findUnique({
      where: { fromVisitLinkId_toVisitLinkId: { fromVisitLinkId: data.fromVisitLinkId, toVisitLinkId: data.toVisitLinkId } },
    });
    if (existing?.invalidatedAt) throw new DomainError('VALIDATION_FAILED', '무효 관측은 기존 분석으로 덮어쓸 수 없습니다.');
    const payload = {
      projectId: data.projectId,
      fromPlaceId: data.fromPlaceId,
      toPlaceId: data.toPlaceId,
      routeId: data.routeId,
      departedAt: data.departedAt,
      arrivedAt: data.arrivedAt,
      elapsedMs: data.elapsedMs,
      distanceKm: data.distanceKm,
      maxGapMinutes: data.maxGapMinutes,
      includeDistance: data.includeDistance,
      includeElapsed: data.includeElapsed,
      manualIncludeOverride: data.manualIncludeOverride,
      status: data.status,
      holdReason: data.holdReason,
      path: data.path as unknown as Prisma.InputJsonValue,
      pathIsRaw: true,
      analyzedAt: data.analyzedAt,
    };
    return this.prisma.catalogRouteObservation.upsert({
      where: {
        fromVisitLinkId_toVisitLinkId: {
          fromVisitLinkId: data.fromVisitLinkId,
          toVisitLinkId: data.toVisitLinkId,
        },
      },
      create: {
        fromVisitLinkId: data.fromVisitLinkId,
        toVisitLinkId: data.toVisitLinkId,
        ...payload,
      },
      update: payload,
      include: observationInclude,
    });
  }
}
