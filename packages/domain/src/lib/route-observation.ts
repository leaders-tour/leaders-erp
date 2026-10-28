import { haversineMeters } from './visit-place-match';

export const ROUTE_OBS_DISTANCE_GAP_MS = 10 * 60_000;
export const ROUTE_OBS_HOLD_GAP_MS = 30 * 60_000;
export const ROUTE_OBS_JUMP_KMH = 200;
export const ROUTE_OBS_SIMPLIFY_M = 75;
export const ROUTE_OBS_STAY_RADIUS_M = 50;
export const ROUTE_OBS_STAY_MIN_MS = 5 * 60_000;

export type RouteObservationStatus = 'AUTO' | 'HOLD';
export type RouteObservationHoldReason = 'GAP' | 'JUMP' | 'NO_PATH' | 'TIME_ORDER';

export interface LinkedVisitForPair {
  id: string;
  projectId: string;
  placeId: string;
  startedAt: string | Date;
  endedAt: string | Date;
}

export interface VisitObservationPair {
  from: LinkedVisitForPair;
  to: LinkedVisitForPair;
}

export interface ObservationGpsPoint {
  latitude: number;
  longitude: number;
  recordedAt: string | Date;
}

export interface ObservationPathPoint {
  lat: number;
  lng: number;
  at: string;
}

export type ObservationSegmentKind = 'MOVE' | 'GAP' | 'STAY';

export interface ObservationSegment {
  kind: ObservationSegmentKind;
  startAt: string;
  endAt: string;
  path: ObservationPathPoint[];
}

export interface ObservationSegmentSummary {
  evidenceMissing?: boolean;
  gapMinutes: number;
  stayMinutes: number;
}

export interface ObservationPathMetrics {
  path: ObservationPathPoint[];
  distanceKm: number | null;
  maxGapMinutes: number;
  includeDistance: boolean;
  includeElapsed: boolean;
  status: RouteObservationStatus;
  holdReason: RouteObservationHoldReason | null;
}

export interface RouteObservationStatRow {
  invalidatedAt?: string | Date | null;
  status: RouteObservationStatus;
  includeElapsed: boolean;
  includeDistance: boolean;
  elapsedMs: number;
  distanceKm: number | null;
}

export interface RouteObservationStats {
  observationCount: number;
  usableCount: number;
  medianElapsedMinutes: number | null;
  minElapsedMinutes: number | null;
  maxElapsedMinutes: number | null;
  medianDistanceKm: number | null;
}

export type CatalogRouteMeasureSource = 'observed' | 'manual';
export type CatalogRouteEstimateMode = 'AUTO' | 'MANUAL';

export interface CatalogRouteDisplayStats {
  distanceKm: number | null;
  distanceSource: CatalogRouteMeasureSource | null;
  elapsedMinutes: number | null;
  elapsedSource: CatalogRouteMeasureSource | null;
}

export interface CatalogRoutePlannedStats {
  distanceKm: number | null;
  distanceSource: CatalogRouteMeasureSource | null;
  baseElapsedMinutes: number | null;
  elapsedMinutes: number | null;
  elapsedSource: CatalogRouteMeasureSource | null;
  bufferMinutes: number;
  estimateMode: CatalogRouteEstimateMode;
}

export function catalogRouteDisplayStats(input: {
  medianDistanceKm?: number | null;
  medianElapsedMinutes?: number | null;
  averageDistanceKm?: number | null;
  averageTravelHours?: number | null;
}): CatalogRouteDisplayStats {
  const distanceKm = input.medianDistanceKm ?? input.averageDistanceKm ?? null;
  const distanceSource =
    input.medianDistanceKm != null ? 'observed' : input.averageDistanceKm != null ? 'manual' : null;
  const elapsedMinutes =
    input.medianElapsedMinutes ?? (input.averageTravelHours != null ? input.averageTravelHours * 60 : null);
  const elapsedSource =
    input.medianElapsedMinutes != null ? 'observed' : input.averageTravelHours != null ? 'manual' : null;
  return { distanceKm, distanceSource, elapsedMinutes, elapsedSource };
}

