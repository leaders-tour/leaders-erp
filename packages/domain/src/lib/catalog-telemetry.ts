export interface TelemetryPolicy {
    requireDeviceIdentity: boolean;
    defaultRadiusM: number | null;
    maxGapMinutes: number;
    maxSpeedKmh: number;
    maxAccuracyM: number | null;
    minSamples: number | null;
    boundaryToleranceMinutes: number | null;
    maxRangeWidthMinutes: number | null;
    representative: 'NONE' | 'MIDPOINT';
    allowMissingAccuracy: boolean;
    overlap: 'REVIEW' | 'PREFER_CHILD';
    recentWeight: number | null;
    recentDays: number | null;
    stopRadiusM: number;
    stopMinMinutes: number;
}
export const telemetryReviewDraft: TelemetryPolicy = { requireDeviceIdentity: true, defaultRadiusM: 150, maxGapMinutes: 10, maxSpeedKmh: 200, maxAccuracyM: null, minSamples: null, boundaryToleranceMinutes: null, maxRangeWidthMinutes: null, representative: 'NONE', allowMissingAccuracy: false, overlap: 'REVIEW', recentWeight: null, recentDays: null, stopRadiusM: 50, stopMinMinutes: 5 };
export interface TelemetryPoint {
    eventId: string;
    at: number | null;
    lat: number | null;
    lng: number | null;
    accuracyM: number | null;
    deviceId: string | null;
    sourceUserId: string | null;
}
export interface TelemetryRawEvent {
    source: string;
    eventId: string;
    raw: unknown;
    startedAt: number | null;
    endedAt: number | null;
    lat: number | null;
    lng: number | null;
    deviceId: string | null;
    sourceUserId: string | null;
    sourceCreatedAt: string | null;
    sourceReceivedAt: string | null;
    points: TelemetryPoint[];
}
export interface TelemetryPlace {
    id: string;
    version: number;
    name: string;
    type: string;
    lat: number | null;
    lng: number | null;
    radiusM: number | null;
    minStayMinutes: number | null;
    mode: 'STAY' | 'PASS' | null;
    parentPlaceId: string | null;
    factHash: string;
}
export type TelemetryRange = {
    min: number;
    max: number;
};
export function telemetryCoordinate(lat: unknown, lng: unknown): boolean { return typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180; }
export function telemetryDistance(a: {
    lat: number;
    lng: number;
}, b: {
    lat: number;
    lng: number;
}) { const rad = Math.PI / 180, dlat = (b.lat - a.lat) * rad, dlng = (b.lng - a.lng) * rad; const h = Math.sin(dlat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dlng / 2) ** 2; return 6371000 * 2 * Math.asin(Math.min(1, Math.sqrt(h))); }
export function telemetryQuality(points: TelemetryPoint[], p: TelemetryPolicy) {
    const reasons = new Set<string>();
    let distance = 0;
    let maxGap = 0;
    if (p.minSamples == null)
        reasons.add('SAMPLE_POLICY_UNSET');
    else if (points.length < p.minSamples)
        reasons.add('TOO_FEW_POINTS');
    if (p.maxAccuracyM == null)
        reasons.add('ACCURACY_POLICY_UNSET');
    for (const [i, point] of points.entries()) {
        if (!telemetryCoordinate(point.lat, point.lng) || point.at == null || !Number.isFinite(point.at)) {
            reasons.add('INVALID_POINT');
            continue;
        }
        if (p.requireDeviceIdentity && !point.deviceId)
            reasons.add('DEVICE_ID_UNAVAILABLE');
        if (point.accuracyM == null) {
            if (!p.allowMissingAccuracy)
                reasons.add('ACCURACY_MISSING');
        }
        else if (point.accuracyM < 0 || p.maxAccuracyM != null && point.accuracyM > p.maxAccuracyM)
            reasons.add('LOW_ACCURACY');
        const prev = points[i - 1];
        if (!prev || prev.at == null || !telemetryCoordinate(prev.lat, prev.lng))
            continue;
        const dt = point.at - prev.at;
        if (dt < 0)
            reasons.add('TIME_ORDER');
        const d = telemetryDistance(prev as {
            lat: number;
            lng: number;
        }, point as {
            lat: number;
            lng: number;
        });
        if (dt === 0 && d > 0)
            reasons.add('SAME_TIME_CONFLICT');
        if (dt > 0 && d / dt * 3600 > p.maxSpeedKmh)
            reasons.add('JUMP');
        if (dt > p.maxGapMinutes * 60000)
            reasons.add('GAP');
        maxGap = Math.max(maxGap, dt / 60000);
        if (dt > 0 && dt <= p.maxGapMinutes * 60000)
            distance += d;
    }
    return { reasons: [...reasons], distanceKm: reasons.size ? null : distance / 1000, maxGapMinutes: maxGap };
}
export function analyzeTelemetryVisit(events: TelemetryRawEvent[], places: TelemetryPlace[], p: TelemetryPolicy, primary?: {
    source: string;
    eventId: string;
} | null) {
    const chosen = primary ? events.filter(e => e.source === primary.source && e.eventId === primary.eventId) : events.length === 1 ? events : [];
    const pointRows = chosen.flatMap(e => e.points);
    const start = chosen.length ? Math.min(...chosen.map(e => e.startedAt ?? Infinity)) : Infinity, end = chosen.length && chosen.every(e => e.endedAt != null) ? Math.max(...chosen.map(e => e.endedAt!)) : Infinity;
    const quality = telemetryQuality(pointRows.filter(row => row.at == null || row.at >= start - p.maxGapMinutes * 60000 && row.at <= end + p.maxGapMinutes * 60000), p);
    const flags = new Set(quality.reasons);
    if (!Number.isFinite(start))
        flags.add('SOURCE_TIME_MISSING');
    if (!chosen.length)
        flags.add(events.length > 1 ? 'MULTI_TRACK_REVIEW_REQUIRED' : 'EVIDENCE_MISSING');
    const rawStart = chosen.length ? Math.min(...chosen.map(e => e.startedAt ?? Infinity)) : null, rawEnd = chosen.length && chosen.every(e => e.endedAt != null) ? Math.max(...chosen.map(e => e.endedAt!)) : null;
    if (rawEnd == null)
        flags.add('UNFINISHED');
    if (rawStart != null && rawEnd != null && rawEnd < rawStart)
        flags.add('TIME_ORDER');
    const points = pointRows.filter(row => row.at != null && telemetryCoordinate(row.lat, row.lng)).slice().sort((a, b) => a.at! - b.at! || a.eventId.localeCompare(b.eventId));
    const candidates: Array<{
        place: TelemetryPlace;
        arrival: TelemetryRange | null;
        departure: TelemetryRange | null;
        reasons: string[];
        dwellMinMinutes: number;
        insideCount: number;
    }> = [];
    for (const place of places) {
        if (place.type === 'AREA' || !telemetryCoordinate(place.lat, place.lng))
            continue;
        const radius = place.radiusM ?? p.defaultRadiusM;
        if (radius == null)
            continue;
        const within = points.map(row => telemetryDistance(row as {
            lat: number;
            lng: number;
        }, place as {
            lat: number;
            lng: number;
        }) <= radius);
        const indices = within.flatMap((yes, i) => yes && points[i]!.at! >= start && points[i]!.at! <= end ? [i] : []);
        if (!indices.length)
            continue;
        const first = indices[0]!, last = indices.at(-1)!;
        let beforeIndex = first - 1, afterIndex = last + 1;
        while (beforeIndex >= 0 && within[beforeIndex])
            beforeIndex--;
        while (afterIndex < points.length && within[afterIndex])
            afterIndex++;
        const before = points[beforeIndex], after = points[afterIndex];
        const arrival = before ? { min: before.at!, max: points[first]!.at! } : null, departure = after ? { min: points[last]!.at!, max: after.at! } : null;
        const reasons = [...flags];
        if (!arrival || !departure)
            reasons.push('BOUNDARY_MISSING');
        if (indices.some((value, i) => i && value !== indices[i - 1]! + 1))
            reasons.push('MULTIPLE_PASSES');
        const dwell = (points[last]!.at! - points[first]!.at!) / 60000;
        if (!place.mode)
            reasons.push('PLACE_RULE_MISSING');
        if (place.mode === 'STAY' && (place.minStayMinutes == null || dwell < place.minStayMinutes))
            reasons.push(place.minStayMinutes == null ? 'STAY_RULE_MISSING' : 'INSUFFICIENT_STAY');
        if (arrival && departure && (p.maxRangeWidthMinutes == null || Math.max(arrival.max - arrival.min, departure.max - departure.min) > p.maxRangeWidthMinutes * 60000))
            reasons.push(p.maxRangeWidthMinutes == null ? 'TIME_RANGE_POLICY_UNSET' : 'TIME_RANGE_TOO_WIDE');
        candidates.push({ place, arrival, departure, reasons: [...new Set(reasons)], dwellMinMinutes: dwell, insideCount: indices.length });
    }
    let eligible = candidates;
    if (p.overlap === 'PREFER_CHILD' && eligible.length > 1)
        eligible = eligible.filter(row => !eligible.some(child => child.place.parentPlaceId === row.place.id));
    const selected = eligible.length === 1 ? eligible[0]! : null;
    return { status: selected && !selected.reasons.length ? 'CONFIRMED' : candidates.length ? 'REVIEW' : 'UNLINKED', placeId: selected && !selected.reasons.length ? selected.place.id : null, arrival: selected?.arrival ?? null, departure: selected?.departure ?? null, candidates, quality: { ...quality, reasons: [...flags] }, rawStart: Number.isFinite(rawStart) ? rawStart : null, rawEnd, rawPoints: pointRows, displayPoints: points.filter((_, i) => i === 0 || i === points.length - 1 || i % Math.max(1, Math.ceil(points.length / 300)) === 0), displaySimplified: points.length > 300 };
}
export function telemetryElapsed(departure: TelemetryRange | null, arrival: TelemetryRange | null) { if (!departure || !arrival)
    return null; const value = { min: (arrival.min - departure.max) / 60000, max: (arrival.max - departure.min) / 60000 }; return value.min >= 0 && value.max >= value.min ? value : null; }
