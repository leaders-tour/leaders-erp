import { useRef, useState, type ReactNode } from 'react';
import { RouteComparisonCard, type ComparisonRoute } from './RouteComparison';
import type { Segment } from './types';

export interface RoutePair { from: string; to: string }

export function RouteRecordSearch({
    pair, recent, places, placeName, onSearch, routes, segments, period, team, periodLimited,
    onClearPeriod, reviewCount, review, loading, failed, onRetry, detail, map, selectedRouteId,
}: {
    pair?: RoutePair;
    recent: RoutePair[];
    places: { id: string; name: string }[];
    placeName: (id: string) => string;
    onSearch: (pair: RoutePair) => boolean;
    routes: { route: ComparisonRoute; onOpen: (trigger: HTMLButtonElement) => void }[];
    segments: Segment[];
    period: ReactNode;
    team: ReactNode;
    detail: ReactNode;
    map: ReactNode;
    selectedRouteId?: string;
    periodLimited: boolean;
    onClearPeriod: () => void;
    reviewCount: number;
    review: ReactNode;
    loading: boolean;
    failed: boolean;
    onRetry: () => void;
}) {
    const [from, setFrom] = useState(pair?.from ?? '');
    const [to, setTo] = useState(pair?.to ?? '');
    const fromInput = useRef<HTMLSelectElement>(null);
    const pairLabel = (value: RoutePair) => `${placeName(value.from)} → ${placeName(value.to)}`;

    return <div className="op-route-search" data-detail-open={!!detail}>
        <form className="op-route-search-form" aria-label="검색 조건" onSubmit={event => {
            event.preventDefault();
            if (from && to && onSearch({ from, to })) {
                event.currentTarget.querySelectorAll('details[open]').forEach(item => item.removeAttribute('open'));
            }
        }}>
            <div className="op-route-search-heading"><h2>검색 조건</h2>
            {!!recent.length && <div className="op-route-search-recent" aria-label="최근 기록이 있는 구간">
                <span>최근</span>
                <div className="op-route-chip-list">{recent.map(item => <button type="button"
                    key={JSON.stringify(item)} aria-pressed={from === item.from && to === item.to}
                    onClick={() => { setFrom(item.from); setTo(item.to); }}>
                    {pairLabel(item)}
                </button>)}</div>
            </div>}
            </div>
            <div className="op-route-search-fields">
                <label>출발지<select ref={fromInput} value={from} onChange={event => setFrom(event.target.value)} required>
                    <option value="">출발지 선택</option>
                    {places.map(place => <option key={place.id} value={place.id}>{place.name}</option>)}
                </select></label>
                <label>도착지<select value={to} onChange={event => setTo(event.target.value)} required>
                    <option value="">도착지 선택</option>
                    {places.map(place => <option key={place.id} value={place.id}>{place.name}</option>)}
                </select></label>
            </div>
            <div className="op-route-search-actions">
                <details className="op-route-advanced">
                    <summary className="op-route-chevron">상세 조건</summary>
                    <div className="op-route-search-filters">{period}{team}</div>
                </details>
                <button className="op-route-search-primary" type="submit">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                        <circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>
                    </svg>검색
                </button>
            </div>
        </form>


        <div className="op-route-workspace" data-has-map={!!map}>
            {map}
            <div className="op-route-side">
            <section className="op-route-results" hidden={!!detail} aria-label="이동 기록 조회 결과">
                <div className="op-route-results-header">
                    <div>
                        <p className="op-route-search-kicker">{pair ? '조회 결과' : '조회 조건'}</p>
                        <h2>{pair ? pairLabel(pair) : '어느 구간의 기록을 찾으세요?'}</h2>
                    </div>
                </div>
                {loading ? <p role="status">이동 기록을 불러오는 중이에요.</p> : failed ? <div className="op-route-empty" role="alert">
                    <p>이동 기록을 불러오지 못했어요.</p>
                    <button type="button" className="op-button" onClick={onRetry}>다시 조회</button>
                </div> : pair && <>
                    {routes.length > 0 ? <>
                        <p role="status" className="op-route-search-hint">확인된 경로 {routes.length}개</p>
                        {routes.map(({ route, onOpen }) =>
                            <RouteComparisonCard key={route.entityId} route={route} segments={segments} onOpen={onOpen} selected={selectedRouteId === route.entityId}/>
                        )}
                    </> : <div className="op-route-empty" role="status">
                        <h3>{reviewCount ? '확인된 이동 기록이 없어요.' : '선택한 조건의 이동 기록이 없어요.'}</h3>
                        {reviewCount > 0 && <p>아래에서 확인이 필요한 기록을 열 수 있어요.</p>}
                        <button type="button" className="op-button" onClick={periodLimited ? onClearPeriod : () => fromInput.current?.focus()}>
                            {periodLimited ? '전체 기간 보기' : '다른 구간 선택'}
                        </button>
                    </div>}
                    {reviewCount > 0 && review}
                </>}
            </section>
            {detail}
            </div>
        </div>
    </div>;
}