export function catalogRoutePlannedStats(input: {
  estimateMode?: CatalogRouteEstimateMode | null;
  bufferMinutes?: number | null;
  medianDistanceKm?: number | null;
  medianElapsedMinutes?: number | null;
  averageDistanceKm?: number | null;
  averageTravelHours?: number | null;
}): CatalogRoutePlannedStats {
  const estimateMode: CatalogRouteEstimateMode = input.estimateMode === 'MANUAL' ? 'MANUAL' : 'AUTO';
  const bufferMinutes = Math.max(0, Math.round(input.bufferMinutes ?? 0));
  const display = catalogRouteDisplayStats(input);
  const distanceKm = estimateMode === 'MANUAL' ? (input.averageDistanceKm ?? display.distanceKm) : display.distanceKm;
  const distanceSource =
    estimateMode === 'MANUAL'
      ? input.averageDistanceKm != null
        ? 'manual'
        : display.distanceSource
      : display.distanceSource;
  const baseElapsedMinutes =
    estimateMode === 'MANUAL'
      ? input.averageTravelHours != null
        ? input.averageTravelHours * 60
        : display.elapsedMinutes
      : display.elapsedMinutes;
  const elapsedSource =
    estimateMode === 'MANUAL'
      ? input.averageTravelHours != null
        ? 'manual'
        : display.elapsedSource
      : display.elapsedSource;
  return {
    distanceKm,
    distanceSource,
    baseElapsedMinutes,
    elapsedMinutes: baseElapsedMinutes != null ? baseElapsedMinutes + bufferMinutes : null,
    elapsedSource,
    bufferMinutes,
    estimateMode,
  };
}

export function pairConfirmedVisits(visits: readonly LinkedVisitForPair[]): VisitObservationPair[] {
  const byProject = new Map<string, LinkedVisitForPair[]>();
  for (const visit of visits) {
    if (!visit.placeId) continue;
    const list = byProject.get(visit.projectId) ?? [];
    list.push(visit);
    byProject.set(visit.projectId, list);
  }

  const pairs: VisitObservationPair[] = [];
  for (const list of byProject.values()) {
    const ordered = list
      .slice()
      .sort((left, right) => new Date(left.startedAt).getTime() - new Date(right.startedAt).getTime());
    for (let index = 1; index < ordered.length; index += 1) {
      const from = ordered[index - 1]!;
      const to = ordered[index]!;
      if (from.placeId === to.placeId) continue;
      pairs.push({ from, to });
    }
  }
  return pairs;
}

export function observationElapsedMs(fromEndedAt: string | Date, toStartedAt: string | Date): number {
  return Math.max(0, new Date(toStartedAt).getTime() - new Date(fromEndedAt).getTime());
}

export function simplifyObservationPath(
  points: readonly ObservationGpsPoint[],
  minDistanceM = ROUTE_OBS_SIMPLIFY_M,
): ObservationPathPoint[] {
  const source = points
    .filter(validGpsPoint)
    .map(toPathPoint);
  if (source.length <= 2) return source;

  const thinned: ObservationPathPoint[] = [source[0]!];
  for (let index = 1; index < source.length - 1; index += 1) {
    const point = source[index]!;
    const last = thinned[thinned.length - 1]!;
    if (haversineMeters(fromPathPoint(last), fromPathPoint(point)) >= minDistanceM) {
      thinned.push(point);
    }
  }
  const end = source[source.length - 1]!;
  const last = thinned[thinned.length - 1]!;
  if (last.lat !== end.lat || last.lng !== end.lng || last.at !== end.at) {
    thinned.push(end);
  }
  return thinned;
}

