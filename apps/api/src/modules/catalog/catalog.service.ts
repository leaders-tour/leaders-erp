import type { Prisma, PrismaClient } from '@prisma/client';
import {
  classifyVisitRegion,
  haversineMeters,
  matchVisitToPlaces,
  measureObservationPath,
  observationElapsedMs,
  pairConfirmedVisits,
  shouldPreserveHeldObservation,
  shouldPreserveObservationIncludes,
  shouldPreserveManualVisitLink,
  summarizeRouteObservations,
  visitRegionFromCatalogName,
  VISIT_REGION_BOUNDS,
  type VisitMatchPlace,
  type VisitRegion,
} from '@tour/domain';
import {
  catalogBlockCreateSchema,
  catalogBlockPlacementSchema,
  catalogBlockUpdateSchema,
  catalogElementCreateSchema,
  catalogElementSetItemSchema,
  catalogElementUpdateSchema,
  catalogJourneyCreateSchema,
  catalogJourneyPlacementSchema,
  catalogJourneyUpdateSchema,
  catalogPlaceBatchUpdateSchema,
  catalogPlaceCreateSchema,
  catalogPlaceDeleteSchema,
  catalogPlaceUpdateSchema,
  catalogRegionCreateSchema,
  catalogRegionUpdateSchema,
  catalogRouteCreateSchema,
  catalogRouteUpdateSchema,
  catalogRouteObservationAnalyzeSchema,
  catalogRouteObservationListSchema,
  catalogRouteObservationUpdateSchema,
  catalogVisitLinkAnalyzeSchema,
  catalogVisitLinkConfirmSchema,
  catalogVisitLinkListSchema,
  type CatalogBlockCreateInput,
  type CatalogBlockPlacementInput,
  type CatalogBlockUpdateInput,
  type CatalogElementCreateInput,
  type CatalogElementSetItemInput,
  type CatalogElementUpdateInput,
  type CatalogJourneyCreateInput,
  type CatalogJourneyPlacementInput,
  type CatalogJourneyUpdateInput,
  type CatalogPlaceBatchUpdateInput,
  type CatalogPlaceCreateInput,
  type CatalogPlaceDeleteInput,
  type CatalogPlaceUpdateInput,
  type CatalogRegionCreateInput,
  type CatalogRegionUpdateInput,
  type CatalogRouteCreateInput,
  type CatalogRouteUpdateInput,
  type CatalogRouteObservationAnalyzeInput,
  type CatalogRouteObservationListInput,
  type CatalogRouteObservationUpdateInput,
  type CatalogVisitLinkAnalyzeInput,
  type CatalogVisitLinkConfirmInput,
  type CatalogVisitLinkListInput,
} from '@tour/validation';
import type { ZodType } from 'zod';
import { DomainError, createValidationError } from '../../lib/errors';
import { getSupabaseAdminClient } from '../../lib/supabase';
import { CatalogRepository } from './catalog.repository';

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

const PLACE_VISITS_PAGE_SIZE = 1000;
const PLACE_VISIT_PROJECT_CHUNK = 50;
const LOCATION_LOGS_PAGE_SIZE = 1000;

interface LeaderstepsPlaceVisitRow {
  id: string;
  project_id: string;
  center_lat: number | string;
  center_lng: number | string;
  started_at: string;
  ended_at: string;
  duration_ms: number | string;
  description: string | null;
}

function parseOrThrow<T>(schema: ZodType<T>, input: unknown, label: string): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw createValidationError(`Invalid ${label}`, parsed.error);
  }
  return parsed.data;
}

function wouldCycle(
  edges: Array<{ setElementId: string; memberElementId: string }>,
  setElementId: string,
  memberElementId: string,
): boolean {
  if (setElementId === memberElementId) return true;
  const children = new Map<string, string[]>();
  for (const edge of edges) {
    const list = children.get(edge.setElementId) ?? [];
    list.push(edge.memberElementId);
    children.set(edge.setElementId, list);
  }
  const stack = [memberElementId];
  const seen = new Set<string>();
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current === setElementId) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    for (const next of children.get(current) ?? []) stack.push(next);
  }
  return false;
}

export class CatalogService {
  private readonly repository: CatalogRepository;

  constructor(private readonly prisma: PrismaClient | Prisma.TransactionClient) {
    this.repository = new CatalogRepository(prisma);
  }

