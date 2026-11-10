import { useEffect, useState } from 'react';
import { useTelemetryEstimate } from '../../../features/dataset/catalog-telemetry-hooks';
import { RouteProfile } from '../TelemetryTechnicalWorkspace';
import { asRange, routeName, type ComparisonRoute } from './RouteComparison';
import { minuteRange } from './types';

type Plan = (operation: string, payload: Record<string, unknown>, title: string) => Promise<void>;

export function RouteEstimatePanel({ route, filters, stamp, plan, canEdit, reason, onReason }: {
    route: ComparisonRoute;
    filters: Record<string, unknown>;
    stamp: string;
    plan: Plan;
    canEdit: boolean;
    reason: string;
    onReason: (value: string) => void;
}) {
    const profile = route.content.telemetryProfile as {
        vehicle: string | null;
        bufferMinutes: number;
    } | null | undefined;
    const [buffer, setBuffer] = useState(String(profile?.bufferMinutes ?? 0));
    const [read] = useTelemetryEstimate();
    const [request, setRequest] = useState(0);
    const [result, setResult] = useState<{ key: string; data?: Record<string, unknown>; error?: string }>();
    const filterKey = JSON.stringify(filters);
    const key = JSON.stringify([filterKey, stamp, route.entityId, route.currentVersionNumber, request]);
    useEffect(() => {
        let active = true;
        void read({ variables: { routeId: route.entityId, filters: JSON.parse(filterKey) } }).then(response => {
            if (!active) return;
            if (response.error) setResult({ key, error: response.error.message });
            else setResult({ key, data: response.data?.catalogTelemetryEstimate });
        }).catch((error: Error) => { if (active) setResult({ key, error: error.message }); });
        return () => { active = false; };
    }, [read, route.entityId, filterKey, key]);

    const current = result?.key === key ? result : undefined;
    const estimate = current?.data;
    const base = asRange(estimate?.timeRange);
    const extra = buffer.trim() && Number.isFinite(Number(buffer)) && Number(buffer) >= 0 && Number(buffer) <= 1440
        ? Number(buffer) : null;
    const proposed = base && extra !== null ? { min: base.min + extra, max: base.max + extra } : null;
    const source = ({FORWARD_OBSERVED:'동일 방향 실측',REVERSE_TEMPORARY:'반대 방향 임시 참고',MANUAL_FIXED:'수동 고정',UNKNOWN:'시간 미정'} as Record<string, string>)[String(estimate?.timeSource)];
    const scope = profile?.vehicle || '차종 미지정';
    const title = `${scope} 예상시간 규칙 저장`;

    return <section className="op-panel op-estimate">
        <h2>새 일정의 예상시간</h2>
        <p><strong>{routeName(route)}</strong> · {scope}</p>
        <p className="op-muted">기간과 여행팀은 미리보기의 조회 조건입니다. 저장은 선택한 경로의 예상시간 규칙에 적용됩니다.</p>
        {!current && <p role="status">예상값 조회 중…</p>}
        {current?.error && <p role="alert">{current.error} <button type="button" className="op-button" onClick={() => setRequest(value => value + 1)}>다시 조회</button></p>}
        {typeof estimate?.reason === 'string' && <p>{estimate.reason}</p>}
        <div className="op-estimate-number">
            <small>새 일정에 제안할 시간</small>
            <b>{minuteRange(proposed)}</b>
            {base && extra !== null && <span>{minuteRange(base)} + 여유 {extra}분</span>}
        </div>
        {estimate && source && <p>{source} · {estimate.timeBasis === 'MOVING' ? '확인 정차를 분리한 이동시간' : '구간 경과시간'} · 시간 표본 {String(estimate.timeCount ?? 0)}회 · 거리 표본 {String(estimate.distanceCount ?? 0)}회</p>}
        <label>여유시간(분)<input type="number" min="0" max="1440" step="any" value={buffer} onChange={event => setBuffer(event.target.value)}/></label>
        {extra === null && <p role="alert">여유시간을 0~1440분으로 입력해주세요.</p>}
        {canEdit && <>
            <label>변경 사유<textarea value={reason} onChange={event => onReason(event.target.value)}/></label>
            <button type="button" className="op-button op-primary" disabled={!profile || extra === null || extra === profile.bufferMinutes || !reason.trim()}
                onClick={() => profile && extra !== null && void plan('GPS_ROUTE_PROFILE', {
                    routeId: route.entityId, expectedVersion: route.currentVersionNumber, values: { ...profile, bufferMinutes: extra },
                }, title)}>{title}</button>
            <RouteProfile row={route} plan={(operation, payload) => plan(operation, payload, title)} inspect={() => setRequest(value => value + 1)}/>
        </>}
    </section>;
}