export function measureObservationPath(
  points: readonly ObservationGpsPoint[],
  window?: { departedAt: string | Date; arrivedAt: string | Date },
): ObservationPathMetrics {
  const sorted = points
    .filter(validGpsPoint)
    .slice()
    .sort((left, right) => new Date(left.recordedAt).getTime() - new Date(right.recordedAt).getTime());
  // Retain sampling times for quality/stay calculations; simplify only after segmentation for the map.
  const path = sorted.map(toPathPoint);
  const startMs = window ? new Date(window.departedAt).getTime() : null;
  const endMs = window ? new Date(window.arrivedAt).getTime() : null;
  if (window && (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs! <= startMs!)) {
    return { path, distanceKm: null, maxGapMinutes: 0, includeDistance: false, includeElapsed: false, status: 'HOLD', holdReason: 'TIME_ORDER' };
  }

  if (sorted.length < 2) {
    return {
      path,
      distanceKm: null,
      maxGapMinutes: 0,
      includeDistance: false,
      includeElapsed: false,
      status: 'HOLD',
      holdReason: 'NO_PATH',
    };
  }

  let distanceM = 0;
  let maxGapMs = window ? Math.max(
    0, new Date(sorted[0]!.recordedAt).getTime() - startMs!,
    endMs! - new Date(sorted[sorted.length - 1]!.recordedAt).getTime(),
  ) : 0;
  let hasJump = false;
  for (let index = 1; index < sorted.length; index += 1) {
    const prev = sorted[index - 1]!;
    const curr = sorted[index]!;
    const gapMs = new Date(curr.recordedAt).getTime() - new Date(prev.recordedAt).getTime();
    const stepM = haversineMeters(prev, curr);
    if (gapMs > maxGapMs) maxGapMs = gapMs;
    distanceM += stepM;
    if (gapMs === 0 && stepM > 0) hasJump = true;
    if (gapMs > 0) {
      const kmh = stepM / 1000 / (gapMs / 3_600_000);
      if (kmh > ROUTE_OBS_JUMP_KMH) hasJump = true;
    }
  }

  const maxGapMinutes = Math.round(maxGapMs / 60_000);
  if (hasJump) {
    return {
      path,
      distanceKm: null,
      maxGapMinutes,
      includeDistance: false,
      includeElapsed: false,
      status: 'HOLD',
      holdReason: 'JUMP',
    };
  }
  if (maxGapMs >= ROUTE_OBS_HOLD_GAP_MS) {
    return {
      path,
      distanceKm: null,
      maxGapMinutes,
      includeDistance: false,
      includeElapsed: false,
      status: 'HOLD',
      holdReason: 'GAP',
    };
  }

  const includeDistance = maxGapMs < ROUTE_OBS_DISTANCE_GAP_MS;
  return {
    path,
    distanceKm: includeDistance ? Math.round((distanceM / 1000) * 10) / 10 : null,
    maxGapMinutes,
    includeDistance,
    includeElapsed: true,
    status: 'AUTO',
    holdReason: null,
  };
}

export function medianNumber(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = values.slice().sort((left, right) => left - right);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] ?? null;
  return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

export function summarizeRouteObservations(rows: readonly RouteObservationStatRow[]): RouteObservationStats {
  const current = rows.filter(row => !row.invalidatedAt);
  const usable = current.filter((row) => row.status === 'AUTO');
  const elapsed = usable.filter((row) => row.includeElapsed).map((row) => row.elapsedMs / 60_000);
  const distances = usable
    .filter((row) => row.includeDistance && row.distanceKm != null)
    .map((row) => row.distanceKm as number);
  return {
    observationCount: current.length,
    usableCount: usable.length,
    medianElapsedMinutes: medianNumber(elapsed),
    minElapsedMinutes: elapsed.length > 0 ? Math.min(...elapsed) : null,
    maxElapsedMinutes: elapsed.length > 0 ? Math.max(...elapsed) : null,
    medianDistanceKm: medianNumber(distances),
  };
}

export function shouldPreserveHeldObservation(status: string | null | undefined): boolean {
  return status === 'HOLD';
}

export function shouldPreserveObservationIncludes(row: {
  status?: string | null;
  manualIncludeOverride?: boolean | null;
} | null | undefined): boolean {
  if (!row) return false;
  return shouldPreserveHeldObservation(row.status) || Boolean(row.manualIncludeOverride);
}

