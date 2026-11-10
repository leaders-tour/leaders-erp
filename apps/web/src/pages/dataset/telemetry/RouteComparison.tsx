import type { TelemetryRange } from '@tour/domain';
import type { SourceSummary } from '../../../features/dataset/catalog-workspace-hooks';
import { minuteRange, type Segment } from './types';

export type ComparisonRoute = SourceSummary;

export function routeName(route: ComparisonRoute) {
    return String(route.content.name ?? '등록 경로');
}

export function routeRecords(route: ComparisonRoute, segments: Segment[]) {
    return segments.filter(segment => segment.content.routeBinding?.routeId === route.entityId &&
        segment.content.routeBinding.direction === 'FORWARD');
}

export function needsRouteReview(segment: Segment) {
    return !segment.content.routeBinding || !segment.effectiveValid || segment.classificationNeedsReview;
}

export function asRange(value: unknown): TelemetryRange | null {
    if (value && typeof value === 'object' && 'min' in value && 'max' in value &&
        typeof value.min === 'number' && typeof value.max === 'number')
        return { min: value.min, max: value.max };
    return null;
}

export function recordElapsed(segment: Segment) {
    const { manual, elapsed } = segment.content;
    return manual.elapsed ? asRange(manual.elapsed.value) : elapsed;
}

function median(values: number[]) {
    const sorted = values.slice().sort((left, right) => left - right);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export function RouteComparisonCard({ route, segments, onOpen, selected }: {
    route: ComparisonRoute;
    segments: Segment[];
    onOpen: (trigger: HTMLButtonElement) => void;
    selected: boolean;
}) {
    const included = routeRecords(route, segments).filter(segment => !needsRouteReview(segment));
    const elapsed = included.flatMap(segment => {
        const value = recordElapsed(segment);
        return value && !segment.content.manual.timeExcluded?.value &&
            (segment.content.autoIncludeTime || segment.content.manual.elapsed?.value != null) ? [value] : [];
    });
    const distance = included.flatMap(segment => {
        const { manual, distanceKm } = segment.content;
        const value = manual.distanceKm ? manual.distanceKm.value : distanceKm;
        return typeof value === 'number' && !manual.distanceExcluded?.value &&
            (segment.content.autoIncludeDistance || manual.distanceKm?.value != null) ? [value] : [];
    });
    const midpoint = elapsed.length ? { min: median(elapsed.map(row => row.min)), max: median(elapsed.map(row => row.max)) } : null;
    const observed = elapsed.length ? { min: Math.min(...elapsed.map(row => row.min)), max: Math.max(...elapsed.map(row => row.max)) } : null;
    return <article className="op-route-result-row" data-route-card={route.entityId} data-selected={selected}>
        <div className="op-route-card-heading">
            <h3>{routeName(route)}</h3>
            <div className="op-route-card-metric">
                <span>실제 소요시간</span>
                <strong className="op-route-result-time">{midpoint ? minuteRange(midpoint) : '시간 미확인'}</strong>
            </div>
        </div>
        <div className="op-route-card-footer">
            <div className="op-route-card-evidence">
                <p className="op-route-result-evidence">{elapsed.length === 1 ? '기록 1건에서 걸린 시간' :
                    elapsed.length > 1 ? `기록 ${elapsed.length}건의 가운데 값` : '집계할 시간 근거 없음'}</p>
                <details>
                    <summary className="op-route-chevron">집계 정보</summary>
                    <dl>
                        <div><dt>경과시간 범위</dt><dd>{minuteRange(observed)}</dd></div>
                        <div><dt>거리 중앙값</dt><dd>{distance.length ? `${median(distance).toFixed(1)} km (${distance.length}건)` : '미정'}</dd></div>
                    </dl>
                </details>
            </div>
            <button type="button" className="op-button" aria-expanded={selected} aria-controls={selected ? 'op-route-detail' : undefined}
                aria-label={`이동 기록 보기 ${included.length}건`} onClick={event => onOpen(event.currentTarget)}>
                이동 기록 보기 <span className="op-route-count" aria-hidden="true">{included.length}</span>
            </button>
        </div>
    </article>;
}