  private async atomic<T>(operationName: string, operation: (repository: CatalogRepository) => Promise<T>): Promise<T> {
    const run = async (tx: Prisma.TransactionClient) => {
      const repository = new CatalogRepository(tx);
      await repository.lockWrites();
      return operation(repository);
    };
    // An existing transaction owns rollback and must use ReadCommitted for graph writes.
    // Production resolvers pass the root client and always take the transaction below.
    if (!('$transaction' in this.prisma)) return run(this.prisma);
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await this.prisma.$transaction(run, { maxWait: 10000, timeout: 15000, isolationLevel: 'ReadCommitted' });
      } catch (error) {
        const code = (error as { code?: string }).code ?? 'UNKNOWN';
        if (attempt >= 2 || code !== 'P2034') {
          // Operational failure diagnostics are separate from committed success history.
          // Do not log user input, SQL, credentials or the raw database error message.
          console.error('[catalog-write-failed]', { operation: operationName, code, attempts: attempt + 1 });
          throw error;
        }
      }
    }
  }

  listRegions(status?: CatalogUsageStatus) {
    return this.repository.listRegions(status);
  }

  listPlaces(status?: CatalogUsageStatus, placeType?: CatalogPlaceType) {
    return this.repository.listPlaces(status, placeType);
  }

  async listRoutes(status?: CatalogUsageStatus) {
    const routes = await this.repository.listRoutes(status);
    const rows = await this.repository.listObservationStatRows();
    const byRoute = new Map<string, typeof rows>();
    for (const row of rows) {
      if (!row.routeId) continue;
      const list = byRoute.get(row.routeId) ?? [];
      list.push(row);
      byRoute.set(row.routeId, list);
    }
    return routes.map((route) => ({
      ...route,
      ...summarizeRouteObservations(byRoute.get(route.id) ?? []),
    }));
  }

  async getRoute(id: string) {
    const route = await this.repository.getRoute(id);
    if (!route) throw new DomainError('NOT_FOUND', '경로를 찾을 수 없습니다.');
    return this.withRouteStats(route);
  }

  async listRouteObservations(input: CatalogRouteObservationListInput = {}) {
    const data = parseOrThrow(catalogRouteObservationListSchema, input, 'catalog route observation list');
    return this.repository.listObservations({
      regionId: data.regionId ?? null,
      projectId: data.projectId ?? null,
      routeId: data.routeId ?? null,
    });
  }

  listElements(status?: CatalogUsageStatus) {
    return this.repository.listElements(status);
  }

  listBlocks(status?: CatalogUsageStatus) {
    return this.repository.listBlocks(status);
  }

  listJourneys(status?: CatalogUsageStatus) {
    return this.repository.listJourneys(status);
  }

  listChangeLogs(targetType?: string, targetId?: string) {
    return this.repository.listChangeLogs(targetType, targetId);
  }

  elementUsages(elementId: string) {
    return this.repository.elementUsages(elementId);
  }

  async createRegion(input: CatalogRegionCreateInput) {
    return this.atomic('createRegion', async (repository) => {
      const data = parseOrThrow(catalogRegionCreateSchema, input, 'catalog region input');
      const created = await repository.createRegion(data);
      await repository.writeLog({ targetType: 'REGION', targetId: created.id, action: 'CREATE', summary: created.name });
      return created;
    });
  }

  async updateRegion(id: string, input: CatalogRegionUpdateInput) {
    return this.atomic('updateRegion', async (repository) => {
      const data = parseOrThrow(catalogRegionUpdateSchema, input, 'catalog region update');
      const updated = await repository.updateRegion(id, data);
      await repository.writeLog({ targetType: 'REGION', targetId: id, action: 'UPDATE', summary: updated.name });
      return updated;
    });
  }

  async createPlace(input: CatalogPlaceCreateInput) {
    return this.atomic('createPlace', async (repository) => {
      const data = parseOrThrow(catalogPlaceCreateSchema, input, 'catalog place input');
      await repository.validatePlaceParent(null, data.parentPlaceId);
      const created = await repository.createPlace(data);
      await repository.writeLog({ targetType: 'PLACE', targetId: created.id, action: 'CREATE', summary: created.name });
      return created;
    });
  }

  async updatePlace(id: string, input: CatalogPlaceUpdateInput) {
    return this.atomic('updatePlace', async (repository) => {
      const patch = parseOrThrow(catalogPlaceUpdateSchema, input, 'catalog place update');
      const existing = await repository.getPlace(id);
      if (!existing) throw new DomainError('NOT_FOUND', '장소를 찾을 수 없습니다.');
      const data = parseOrThrow(catalogPlaceCreateSchema, {
        ...existing,
        regionIds: [...new Set([
          ...(existing.regionId ? [existing.regionId] : []),
          ...existing.placeRegions.map(row => row.regionId),
        ])],
        ...patch,
      }, 'catalog place final state');
      await repository.validatePlaceParent(id, data.parentPlaceId);
      const updated = await repository.updatePlace(id, data);
      await repository.writeLog({ targetType: 'PLACE', targetId: id, action: 'UPDATE', summary: updated.name });
      return updated;
    });
  }

  async createRoute(input: CatalogRouteCreateInput) {
    return this.atomic('createRoute', async (repository) => {
      const data = parseOrThrow(catalogRouteCreateSchema, input, 'catalog route input');
      const created = await repository.createRoute(data);
      await repository.writeLog({ targetType: 'ROUTE', targetId: created.id, action: 'CREATE', summary: created.name });
      return this.withRouteStats(created, repository);
    });
  }

  async updateRoute(id: string, input: CatalogRouteUpdateInput) {
    return this.atomic('updateRoute', async (repository) => {
      const data = parseOrThrow(catalogRouteUpdateSchema, input, 'catalog route update');
      const existing = await repository.getRoute(id);
      if (!existing) throw new DomainError('NOT_FOUND', '수정할 자료를 찾을 수 없습니다.');
      parseOrThrow(catalogRouteCreateSchema, { ...existing, ...data }, 'catalog route final state');
      const updated = await repository.updateRoute(id, data);
      await repository.writeLog({ targetType: 'ROUTE', targetId: id, action: 'UPDATE', summary: updated.name });
      return this.withRouteStats(updated, repository);
    });
  }

  async updateRouteObservation(id: string, input: CatalogRouteObservationUpdateInput) {
    return this.atomic('updateRouteObservation', async (repository) => {
      const data = parseOrThrow(catalogRouteObservationUpdateSchema, input, 'catalog route observation update');
      const existing = await repository.getObservation(id);
      if (!existing) throw new DomainError('NOT_FOUND', '경로 관측을 찾을 수 없습니다.');
      if (existing.invalidatedAt) throw new DomainError('VALIDATION_FAILED', '무효 관측은 현재 통계에 포함할 수 없습니다.');
      const updated = await repository.updateObservation(id, {
        ...data,
        manualIncludeOverride: true,
      });
      await repository.writeLog({
        targetType: 'ROUTE_OBSERVATION',
        targetId: id,
        action: 'UPDATE',
        summary: `${existing.fromPlace.name} → ${existing.toPlace.name} 집계 조정`,
      });
      return updated;
    });
  }

  async createElement(input: CatalogElementCreateInput) {
    return this.atomic('createElement', async (repository) => {
      const data = parseOrThrow(catalogElementCreateSchema, input, 'catalog element input');
      const created = await repository.createElement(data);
      await repository.writeLog({ targetType: 'ELEMENT', targetId: created.id, action: 'CREATE', summary: created.name });
      return created;
    });
  }

  async updateElement(id: string, input: CatalogElementUpdateInput) {
    return this.atomic('updateElement', async (repository) => {
      const data = parseOrThrow(catalogElementUpdateSchema, input, 'catalog element update');
      const existing = await repository.getElement(id);
      if (!existing) throw new DomainError('NOT_FOUND', '수정할 자료를 찾을 수 없습니다.');
      parseOrThrow(catalogElementCreateSchema, { ...existing, ...data }, 'catalog element final state');
      const updated = await repository.updateElement(id, data);
      await repository.writeLog({ targetType: 'ELEMENT', targetId: id, action: 'UPDATE', summary: updated.name });
      return updated;
    });
  }

  async addElementSetItem(input: CatalogElementSetItemInput) {
    return this.atomic('addElementSetItem', async (repository) => {
      const data = parseOrThrow(catalogElementSetItemSchema, input, 'catalog element set item');
      const parent=await repository.getElement(data.setElementId);
      if(parent?.composition!=='SET')throw new DomainError('VALIDATION_FAILED','단일 요소를 구성 추가로 세트로 바꿀 수 없습니다. 세트를 별도로 생성해주세요.');
      const edges = await repository.listElementSetItems();
      if (wouldCycle(edges, data.setElementId, data.memberElementId)) {
        throw createValidationError('순환 참조는 허용되지 않습니다', {
          issues: [{ path: ['memberElementId'], message: '자기 자신이나 하위 세트를 다시 넣을 수 없습니다' }],
        });
      }
      const updated = await repository.addElementSetItem(data);
      if (updated) {
        await repository.writeLog({ targetType: 'ELEMENT', targetId: data.setElementId, action: 'ADD_SET_ITEM', summary: data.memberElementId });
      }
      return updated;
    });
  }

  async removeElementSetItem(id: string) {
    return this.atomic('removeElementSetItem', async (repository) => {
      const updated = await repository.removeElementSetItem(id);
      if (updated) {
        await repository.writeLog({ targetType: 'ELEMENT', targetId: updated.id, action: 'REMOVE_SET_ITEM', summary: id });
      }
      return updated;
    });
  }

  async createBlock(input: CatalogBlockCreateInput) {
    return this.atomic('createBlock', async (repository) => {
      const data = parseOrThrow(catalogBlockCreateSchema, input, 'catalog block input');
      const created = await repository.createBlock({ ...data, shape: 'DAY' });
      await repository.writeLog({ targetType: 'BLOCK', targetId: created.id, action: 'CREATE', summary: created.name });
      return created;
    });
  }

  async updateBlock(id: string, input: CatalogBlockUpdateInput) {
    return this.atomic('updateBlock', async (repository) => {
      const data = parseOrThrow(catalogBlockUpdateSchema, input, 'catalog block update');
      const existing = await repository.getBlock(id);
      if (!existing) throw new DomainError('NOT_FOUND', '수정할 자료를 찾을 수 없습니다.');
      parseOrThrow(catalogBlockCreateSchema, { ...existing, ...data }, 'catalog block final state');
      const updated = await repository.updateBlock(id, data);
      await repository.writeLog({ targetType: 'BLOCK', targetId: id, action: 'UPDATE', summary: updated.name });
      return updated;
    });
  }

  async addBlockDay(id: string) {
    return this.atomic('addBlockDay', async (repository) => {
      const updated = await repository.addBlockDay(id);
      if (updated) {
        await repository.writeLog({ targetType: 'BLOCK', targetId: id, action: 'ADD_DAY', summary: String(updated.dayCount) });
      }
      return updated;
    });
  }

  async addBlockPlacement(input: CatalogBlockPlacementInput) {
    return this.atomic('addBlockPlacement', async (repository) => {
      const data = parseOrThrow(catalogBlockPlacementSchema, input, 'catalog block placement');
      const updated = await repository.addBlockPlacement(data);
      if (updated) {
        await repository.writeLog({ targetType: 'BLOCK', targetId: data.blockId, action: 'ADD_PLACEMENT', summary: data.elementId });
      }
      return updated;
    });
  }

  async removeBlockPlacement(id: string) {
    return this.atomic('removeBlockPlacement', async (repository) => {
      const updated = await repository.removeBlockPlacement(id);
      if (updated) {
        await repository.writeLog({ targetType: 'BLOCK', targetId: updated.id, action: 'REMOVE_PLACEMENT', summary: id });
      }
      return updated;
    });
  }

  async createJourney(input: CatalogJourneyCreateInput) {
    return this.atomic('createJourney', async (repository) => {
      const data = parseOrThrow(catalogJourneyCreateSchema, input, 'catalog journey input');
      const created = await repository.createJourney(data);
      await repository.writeLog({ targetType: 'JOURNEY', targetId: created.id, action: 'CREATE', summary: created.name });
      return created;
    });
  }

  async updateJourney(id: string, input: CatalogJourneyUpdateInput) {
    return this.atomic('updateJourney', async (repository) => {
      const data = parseOrThrow(catalogJourneyUpdateSchema, input, 'catalog journey update');
      const existing = await repository.getJourney(id);
      if (!existing) throw new DomainError('NOT_FOUND', '수정할 자료를 찾을 수 없습니다.');
      parseOrThrow(catalogJourneyCreateSchema, { ...existing, ...data }, 'catalog journey final state');
      const updated = await repository.updateJourney(id, data);
      await repository.writeLog({ targetType: 'JOURNEY', targetId: id, action: 'UPDATE', summary: updated.name });
      return updated;
    });
  }

  async addJourneyPlacement(input: CatalogJourneyPlacementInput) {
    return this.atomic('addJourneyPlacement', async (repository) => {
      const data = parseOrThrow(catalogJourneyPlacementSchema, input, 'catalog journey placement');
      const updated = await repository.addJourneyPlacement(data);
      if (updated) {
        await repository.writeLog({ targetType: 'JOURNEY', targetId: data.journeyId, action: 'ADD_PLACEMENT', summary: data.blockId });
      }
      return updated;
    });
  }

  async removeJourneyPlacement(id: string) {
    return this.atomic('removeJourneyPlacement', async (repository) => {
      const updated = await repository.removeJourneyPlacement(id);
      if (updated) {
        await repository.writeLog({ targetType: 'JOURNEY', targetId: updated.id, action: 'REMOVE_PLACEMENT', summary: id });
      }
      return updated;
    });
  }

  async batchUpdatePlaces(input: CatalogPlaceBatchUpdateInput) {
    const data = parseOrThrow(catalogPlaceBatchUpdateSchema, input, 'catalog place batch');
    const results = await this.repository.batchUpdatePlaces(data);
    await this.repository.writeLog({
      targetType: 'PLACE',
      targetId: data.ids[0] ?? 'batch',
      action: 'BATCH_UPDATE',
      summary: `${data.ids.length}건`,
    });
    return results;
  }

  async deletePlaces(input: CatalogPlaceDeleteInput) {
    const data = parseOrThrow(catalogPlaceDeleteSchema, input, 'catalog place delete');
    return this.repository.deletePlaces(data.ids);
  }

  async listVisitLinks(input: CatalogVisitLinkListInput = {}) {
    const data = parseOrThrow(catalogVisitLinkListSchema, input, 'catalog visit link list');
    let visitRegion: string | null = null;
    if (data.regionId) {
      const regions = await this.repository.listRegions();
      const region = regions.find((row) => row.id === data.regionId);
      visitRegion = region ? visitRegionFromCatalogName(region.name) : null;
    }
    return this.repository.listVisitLinks({
      statuses: data.statuses,
      regionId: data.regionId ?? null,
      projectId: data.projectId ?? null,
      visitRegion,
    });
  }

  async analyzeVisitLinks(input: CatalogVisitLinkAnalyzeInput = {}) {
    const data = parseOrThrow(catalogVisitLinkAnalyzeSchema, input, 'catalog visit link analyze');
    const visitRegion = data.visitRegion ?? (data.projectIds && data.projectIds.length > 0 ? undefined : 'CENTRAL');
    const visits = await this.fetchLeaderstepsPlaceVisits(data.projectIds ?? [], visitRegion);
    const filtered = visits.filter((visit) => {
      if (!visitRegion) return true;
      const region = classifyVisitRegion(visit.latitude, visit.longitude) ?? 'OTHER';
      return region === visitRegion;
    });

    return this.atomic('analyzeVisitLinks', async (repository) => {
      const places = (await repository.listPlaces('ACTIVE')).map(
        (place): VisitMatchPlace => ({
          id: place.id,
          name: place.name,
          code: place.code,
          placeType: place.placeType,
          latitude: place.latitude,
          longitude: place.longitude,
          visitRadiusM: place.visitRadiusM,
        }),
      );

      const existing = await repository.listVisitLinksByVisitIds(filtered.map((visit) => visit.id));
      const existingByVisitId = new Map(existing.map((row) => [row.visitId, row.status]));
      const analyzedAt = new Date();
      let upserted = 0;
      let auto = 0;
      let review = 0;
      let unlinked = 0;
      let protectedManual = 0;

      for (const visit of filtered) {
        if (shouldPreserveManualVisitLink(existingByVisitId.get(visit.id) ?? null)) {
          protectedManual += 1;
          continue;
        }
        const match = matchVisitToPlaces({ latitude: visit.latitude, longitude: visit.longitude }, places);
        await repository.upsertVisitLink({
          visitId: visit.id,
          projectId: visit.projectId,
          latitude: visit.latitude,
          longitude: visit.longitude,
          startedAt: visit.startedAt,
          endedAt: visit.endedAt,
          durationMs: visit.durationMs,
          description: visit.description?.slice(0, 191) ?? null,
          visitRegion: classifyVisitRegion(visit.latitude, visit.longitude) ?? 'OTHER',
          placeId: match.placeId,
          status: match.status,
          distanceM: match.distanceM,
          reviewReason: match.reviewReason,
          candidates: match.candidates.map((candidate) => ({
            placeId: candidate.id,
            name: candidate.name,
            code: candidate.code,
            distanceM: candidate.distanceM,
          })),
          analyzedAt,
        });
        upserted += 1;
        if (match.status === 'AUTO') auto += 1;
        else if (match.status === 'REVIEW') review += 1;
        else unlinked += 1;
      }

      await repository.writeLog({
        targetType: 'VISIT_LINK',
        targetId: 'analyze',
        action: 'ANALYZE',
        summary: `스캔 ${filtered.length} · 저장 ${upserted} · 수동보호 ${protectedManual}`,
      });

      return {
        scanned: filtered.length,
        upserted,
        auto,
        review,
        unlinked,
        protectedManual,
      };
    });
  }

  async confirmVisitLink(input: CatalogVisitLinkConfirmInput) {
    return this.atomic('confirmVisitLink', async (repository) => {
      const data = parseOrThrow(catalogVisitLinkConfirmSchema, input, 'catalog visit link confirm');
      const existing = await repository.getVisitLink(data.id);
      if (!existing) {
        throw new DomainError('NOT_FOUND', '방문 연결을 찾을 수 없습니다.');
      }
      const places = await repository.listPlaces('ACTIVE');
      const place = places.find((row) => row.id === data.placeId);
      if (!place || place.placeType === 'AREA' || place.latitude == null || place.longitude == null) {
        throw new DomainError('VALIDATION_FAILED', '연결할 장소를 찾을 수 없습니다.');
      }
      const distanceM = Math.round(
        haversineMeters(
          { latitude: existing.latitude, longitude: existing.longitude },
          { latitude: place.latitude, longitude: place.longitude },
        ),
      );
      const updated = await repository.updateVisitLink(data.id, {
        placeId: place.id,
        status: 'MANUAL',
        distanceM,
        reviewReason: null,
      });
      await repository.writeLog({
        targetType: 'VISIT_LINK',
        targetId: data.id,
        action: 'CONFIRM',
        summary: place.name,
      });
      return updated;
    });
  }

  async clearVisitLink(id: string) {
    return this.atomic('clearVisitLink', async (repository) => {
      const existing = await repository.getVisitLink(id);
      if (!existing) {
        throw new DomainError('NOT_FOUND', '방문 연결을 찾을 수 없습니다.');
      }
      const candidateCount = Array.isArray(existing.candidates) ? existing.candidates.length : 0;
      const hasOverlap = candidateCount >= 2;
      const updated = await repository.updateVisitLink(id, {
        placeId: null,
        status: hasOverlap ? 'REVIEW' : 'UNLINKED',
        distanceM: null,
        reviewReason: hasOverlap ? 'OVERLAP' : 'NONE',
      });
      await repository.writeLog({
        targetType: 'VISIT_LINK',
        targetId: id,
        action: 'CLEAR',
        summary: existing.visitId,
      });
      return updated;
    });
  }

  async analyzeRouteObservations(input: CatalogRouteObservationAnalyzeInput = {}) {
    const data = parseOrThrow(catalogRouteObservationAnalyzeSchema, input, 'catalog route observation analyze');
    const visitRegion = data.visitRegion ?? (data.projectIds && data.projectIds.length > 0 ? undefined : 'CENTRAL');
    const links = await this.repository.listVisitLinks({
      statuses: ['AUTO', 'MANUAL'],
      projectId: data.projectIds && data.projectIds.length === 1 ? data.projectIds[0] : null,
      visitRegion: visitRegion ?? null,
    });
    const confirmed = links.filter((link) => link.placeId && link.place);
    const scoped =
      data.projectIds && data.projectIds.length > 0
        ? confirmed.filter((link) => data.projectIds!.includes(link.projectId))
        : confirmed;
    const pairs = pairConfirmedVisits(
      scoped.map((link) => ({
        id: link.id,
        projectId: link.projectId,
        placeId: link.placeId as string,
        startedAt: link.startedAt,
        endedAt: link.endedAt,
      })),
    );
    const linkById = new Map(scoped.map((link) => [link.id, link]));
    const logsByProject = new Map<string, Array<{ latitude: number; longitude: number; recordedAt: string }>>();
    const pairsByProject = new Map<string, typeof pairs>();
    for (const pair of pairs) {
      const list = pairsByProject.get(pair.from.projectId) ?? [];
      list.push(pair);
      pairsByProject.set(pair.from.projectId, list);
    }
    for (const [projectId, projectPairs] of pairsByProject) {
      const fromMs = Math.min(...projectPairs.map((pair) => new Date(pair.from.endedAt).getTime()));
      const toMs = Math.max(...projectPairs.map((pair) => new Date(pair.to.startedAt).getTime()));
      logsByProject.set(projectId, await this.fetchLeaderstepsLocationLogs(projectId, fromMs, toMs));
    }

    return this.atomic('analyzeRouteObservations', async (repository) => {
      const currentLinks = await repository.listVisitLinks({
        statuses: ['AUTO', 'MANUAL'],
        projectId: data.projectIds?.length === 1 ? data.projectIds[0] : null,
        visitRegion: visitRegion ?? null,
      });
      const current = currentLinks.filter(link => link.placeId && link.place
        && (!data.projectIds?.length || data.projectIds.includes(link.projectId)));
      const snapshot = (rows: typeof scoped) => JSON.stringify(rows.map(row => [
        row.id, row.projectId, row.placeId, row.status, row.startedAt.getTime(), row.endedAt.getTime(),
        row.latitude, row.longitude,
      ]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
      if (snapshot(current) !== snapshot(scoped)) {
        throw new DomainError('CONFLICT', '분석 중 방문 연결이 변경되었습니다. 최신 자료로 다시 실행해주세요.');
      }
      const existing = await repository.listObservationsByVisitLinkIds(pairs.map(pair => pair.from.id));
      const existingByPair = new Map(existing.map(row => [`${row.fromVisitLinkId}:${row.toVisitLinkId}`, row]));
      const analyzedAt = new Date();
      let upserted = 0;
      let routeCreated = 0;
      let held = 0;
      let protectedHold = 0;
      let protectedInvalidated = 0;

      for (const pair of pairs) {
        const key = `${pair.from.id}:${pair.to.id}`;
        const previous = existingByPair.get(key);
        if (previous?.invalidatedAt) {
          protectedInvalidated += 1;
          continue;
        }
        if (shouldPreserveHeldObservation(previous?.status)) {
          protectedHold += 1;
          continue;
        }
        const fromLink = linkById.get(pair.from.id);
        const toLink = linkById.get(pair.to.id);
        if (!fromLink?.place || !toLink?.place) continue;

        const departedAt = new Date(fromLink.endedAt);
        const arrivedAt = new Date(toLink.startedAt);
        const windowLogs = (logsByProject.get(pair.from.projectId) ?? []).filter((point) => {
          const at = new Date(point.recordedAt).getTime();
          return at >= departedAt.getTime() && at <= arrivedAt.getTime();
        });
        const metrics = measureObservationPath(windowLogs, { departedAt, arrivedAt });
        const elapsedMs = observationElapsedMs(fromLink.endedAt, toLink.startedAt);
        let routeId: string | null = null;
        if (metrics.status === 'AUTO') {
          const existingRoute = await repository.findRouteByPlaces(fromLink.place.id, toLink.place.id);
          if (existingRoute) {
            routeId = existingRoute.id;
          } else {
            const created = await repository.createRoute({
              name: `${fromLink.place.name} → ${toLink.place.name}`.slice(0, 120),
              fromPlaceId: fromLink.place.id,
              toPlaceId: toLink.place.id,
              regionId: fromLink.place.regionId ?? toLink.place.regionId ?? null,
            });
            routeId = created.id;
            routeCreated += 1;
          }
        }

        await repository.upsertObservation({
          fromVisitLinkId: fromLink.id,
          toVisitLinkId: toLink.id,
          projectId: fromLink.projectId,
          fromPlaceId: fromLink.place.id,
          toPlaceId: toLink.place.id,
          routeId,
          departedAt,
          arrivedAt,
          elapsedMs: Math.min(elapsedMs, 2_147_483_647),
          distanceKm: metrics.distanceKm,
          maxGapMinutes: metrics.maxGapMinutes,
          includeDistance: shouldPreserveObservationIncludes(previous) && previous
            ? previous.includeDistance
            : metrics.includeDistance,
          includeElapsed: shouldPreserveObservationIncludes(previous) && previous
            ? previous.includeElapsed
            : metrics.includeElapsed,
          manualIncludeOverride: previous?.manualIncludeOverride ?? false,
          status: metrics.status,
          holdReason: metrics.holdReason,
          path: metrics.path,
          analyzedAt,
        });
        upserted += 1;
        if (metrics.status === 'HOLD') held += 1;
      }

      await repository.writeLog({
        targetType: 'ROUTE_OBSERVATION',
        targetId: 'analyze',
        action: 'ANALYZE',
        summary: `쌍 ${pairs.length} · 저장 ${upserted} · 경로 ${routeCreated} · 보류 ${held}`,
      });

      return {
        scanned: pairs.length,
        upserted,
        routeCreated,
        held,
        protectedHold,
        protectedInvalidated,
      };
    });
  }

  private async fetchLeaderstepsLocationLogs(projectId: string, fromMs: number, toMs: number) {
    if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || toMs < fromMs) return [];
    const supabase = getSupabaseAdminClient();
    const points: Array<{ latitude: number; longitude: number; recordedAt: string }> = [];
    let offset = 0;
    while (true) {
      const { data, error } = await supabase
        .from('location_logs')
        .select('lat,lng,timestamp')
        .eq('project_id', projectId)
        .gte('timestamp', fromMs)
        .lte('timestamp', toMs)
        .order('timestamp', { ascending: true })
        .range(offset, offset + LOCATION_LOGS_PAGE_SIZE - 1);
      if (error) {
        throw new DomainError('EXTERNAL_SERVICE_ERROR', '경로 GPS 기록을 불러오지 못했습니다.');
      }
      const page = data ?? [];
      for (const row of page) {
        const latitude = Number((row as { lat?: unknown }).lat);
        const longitude = Number((row as { lng?: unknown }).lng);
        const timestamp = Number((row as { timestamp?: unknown }).timestamp);
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !Number.isFinite(timestamp)) continue;
        points.push({
          latitude,
          longitude,
          recordedAt: new Date(timestamp).toISOString(),
        });
      }
      if (page.length < LOCATION_LOGS_PAGE_SIZE) break;
      offset += LOCATION_LOGS_PAGE_SIZE;
    }
    return points;
  }

  private async fetchLeaderstepsPlaceVisits(projectIds: string[], visitRegion?: string) {
    const supabase = getSupabaseAdminClient();
    const allVisits: Array<{
      id: string;
      projectId: string;
      latitude: number;
      longitude: number;
      startedAt: Date;
      endedAt: Date;
      durationMs: number;
      description: string | null;
    }> = [];
    const chunks: string[][] = [];
    if (projectIds.length > 0) {
      const unique = [...new Set(projectIds)];
      for (let index = 0; index < unique.length; index += PLACE_VISIT_PROJECT_CHUNK) {
        chunks.push(unique.slice(index, index + PLACE_VISIT_PROJECT_CHUNK));
      }
    } else {
      chunks.push([]);
    }
    const bounds = visitRegion && visitRegion in VISIT_REGION_BOUNDS
      ? VISIT_REGION_BOUNDS[visitRegion as VisitRegion]
      : null;

    for (const chunk of chunks) {
      let offset = 0;
      while (true) {
        let query = supabase
          .from('place_visits')
          .select('id,project_id,center_lat,center_lng,started_at,ended_at,duration_ms,description')
          .order('started_at', { ascending: true })
          .range(offset, offset + PLACE_VISITS_PAGE_SIZE - 1);
        if (chunk.length > 0) {
          query = query.in('project_id', chunk);
        }
        if (bounds) {
          query = bounds.latMaxExclusive
            ? query.gte('center_lat', bounds.minLat).lt('center_lat', bounds.maxLat)
            : query.gte('center_lat', bounds.minLat).lte('center_lat', bounds.maxLat);
          query = bounds.lngMaxExclusive
            ? query.gte('center_lng', bounds.minLng).lt('center_lng', bounds.maxLng)
            : query.gte('center_lng', bounds.minLng).lte('center_lng', bounds.maxLng);
        }
        const { data, error } = await query;
        if (error) {
          throw new DomainError('EXTERNAL_SERVICE_ERROR', '장소 방문 기록을 불러오지 못했습니다.');
        }
        const page = (data ?? []) as LeaderstepsPlaceVisitRow[];
        for (const row of page) {
          const latitude = Number(row.center_lat);
          const longitude = Number(row.center_lng);
          if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
          allVisits.push({
            id: row.id,
            projectId: row.project_id,
            latitude,
            longitude,
            startedAt: new Date(row.started_at),
            endedAt: new Date(row.ended_at),
            durationMs: Math.round(Number(row.duration_ms) || 0),
            description: row.description,
          });
        }
        if (page.length < PLACE_VISITS_PAGE_SIZE) break;
        offset += PLACE_VISITS_PAGE_SIZE;
      }
    }

    return allVisits;
  }

  private async withRouteStats<T extends { id: string }>(route: T, repository = this.repository) {
    const rows = await repository.listObservationStatRowsForRoute(route.id);
    return {
      ...route,
      ...summarizeRouteObservations(rows),
    };
  }
}
