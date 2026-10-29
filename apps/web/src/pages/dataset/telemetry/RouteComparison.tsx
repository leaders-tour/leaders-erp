import { useEffect, useState } from 'react';
import { useTelemetryEstimate } from '../../../features/dataset/catalog-telemetry-hooks';
import { minuteRange, type Segment } from './types';
import type { MapTrack } from './TelemetryMap';
export const routeColors = ['#7055e7', '#12836b', '#c26220', '#2462b1', '#b1437c'];
export interface ComparisonRoute { entityId: string; content: Record<string, unknown>; }
export function routeTracks(routes: ComparisonRoute[], segments: Segment[], visible: string[]): MapTrack[] {
    return routes.flatMap((route, i) => visible.includes(route.entityId) ? segments.filter(s => s.content.routeBinding?.routeId === route.entityId).map((s, n) => ({ id: s.id, label: `${String(route.content.name ?? '등록 경로')} · 기록 ${n + 1}`, color: routeColors[i % routeColors.length]!, points: s.content.rawPath })) : []);
}
function range(value: unknown) { if (value && typeof value === 'object' && 'min' in value && 'max' in value && typeof value.min === 'number' && typeof value.max === 'number') return { min: value.min, max: value.max }; return null; }
export function RouteComparisonCard({ route, color, visible, selected, segments, filters, stamp, onVisibility, onSelect }: {
    route: ComparisonRoute; color: string; visible: boolean; selected: boolean; segments: Segment[]; filters: Record<string, unknown>; stamp: string; onVisibility: () => void; onSelect: () => void;
}) {
    const [read] = useTelemetryEstimate(), [estimate, setEstimate] = useState<Record<string, unknown> | null>(null), [error, setError] = useState(false);
    const filterKey = JSON.stringify(filters);
    useEffect(() => { let active = true; setEstimate(null); setError(false); void read({ variables: { routeId: route.entityId, filters: JSON.parse(filterKey) } }).then(response => { if (active) { setError(!!response.error); setEstimate(response.data?.catalogTelemetryEstimate ?? null); } }).catch(() => { if (active) setError(true); }); return () => { active = false; }; }, [read, route.entityId, filterKey, stamp]);
    const observations = segments.filter(s => s.content.routeBinding?.routeId === route.entityId);
    return <article className={'op-route-card ' + (selected ? 'is-selected' : '')} data-route-card={route.entityId} style={{ borderLeftColor: color }}>
        <div className="op-section-title"><button type="button" className="op-route-focus" aria-pressed={selected} onClick={onSelect}>{String(route.content.name ?? '등록 경로')}</button><label><input aria-label={`${String(route.content.name ?? '등록 경로')} 지도 표시`} type="checkbox" checked={visible} onChange={onVisibility}/>지도 표시</label></div>
        <button type="button" className="op-route-summary" onClick={onSelect}><b>{estimate ? minuteRange(range(estimate.plannedRange)) : error ? '조회 실패' : '예상값 조회 중…'}</b><span>{typeof estimate?.distanceKm === 'number' ? estimate.distanceKm.toFixed(1) + 'km' : '거리 미정'}</span></button>
        <p>{observations.length}개 이동 기록 · 현재 근거 {observations.filter(s => s.effectiveValid).length}개</p>
        {estimate && <small>{({ FORWARD_OBSERVED: '동일 방향 기록', REVERSE_TEMPORARY: '반대 방향 임시 참고', MANUAL_FIXED: '수동 고정', UNKNOWN: '시간 미정' } as Record<string, string>)[String(estimate.timeSource)] ?? '근거 확인 필요'} · 시간 표본 {String(estimate.timeCount ?? 0)}회 / 거리 표본 {String(estimate.distanceCount ?? 0)}회</small>}
        {visible && !observations.length && <small>연결된 GPS 선형이 없습니다.</small>}
    </article>;
}