export function splitObservationSegments(path: readonly ObservationPathPoint[]): ObservationSegment[] {
  const points = sortPathPoints(path);
  if (points.length === 0) return [];
  if (points.length === 1) {
    return [{ kind: 'MOVE', startAt: points[0]!.at, endAt: points[0]!.at, path: points }];
  }

  const segments: ObservationSegment[] = [];
  let runStart = 0;
  for (let index = 1; index < points.length; index += 1) {
    const prev = points[index - 1]!;
    const curr = points[index]!;
    const gapMs = pathPointMs(curr) - pathPointMs(prev);
    if (gapMs < ROUTE_OBS_DISTANCE_GAP_MS) continue;
    pushConnectedSegments(points.slice(runStart, index), segments);
    segments.push({
      kind: 'GAP',
      startAt: prev.at,
      endAt: curr.at,
      path: [prev, curr],
    });
    runStart = index;
  }
  pushConnectedSegments(points.slice(runStart), segments);
  return segments;
}

export function observationSegmentsForRecord(record: {
  path: readonly ObservationPathPoint[];
  departedAt: string;
  arrivedAt: string;
  pathIsRaw: boolean;
}): ObservationSegment[] {
  const points = sortPathPoints(record.path);
  if (!record.pathIsRaw || points.length === 0) {
    return [{ kind: 'GAP', startAt: record.departedAt, endAt: record.arrivedAt, path: points }];
  }
  const segments = splitObservationSegments(points);
  const first = points[0]!;
  const last = points[points.length - 1]!;
  if (new Date(record.departedAt).getTime() < pathPointMs(first)) {
    segments.unshift({ kind: 'GAP', startAt: record.departedAt, endAt: first.at, path: [first] });
  }
  if (new Date(record.arrivedAt).getTime() > pathPointMs(last)) {
    segments.push({ kind: 'GAP', startAt: last.at, endAt: record.arrivedAt, path: [last] });
  }
  return segments;
}

export function simplifyObservationSegments(segments: readonly ObservationSegment[]): ObservationSegment[] {
  return segments.map(segment => ({ ...segment, path: segment.kind === 'GAP' ? segment.path : simplifyObservationPath(
    segment.path.map(point => ({ latitude: point.lat, longitude: point.lng, recordedAt: point.at })),
  ) }));
}

export function summarizeObservationSegments(segments: readonly ObservationSegment[]): ObservationSegmentSummary {
  return {
    gapMinutes: minutesFromSegments(segments, 'GAP'),
    stayMinutes: minutesFromSegments(segments, 'STAY'),
  };
}

export function observationPlayheadAt(
  segments: readonly ObservationSegment[],
  at: string | number | Date,
): ObservationPathPoint | null {
  if (segments.length === 0) return null;
  const atMs = new Date(at).getTime();
  if (!Number.isFinite(atMs)) return null;

  const first = segments[0]!;
  const last = segments[segments.length - 1]!;
  if (atMs <= pathPointMs(first.path[0] ?? { lat: 0, lng: 0, at: first.startAt })) {
    return first.path[0] ?? { lat: 0, lng: 0, at: first.startAt };
  }

  for (const segment of segments) {
    const startMs = new Date(segment.startAt).getTime();
    const endMs = new Date(segment.endAt).getTime();
    if (atMs > endMs) continue;
    if (segment.kind === 'GAP') {
      return segment.path[0] ?? null;
    }
    return interpolateSegmentPoint(segment, atMs < startMs ? startMs : atMs);
  }

  return last.path[last.path.length - 1] ?? last.path[0] ?? null;
}

function pushConnectedSegments(run: ObservationPathPoint[], segments: ObservationSegment[]): void {
  if (run.length < 2) return;

  const stays = collectStayRanges(run);
  let cursor = 0;
  for (const stay of stays) {
    if (stay.start > cursor) {
      segments.push(makeSegment('MOVE', run, cursor, stay.start));
    }
    segments.push(makeSegment('STAY', run, stay.start, stay.end));
    cursor = stay.end;
  }
  if (cursor < run.length - 1) {
    segments.push(makeSegment('MOVE', run, cursor, run.length - 1));
  } else if (stays.length === 0) {
    segments.push(makeSegment('MOVE', run, 0, run.length - 1));
  }
}

