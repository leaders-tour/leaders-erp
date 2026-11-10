import { gql, useQuery } from '@apollo/client';
import type { TelemetryRange } from '@tour/domain';
import { clock, day, minuteRange, type Occurrence } from './types';

const VISIT_IMPACT = gql`
    query CatalogTelemetryVisitDecisionPreview($input: JSON!) {
        catalogTelemetryVisitDecisionPreview(input: $input)
    }
`;

interface MovementImpact {
    fromId: string;
    toId: string;
    fromPlaceId: string;
    toPlaceId: string;
    departure: TelemetryRange | null;
    arrival: TelemetryRange | null;
    elapsed: TelemetryRange | null;
    change: 'ADDED' | 'REMOVED' | 'RECHECKED';
    held: boolean;
}

interface VisitImpact {
    movements: MovementImpact[];
    derivation: string | null;
}

const changes = { ADDED: '새로 연결', REMOVED: '연결 제외', RECHECKED: '다시 판정' };
const taskLabels: Record<string, string> = {
    PENDING: '이동 재판정 대기',
    SUCCEEDED: '이동 재판정 완료',
    REVIEW_REQUIRED: '이동 재판정 재검토 필요',
    FAILED: '이동 재판정 실패',
};

function timeRange(value: TelemetryRange | null) {
    if (!value) return '미확인';
    const first = `${day(value.min)} ${clock(value.min)}`;
    if (value.min === value.max) return first;
    const last = day(value.min) === day(value.max) ? clock(value.max) : `${day(value.max)} ${clock(value.max)}`;
    return `${first}~${last}`;
}

export function VisitMovementPreview({ visit, policyVersion, placeId, dirty, placeName }: {
    visit: Occurrence;
    policyVersion?: number;
    placeId: string;
    dirty: boolean;
    placeName: (id: string) => string;
}) {
    const { data, loading, error, refetch } = useQuery<{ catalogTelemetryVisitDecisionPreview: VisitImpact }>(VISIT_IMPACT, {
        skip: !policyVersion || !visit.latestEvidence,
        fetchPolicy: 'network-only',
        variables: { input: {
            id: visit.id, expectedEvidence: visit.latestEvidence, expectedDecision: visit.latestDecision,
            policyVersion, fields: dirty ? { placeId: placeId || null, hold: false } : {},
            reset: [], reason: '이동 영향 미리보기',
        } },
    });
    const impact = data?.catalogTelemetryVisitDecisionPreview;
    return <section className="op-panel op-movement op-visit-movement">
        <div className="op-section-title">
            <h2>{dirty ? '연결 변경 · 이동 구간 미리보기' : '이 방문의 인접 이동 구간'}</h2>
            {!loading && !error && impact?.derivation && <span className="op-badge purple">
                {taskLabels[impact.derivation] ?? '이동 재판정 상태 확인 필요'}
            </span>}
        </div>
        {!policyVersion || !visit.latestEvidence ? <p className="op-muted">판정 기준 또는 GPS 근거를 확인해주세요.</p> :
            loading ? <p role="status">인접 이동 구간을 확인하는 중입니다.</p> :
            error ? <p role="alert">이동 구간을 확인하지 못했습니다. <button type="button" className="op-button" onClick={() => void refetch().catch(() => {})}>다시 조회</button></p> :
            impact?.movements.length ? <ul className="op-visit-impact-list">
                {impact.movements.map(movement => <li key={`${movement.fromId}:${movement.toId}`}>
                    <strong>{placeName(movement.fromPlaceId)} → {placeName(movement.toPlaceId)}</strong>
                    {dirty && <span className="op-badge purple">{changes[movement.change]}</span>}
                    <small>출발 {timeRange(movement.departure)} · 도착 {timeRange(movement.arrival)} · 경과 {minuteRange(movement.elapsed)}</small>
                    {movement.held && <small>보류된 방문이 있어 집계에서 제외됩니다.</small>}
                </li>)}
            </ul> : <p className="op-muted">이 기록과 연결할 수 있는 앞뒤 방문이 없습니다.</p>}
        {dirty && <p className="op-muted">저장 전 예상 범위입니다. 실제 이동시간·거리·이동선의 집계 여부는 재판정에서 확인합니다.</p>}
    </section>;
}
