import type { TelemetryRawEvent, TelemetryRange, TelemetryPoint, TelemetryPlace, TelemetryPolicy } from '@tour/domain';
export interface ManualField<T> {
    value: T;
    employeeId: string;
    reason: string;
    at: string;
}
export interface Decision {
    placeId: string | null;
    place: TelemetryPlace | null;
    status: string;
    evidenceGeneration: number;
    arrival: TelemetryRange | null;
    departure: TelemetryRange | null;
    policyVersion: number;
    manual: Record<string, ManualField<unknown>>;
    auto: {
        candidates: Array<{
            place: TelemetryPlace;
            reasons: string[];
            arrival: TelemetryRange | null;
            departure: TelemetryRange | null;
        }>;
        quality: {
            reasons: string[];
        };
        rawPoints: TelemetryPoint[];
    };
}
export interface Occurrence {
    id: string;
    projectId: string;
    latestEvidence: number;
    latestDecision: number;
    needsReview: boolean;
    context: {
        vehicle: string | null;
        memberScope: string | null;
        resourceScope: string | null;
        rootUseId: string | null;
    };
    evidence: {
        events: TelemetryRawEvent[];
    } | null;
    decision: Decision | null;
}
export interface Segment {
    id: string;
    latestRevision: number;
    fromOccurrenceId: string;
    toOccurrenceId: string;
    effectiveValid: boolean;
    classificationNeedsReview: boolean;
    content: {
        from: {
            id: string;
            placeId: string;
        };
        to: {
            id: string;
            placeId: string;
        };
        arrival: TelemetryRange;
        departure: TelemetryRange;
        elapsed: TelemetryRange | null;
        moving: TelemetryRange | null;
        distanceKm: number | null;
        autoIncludeTime?: boolean;
        autoIncludeDistance?: boolean;
        rawPath: TelemetryPoint[];
        displayPath: TelemetryPoint[];
        displaySimplified: boolean;
        quality: {
            reasons: string[];
        };
        replay: Array<{
            kind: string;
            start: number;
            end: number;
            points: TelemetryPoint[];
        }>;
        manual: Record<string, ManualField<unknown>>;
        stops: Array<{
            id: string;
            start: number;
            end: number;
            reason: string;
            confirmed: boolean;
            separate: boolean;
            executionId: string | null;
        }>;
        routeBinding: {
            routeId: string;
            direction: string;
        } | null;
        stopReviewRequired: boolean;
    };
}
export interface Policy {
    version: number;
    status: string;
    content: {
        values: TelemetryPolicy;
    };
}
export interface Workspace {
    occurrences: Occurrence[];
    segments: Segment[];
    policies: Policy[];
    defaultReviewDraft: TelemetryPolicy;
    followups: Array<{
        id: string;
        kind: string;
        status: string;
    }>;
    hasMore: boolean;
    visitTotal: number;
    reviewTotal: number;
}
export const statusText: Record<string, string> = { CONFIRMED: '자동 연결', MANUAL: '수동 확인', UNLINKED: '미연결', HOLD: '검토 보류', REVIEW: '검토 필요', UNJUDGED: '미판정' };
export const reasonText: Record<string, string> = { DEVICE_ID_UNAVAILABLE: '기기 식별 정보 없음', ACCURACY_MISSING: 'GPS 정확도 미확인', GAP: 'GPS 기록 공백', TOO_FEW_POINTS: 'GPS 근거 부족', TIME_ORDER: '기록 시각 확인 필요', SAME_TIME_CONFLICT: '동일 시각의 위치 불일치', MULTI_TRACK: '여러 원천 기록 비교 필요', BOUNDARY_MISSING: '진입·이탈 근거 부족', LOW_ACCURACY: 'GPS 정확도 확인 필요', OVERLAP: '장소 판정 범위 겹침', PLACE_RULE_UNSET: '장소 판정 기준 확인 필요' };
export function reasonLabel(value: string) { return reasonText[value] ?? '판정 근거 확인 필요'; }
export function eventTimes(row: Occurrence | null) { const raw = row?.evidence?.events ?? []; return { start: raw[0]?.startedAt ?? null, end: raw[0]?.endedAt ?? null }; }
export function clock(at: number | null | undefined, zone = 'Asia/Ulaanbaatar') { return at == null ? '미확인' : new Intl.DateTimeFormat('ko-KR', { timeZone: zone, hour: '2-digit', minute: '2-digit', hour12: false }).format(at); }
export function day(at: number | null | undefined, zone = 'Asia/Ulaanbaatar') { return at == null ? '기록일 미확인' : new Intl.DateTimeFormat('ko-KR', { timeZone: zone, month: '2-digit', day: '2-digit' }).format(at); }
export function minuteRange(r: TelemetryRange | null | undefined) { return !r ? '미정' : r.min === r.max ? `${Math.round(r.min * 10) / 10}분` : `${Math.round(r.min * 10) / 10}~${Math.round(r.max * 10) / 10}분`; }
export function rawName(row: Occurrence | undefined, key: string, fallback: string) { const raw = row?.evidence?.events[0]?.raw; if (raw && typeof raw === 'object' && key in raw) {
    const value = (raw as Record<string, unknown>)[key];
    if (typeof value === 'string' && value.trim())
        return value;
} return fallback; }