function collectStayRanges(run: ObservationPathPoint[]): Array<{ start: number; end: number }> {
  const ranges: Array<{ start: number; end: number }> = [];
  let cursor = 0;
  while (cursor < run.length) {
    const stay = longestStayFrom(run, cursor);
    if (!stay) {
      cursor += 1;
      continue;
    }
    ranges.push(stay);
    cursor = stay.end > stay.start ? stay.end : stay.end + 1;
  }
  return ranges;
}

function longestStayFrom(run: ObservationPathPoint[], start: number): { start: number; end: number } | null {
  let end = start;
  while (end + 1 < run.length && clusterSpreadM(run, start, end + 1) <= ROUTE_OBS_STAY_RADIUS_M) {
    end += 1;
  }
  if (end > start && pathPointMs(run[end]!) - pathPointMs(run[start]!) >= ROUTE_OBS_STAY_MIN_MS) {
    return { start, end };
  }
  return null;
}

function clusterSpreadM(run: ObservationPathPoint[], from: number, to: number): number {
  const origin = run[from]!;
  let maxM = 0;
  for (let index = from; index <= to; index += 1) {
    const point = run[index]!;
    maxM = Math.max(maxM, haversineMeters(fromPathPoint(origin), fromPathPoint(point)));
  }
  return maxM;
}

function makeSegment(
  kind: Exclude<ObservationSegmentKind, 'GAP'>,
  run: ObservationPathPoint[],
  from: number,
  to: number,
): ObservationSegment {
  const path = run.slice(from, to + 1);
  return {
    kind,
    startAt: run[from]!.at,
    endAt: run[to]!.at,
    path,
  };
}

function interpolateSegmentPoint(segment: ObservationSegment, atMs: number): ObservationPathPoint | null {
  const path = segment.path;
  if (path.length === 0) return null;
  if (path.length === 1 || atMs <= pathPointMs(path[0]!)) return path[0]!;
  const last = path[path.length - 1]!;
  if (atMs >= pathPointMs(last)) return last;

  for (let index = 1; index < path.length; index += 1) {
    const prev = path[index - 1]!;
    const curr = path[index]!;
    const prevMs = pathPointMs(prev);
    const currMs = pathPointMs(curr);
    if (atMs > currMs) continue;
    const span = currMs - prevMs;
    const ratio = span > 0 ? (atMs - prevMs) / span : 0;
    return {
      lat: prev.lat + (curr.lat - prev.lat) * ratio,
      lng: prev.lng + (curr.lng - prev.lng) * ratio,
      at: new Date(atMs).toISOString(),
    };
  }
  return last;
}

function sortPathPoints(path: readonly ObservationPathPoint[]): ObservationPathPoint[] {
  return path
    .filter((point) => Number.isFinite(point.lat) && Number.isFinite(point.lng) && Number.isFinite(new Date(point.at).getTime()))
    .slice()
    .sort((left, right) => pathPointMs(left) - pathPointMs(right));
}

function pathPointMs(point: ObservationPathPoint): number {
  return new Date(point.at).getTime();
}

function minutesFromSegments(segments: readonly ObservationSegment[], kind: ObservationSegmentKind): number {
  let totalMs = 0;
  for (const segment of segments) {
    if (segment.kind !== kind) continue;
    totalMs += Math.max(0, new Date(segment.endAt).getTime() - new Date(segment.startAt).getTime());
  }
  return Math.round(totalMs / 60_000);
}

function toPathPoint(point: ObservationGpsPoint): ObservationPathPoint {
  return {
    lat: point.latitude,
    lng: point.longitude,
    at: new Date(point.recordedAt).toISOString(),
  };
}

function fromPathPoint(point: ObservationPathPoint): { latitude: number; longitude: number } {
  return { latitude: point.lat, longitude: point.lng };
}

function validGpsPoint(point: ObservationGpsPoint): boolean {
  return Number.isFinite(point.latitude) && Math.abs(point.latitude) <= 90
    && Number.isFinite(point.longitude) && Math.abs(point.longitude) <= 180
    && Number.isFinite(new Date(point.recordedAt).getTime());
}