export interface TelemetryStop {
    id: string;
    start: number;
    end: number;
    reason: 'MEAL' | 'SIGHTSEEING' | 'FUEL' | 'TRAFFIC' | 'UNCLASSIFIED' | 'OTHER';
    confirmed: boolean;
    separate: boolean;
    executionId: string | null;
}
export function telemetryStops(stops: TelemetryStop[], start: number, end: number) {
    for (const stop of stops) {
        if (!Number.isFinite(stop.start) || !Number.isFinite(stop.end) || stop.start < start || stop.end > end || stop.end <= stop.start)
            throw Error('INVALID_STOP_RANGE');
        if (stop.separate && stop.reason === 'UNCLASSIFIED')
            throw Error('UNCLASSIFIED_STOP_CANNOT_SEPARATE');
        if (stop.separate && !stop.confirmed)
            throw Error('UNCONFIRMED_STOP_CANNOT_SEPARATE');
    }
    const selected = stops.filter(s => s.confirmed && s.separate).map(s => [s.start, s.end] as [
        number,
        number
    ]).sort((a, b) => a[0] - b[0]);
    const union: Array<[
        number,
        number
    ]> = [];
    for (const interval of selected) {
        const last = union.at(-1);
        if (last && interval[0] <= last[1])
            last[1] = Math.max(last[1], interval[1]);
        else
            union.push([...interval]);
    }
    return { minutes: union.reduce((sum, [a, b]) => sum + (b - a) / 60000, 0), union, stopIds: stops.filter(s => s.confirmed && s.separate).map(s => s.id) };
}
export function telemetryReplay(points: TelemetryPoint[], p: TelemetryPolicy) { const chunks: Array<{
    kind: 'MOVE' | 'GAP' | 'STOP_CANDIDATE';
    start: number;
    end: number;
    points: TelemetryPoint[];
}> = []; for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!;
    if (a.at == null || b.at == null || b.at <= a.at || !telemetryCoordinate(a.lat, a.lng) || !telemetryCoordinate(b.lat, b.lng))
        continue;
    const duration = (b.at - a.at) / 60000;
    const kind = duration > p.maxGapMinutes ? 'GAP' : duration >= p.stopMinMinutes && telemetryDistance(a as {
        lat: number;
        lng: number;
    }, b as {
        lat: number;
        lng: number;
    }) <= p.stopRadiusM ? 'STOP_CANDIDATE' : 'MOVE';
    chunks.push({ kind, start: a.at, end: b.at, points: [a, b] });
} return chunks; }
function weightedMedian(values: Array<{
    value: number;
    weight: number;
}>) { if (!values.length)
    return null; const rows = values.slice().sort((a, b) => a.value - b.value), mid = rows.reduce((sum, r) => sum + r.weight, 0) / 2; let total = 0; for (const row of rows) {
    total += row.weight;
    if (total >= mid)
        return row.value;
} return rows.at(-1)!.value; }
export interface TelemetryMeasure {
includeLine?:boolean;
    timeOrigin?: 'GPS' | 'HUMAN';
    distanceOrigin?: 'GPS' | 'HUMAN';
    id: string;
    valid: boolean;
    includeTime: boolean;
    includeDistance: boolean;
    elapsed: TelemetryRange | null;
    moving: TelemetryRange | null;
    distanceKm: number | null;
    at: number;
    direction: 'FORWARD' | 'REVERSE';
    vehicle: string | null;
    variant: string | null;
}
export function resolveTelemetryEstimate(input: {
    observations: TelemetryMeasure[];
    vehicle: string | null;
    variant: string | null;
    timeBasis: 'ELAPSED' | 'MOVING';
    allowReverse: boolean;
    manualTime: number | null;
    manualDistance: number | null;
    mode: 'AUTO' | 'MANUAL';
    bufferMinutes: number;
    policy: TelemetryPolicy;
    now: number;
}) {
    const p = input.policy;
    const valid = input.observations.filter(r => r.valid && r.vehicle === input.vehicle && r.variant === input.variant);
    const forward = valid.filter(r => r.direction === 'FORWARD'), reverse = valid.filter(r => r.direction === 'REVERSE');
    const times = (rows: TelemetryMeasure[]) => rows.filter(r => r.includeTime && (input.timeBasis === 'MOVING' ? r.moving : r.elapsed));
    const distances = (rows: TelemetryMeasure[]) => rows.filter(r => r.includeDistance && r.distanceKm != null);
    const ft = times(forward), fd = distances(forward), timeRows = ft.length ? ft : input.allowReverse ? times(reverse) : [], distanceRows = fd.length ? fd : input.allowReverse ? distances(reverse) : [];
    const weight = (r: TelemetryMeasure) => p.recentWeight != null && p.recentDays != null && r.at >= input.now - p.recentDays * 86400000 ? p.recentWeight : 1;
    const range = timeRows.length ? { min: weightedMedian(timeRows.map(r => ({ value: (input.timeBasis === 'MOVING' ? r.moving : r.elapsed)!.min, weight: weight(r) })))!, max: weightedMedian(timeRows.map(r => ({ value: (input.timeBasis === 'MOVING' ? r.moving : r.elapsed)!.max, weight: weight(r) })))! } : null;
    const observedDistance = weightedMedian(distanceRows.map(r => ({ value: r.distanceKm!, weight: weight(r) })));
    const useManualTime = input.mode === 'MANUAL' || !range, useManualDistance = input.mode === 'MANUAL' || observedDistance == null;
    const timeRange = useManualTime ? input.manualTime == null ? null : { min: input.manualTime, max: input.manualTime } : range;
    const timeSource = useManualTime ? input.manualTime == null ? 'UNKNOWN' : 'MANUAL_FIXED' : ft.length ? 'FORWARD_OBSERVED' : 'REVERSE_TEMPORARY';
    const distanceKm = useManualDistance ? input.manualDistance : observedDistance;
    const distanceSource = useManualDistance ? input.manualDistance == null ? 'UNKNOWN' : 'MANUAL_FIXED' : fd.length ? 'FORWARD_OBSERVED' : 'REVERSE_TEMPORARY';
    const lineRows=forward.filter(r=>r.includeLine);
    return {lineCount:lineRows.length,lineSampleIds:lineRows.map(r=>r.id), timeBasis: input.timeBasis, timeRange, plannedRange: timeRange ? { min: timeRange.min + input.bufferMinutes, max: timeRange.max + input.bufferMinutes } : null, representativeMinutes: timeRange && p.representative === 'MIDPOINT' ? (timeRange.min + timeRange.max) / 2 : null, timeSource, distanceKm, distanceSource, timeCount: timeRows.length, distanceCount: distanceRows.length, movingCount: timeRows.filter(r => r.moving).length, bufferMinutes: input.bufferMinutes, mapAdapter: { state: 'UNINTEGRATED', value: null }, policyMethod: 'INTERVAL_WEIGHTED_MEDIAN_V1', origins: { time: { gps: timeRows.filter(r => r.timeOrigin !== 'HUMAN').length, human: timeRows.filter(r => r.timeOrigin === 'HUMAN').length }, distance: { gps: distanceRows.filter(r => r.distanceOrigin !== 'HUMAN').length, human: distanceRows.filter(r => r.distanceOrigin === 'HUMAN').length } }, sampleIds: { time: timeRows.map(r => r.id), distance: distanceRows.map(r => r.id) } };
}
