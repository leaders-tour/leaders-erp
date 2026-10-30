import {RawTransferReview} from './RawTransferReview';
import { RouteComparisonCard, routeColors, routeTracks } from './RouteComparison';
import { TimeCorrection, StopCorrection } from './OperatorCorrections';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { TelemetryPoint } from '@tour/domain';
import { useAuth } from '../../../features/auth/context';
import { usePlaceWorkspace } from '../../../features/dataset/place-workspace-hooks';
import { useCatalogSourceIndex, useCatalogWorkspaceCommands } from '../../../features/dataset/catalog-workspace-hooks';
import { useTelemetryWorkspace, useTelemetryPreview, useTelemetryEstimate, telemetryOptionalNumber } from '../../../features/dataset/catalog-telemetry-hooks';
import { useTelemetryViewState, filterTelemetryRequest } from '../../../features/dataset/telemetry-view-state';
import { TelemetryMap, type MapPlace } from './TelemetryMap';
import { clock, day, eventTimes, minuteRange, statusText, reasonLabel, rawName, type Occurrence, type Workspace, type Decision } from './types';
import { TelemetryTechnicalWorkspace, SegmentEditor } from '../TelemetryTechnicalWorkspace';
import { OperatorTimeline } from './OperatorTimeline';
function localDate(value: string) { if (!value)
    return ''; const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ulaanbaatar', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(value)); return ['year', 'month', 'day'].map(key => parts.find(p => p.type === key)?.value ?? '').join('-'); }
interface Proposal {
    id: string;
    status: string;
    before: Occurrence['decision'];
    after: Occurrence['decision'];
    message?: string;
    impact?: Array<{
        id: string;
    }>;
}
interface Preview {
    basisHash: string;
    canApply: boolean;
    rows: Proposal[];
    request: Record<string, unknown>;
}
const target = (r: Occurrence) => ({ id: r.id, expectedEvidence: r.latestEvidence, expectedDecision: r.latestDecision });
const cloneFilters = (filter: ReturnType<typeof filterTelemetryRequest>) => ({ ...filter });
export function TelemetryOperatorPage() { const { employee } = useAuth(); return <Operator key={employee?.id ?? 'unknown'}/>; }
function Operator() {
    const { employee } = useAuth(), [view, setView] = useTelemetryViewState(employee?.id ?? 'unknown'), placesQuery = usePlaceWorkspace(), routesQuery = useCatalogSourceIndex('ROUTE'), commands = useCatalogWorkspaceCommands();
    const [page, setPage] = useState<'visits' | 'routes' | 'rules'>(view.tab === 'policy' ? 'rules' : view.tab === 'segments' || view.tab === 'routes' ? 'routes' : 'visits');
    const query = useTelemetryWorkspace(filterTelemetryRequest(view.filters)), data = query.data?.catalogTelemetryWorkspace as Workspace | undefined;
    const places = placesQuery.data?.catalogPlaceWorkspace.places ?? [], rows = data?.occurrences ?? [], segments = data?.segments ?? [], policies = data?.policies ?? [], routes = routesQuery.data?.catalogSourceIndex ?? [];
    const [visitId, setVisitId] = useState(view.detailId), [segmentId, setSegmentId] = useState(''), [selection, setSelection] = useState(''), [reason, setReason] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [drawer, setDrawer] = useState<'none' | 'advanced' | 'time' | 'stops' | 'jobs' | 'source'>('none');
    const [dateStart, setDateStart] = useState(localDate(view.filters.from)), [dateEnd, setDateEnd] = useState(localDate(view.filters.to)), [dateOpen, setDateOpen] = useState(!!view.filters.from || !!view.filters.to), [project, setProject] = useState(view.filters.projectId), [guide, setGuide] = useState('');
    const [mode, setMode] = useState<'all' | 'linked' | 'review'>('all'), [routeId, setRouteId] = useState(''), [rulePlace, setRulePlace] = useState(''), [radius, setRadius] = useState(''), [stay, setStay] = useState(''), [ruleMode, setRuleMode] = useState('STAY');
    const [readPreview, { loading: previewBusy }] = useTelemetryPreview(), [readEstimate] = useTelemetryEstimate(), [comparison, setComparison] = useState<Preview | null>(null), [chosenChanges, setChosenChanges] = useState<string[]>([]), [estimate, setEstimate] = useState<Record<string, unknown> | null>(null);
    const [readVisitAnalysis] = useTelemetryPreview(), [visitAnalysis,setVisitAnalysis]=useState<{stamp:string;rows:Record<string,Decision|null>}>({stamp:'',rows:{}}),[analysisError,setAnalysisError]=useState('');
    const [routeMapIds, setRouteMapIds] = useState<string[] | null>(view.mapIds.length ? view.mapIds.filter(id => id !== '__none__') : null);
    const [pendingReason, setPendingReason] = useState(''), [cursorEvent, setCursorEvent] = useState(''), [pendingTitle, setPendingTitle] = useState(''), [preparedStamp, setPreparedStamp] = useState('');
    const [publishedVersion] = useState(Number(view.policyVersion) || 0);
    const feedback = useRef<HTMLParagraphElement>(null);
    const policy = policies.find(p => p.version === publishedVersion) ?? policies.find(p => p.status === 'APPROVED') ?? policies[0];
    const current = rows.find(r => r.id === visitId) ?? rows.find(r => r.needsReview) ?? rows[0] ?? null;
    const segment = segments.find(s => s.id === segmentId) ?? segments.find(s => current && [s.fromOccurrenceId, s.toOccurrenceId].includes(current.id)) ?? segments[0] ?? null;
    const linked = rows.filter(r => r.decision?.placeId && !r.needsReview), needs = rows.filter(r => r.needsReview || !r.decision?.placeId);
    const shown = rows.filter(r => (mode === 'all' || mode === 'linked' && linked.includes(r) || mode === 'review' && needs.includes(r)) && (!guide || r.evidence?.events.some(e => e.sourceUserId === guide)));
    const draftPlace = places.find(p => p.id === selection), rule = places.find(p => p.id === rulePlace) ?? draftPlace ?? places[0];
    const rawPoints: TelemetryPoint[] = page === 'routes' ? segment?.content.rawPath ?? [] : current?.decision?.auto?.rawPoints ?? current?.evidence?.events[0]?.points ?? [];
    const selectedTimes = eventTimes(current), margin = (policy?.content.values.boundaryToleranceMinutes ?? 0) * 60000;
    const points = page === 'routes' ? rawPoints : rawPoints.filter(p => p.at == null || selectedTimes.start == null || selectedTimes.end == null || p.at >= selectedTimes.start - margin && p.at <= selectedTimes.end + margin);
    const proposals=visitAnalysis.stamp===JSON.stringify([rows.map(target),places.map(p=>[p.id,p.version]),policy?.version])?visitAnalysis.rows:{};
    const proposal=current?proposals[current.id]:null;
    const candidateIds = (proposal?.auto?.candidates??current?.decision?.auto?.candidates??[]).map(c=>c.place.id);
    const candidates = places.filter(p => p.usageStatus==='ACTIVE'&&(candidateIds.includes(p.id) || p.id === current?.decision?.placeId || p.id === selection));
    const ruleDirty = !!rule && (String(rule.content.visitRadiusM ?? '') !== radius || (rule.content.visitJudgmentType ?? 'STAY') !== ruleMode || (ruleMode === 'STAY' && String(rule.content.visitMinStayMinutes ?? '') !== stay));
    const mapPlaces: MapPlace[] = places.filter(p => page === 'rules' ? p.id === rule?.id : page === 'routes' ? [segment?.content.from.placeId, segment?.content.to.placeId].includes(p.id) : candidates.some(c => c.id === p.id)).map(p => ({ id: p.id, name: p.content.name, latitude: p.content.latitude ?? null, longitude: p.content.longitude ?? null, radius: p.content.visitRadiusM ?? policy?.content.values.defaultRadiusM ?? null }));
    const stamp = JSON.stringify([rows.map(target), segments.map(s => [s.id, s.latestRevision, s.effectiveValid]), places.map(p => [p.id, p.version]), policies.map(p => [p.version, p.status]), view.filters]);
    const analysisStamp=JSON.stringify([rows.map(target),places.map(p=>[p.id,p.version]),policy?.version]);
    useEffect(()=>{let active=true;setAnalysisError('');if(!policy||!rows.length||rows.length>100){setVisitAnalysis({stamp:'',rows:{}});return;}void readVisitAnalysis({variables:{input:{targets:rows.map(target),policyVersion:policy.version,retainProtected:false}}}).then(result=>{if(!active)return;if(result.error)throw result.error;const compared=result.data.catalogTelemetryPreview as Preview;setVisitAnalysis({stamp:analysisStamp,rows:Object.fromEntries(compared.rows.filter(r=>r.status!=='FAILED').map(r=>[r.id,r.after]))});}).catch(e=>{if(active)setAnalysisError((e as Error).message);});return()=>{active=false;};},[analysisStamp,readVisitAnalysis]);
    const previewStamp = JSON.stringify([stamp, rule?.id, radius, stay, ruleMode, policy?.version]);
    const stampRef = useRef(previewStamp);
    stampRef.current = previewStamp;
    useEffect(() => { setSelection(current?.decision?.placeId ?? ''); setReason(''); }, [current?.id, current?.latestDecision]);
    useEffect(() => { if (!rule)
        return; setRadius(String(rule.content.visitRadiusM ?? '')); setStay(String(rule.content.visitMinStayMinutes ?? '')); setRuleMode(rule.content.visitJudgmentType ?? 'STAY'); setComparison(null); }, [rule?.id, rule?.version]);
    useEffect(() => { if (error) {
        const active = document.querySelector<HTMLElement>('.op-confirm [role=alert],.op-drawer [role=alert]');
        if (active) {
            active.tabIndex = -1;
            active.focus();
        }
        else
            feedback.current?.focus();
    } }, [error]);
    useEffect(() => { setComparison(null); }, [stamp, radius, stay, ruleMode, policy?.version]);
    useEffect(()=>setEstimate(null),[stamp]);
    function changePage(next: typeof page) { commands.clearMessage(); setPage(next); setView(old => ({ ...old, tab: next === 'rules' ? 'policy' : next === 'routes' ? 'segments' : 'visits' })); setDrawer('none'); setError(''); }
    function chooseVisit(r: Occurrence) { commands.clearMessage(); setVisitId(r.id); setView(old => ({ ...old, detailId: r.id })); setSelection(r.decision?.placeId ?? r.decision?.auto?.candidates[0]?.place.id ?? ''); setDrawer('none'); }
    async function safely(fn: () => Promise<unknown>) { setError(''); try {
        await fn();
    }
    catch (e) {
        setError((e as Error).message);
    } }
    async function reload() { await Promise.all([query.refetch(), placesQuery.refetch(), routesQuery.refetch()]); }
    async function plan(operation: string, payload: Record<string, unknown>, title: string) { if (busy || commands.loading || query.loading)
        return; const why = reason.trim(); if (!why) {
        setError('보완 사유를 입력해주세요.');
        return;
    } setPreparedStamp(stamp); setPendingTitle(title); await commands.plan(operation, { ...payload, reason: why }); }
    async function save() { setError(''); setBusy(true); try {
        const receipt = await commands.apply();
        if (receipt?.status === 'FAILED') {
            setError(receipt.errorMessage ?? '저장하지 못했습니다. 다시 시도해주세요.');
            return;
        }
        if (receipt) {
            await reload();
            setPendingTitle('');
            setComparison(null);
            setDrawer('none');
        }
    }
    finally {
        setBusy(false);
    } }
    function planVisit(fields: Record<string, unknown>, reset: string[] = [], title = '장소 연결 저장') { if (!current || !policy)
        return; return plan('GPS_DECIDE', { ...target(current), policyVersion: policy.version, fields, reset }, title); }
    async function applyFilters() { commands.clearMessage(); const from = dateStart ? new Date(dateStart + 'T00:00:00+08:00').toISOString() : '', to = dateEnd ? new Date(dateEnd + 'T23:59:59.999+08:00').toISOString() : ''; const next = { ...view.filters, from, to, projectId: project }; filterTelemetryRequest(next); setView(old => ({ ...old, filters: next, draftFilters: next, detailId: '' })); setVisitId(''); }
    async function previewChanges() { if (!policy) {
        setError('검토할 판정 기준이 아직 없습니다.');
        return;
    } const targets = rows.map(target); if (!targets.length) {
        setError('조회 범위에 기록이 없습니다.');
        return;
    } if (targets.length > 100) {
        setError('한 번에 100개까지 비교할 수 있습니다. 기간이나 여행팀을 좁혀주세요.');
        return;
    } const radiusM = telemetryOptionalNumber(radius), minStayMinutes = ruleMode === 'PASS' ? null : telemetryOptionalNumber(stay); if (ruleDirty && (!radiusM || ruleMode === 'STAY' && minStayMinutes == null))
        throw Error('반경과 최소 체류시간을 확인해주세요.'); const start = previewStamp; const response = await readPreview({ variables: { input: { targets, policyVersion: policy.version, retainProtected: false, ...(ruleDirty ? { placeDraft: { placeId: rule!.id, radiusM, mode: ruleMode, minStayMinutes } } : {}) } } }); if (response.error)
        throw response.error; if (stampRef.current === start) {
        setComparison(response.data.catalogTelemetryPreview);
        setChosenChanges([]);
    } }
    const dates = eventTimes(current), disabled = busy || commands.loading || query.loading;
    const knownProjects = useRef(new Map<string, string>());
    for (const r of rows)
        knownProjects.current.set(r.projectId, rawName(r, 'projectName', '이름 미연결 · ' + r.projectId.slice(-6)));
    const projectNames = [...knownProjects.current.entries()];
    const guides = [...new Map(rows.flatMap(r => (r.evidence?.events ?? []).filter(e => e.sourceUserId).map(e => [e.sourceUserId!, rawName(r, 'guideName', '가이드 이름 미연결')] as const))).entries()];
    const dialogBusy = useRef(disabled);
    dialogBusy.current = disabled;
    useEffect(() => { const dialog = document.querySelector<HTMLElement>(commands.preview ? '.op-confirm' : drawer !== 'none' ? '.op-drawer' : '[data-no-dialog]'); if (!dialog)
        return; const previous = document.activeElement as HTMLElement | null; dialog.tabIndex = -1; dialog.focus(); const keys = (event: KeyboardEvent) => { if (event.key === 'Escape' && !dialogBusy.current) {
        event.preventDefault();
        if (commands.preview)
            commands.discardPreview();
        else
            setDrawer('none');
    } if (event.key === 'Tab') {
        const controls = [...dialog.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]')].filter(el => el.getClientRects().length);
        if (!controls.length) {
            event.preventDefault();
            dialog.focus();
            return;
        }
        const first = controls[0]!, last = controls.at(-1)!;
        if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
            event.preventDefault();
            last.focus();
        }
        else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog)) {
            event.preventDefault();
            first.focus();
        }
    } }; document.addEventListener('keydown', keys); return () => { document.removeEventListener('keydown', keys); if (previous?.isConnected)
        previous.focus(); }; }, [commands.preview?.id, drawer]);
    const matchingRoutes=routes.filter(r=>r.content.fromPlaceId===segment?.content.from.placeId&&r.content.toPlaceId===segment?.content.to.placeId);
    const visibleRouteIds = routeMapIds ?? matchingRoutes.map(r => r.entityId);
    const comparisonTracks = routeTracks(matchingRoutes, segments, visibleRouteIds);
    if (segment && !segment.content.routeBinding) comparisonTracks.push({ id: segment.id, label: '경로 미연결 · 선택 기록', color: '#64748b', points: segment.content.rawPath });
    function focusRoute(id: string) { setRouteId(id); setEstimate(null); const first = segments.find(s => s.content.routeBinding?.routeId === id); if (first) setSegmentId(first.id); }
    function toggleRoute(id: string) { const ids = visibleRouteIds.includes(id) ? visibleRouteIds.filter(value => value !== id) : [...visibleRouteIds, id]; setRouteMapIds(ids); setView(old => ({ ...old, mapIds: ids.length ? ids : ['__none__'] })); }
    function estimateRange(value:unknown){if(value&&typeof value==='object'&&'min'in value&&'max'in value&&typeof value.min==='number'&&typeof value.max==='number')return{min:value.min,max:value.max};return null;}
    const title = page === 'visits' ? '장소 방문 · 이동 연결' : page === 'routes' ? '경로 확인 · 보완' : '장소 판정 기준 · 재분석';
    return <fieldset className="telemetry-operator" aria-label="현장 방문·경로 관리" data-telemetry-workspace aria-busy={disabled} disabled={disabled}>
 <header className="op-header"><div><p className="op-breadcrumb">일정 데이터 관리 / 장소 · 지역 · 경로 / {page === 'rules' ? '판정 기준' : '현장 기록 연결'}</p><h1>{title}</h1><p>{page === 'visits' ? '자동 연결 결과를 확인하고, 장소가 겹치거나 근거가 부족한 기록을 보완합니다.' : page === 'routes' ? '실측 기록과 판정 근거를 확인하고, 새 일정에 제안할 거리·시간을 설정합니다.' : '장소별 판정 기준을 조정하고, 과거 기록의 변화부터 확인합니다.'}</p></div><nav className="op-actions"><button className="op-button" onClick={() => changePage('visits')} aria-current={page === 'visits' ? 'page' : undefined}>방문 연결</button><button className="op-button" onClick={() => changePage('rules')} aria-current={page === 'rules' ? 'page' : undefined}>판정 기준</button><button className="op-button" onClick={() => changePage('routes')} aria-current={page === 'routes' ? 'page' : undefined}>경로 관리로</button><button className="op-icon-button" aria-label="연동 상태와 추가 도구" onClick={() => setDrawer('jobs')}>⋯</button></nav></header>
 <section className="op-panel op-filter"><div className="op-filter-grid"><label>기록 기간 · 울란바토르 현지 시각<div className="op-date-pair">{!dateOpen ? <button className="op-button op-date-summary" onClick={() => setDateOpen(true)}>전체 기간 <span aria-hidden="true">⌄</span></button> : <><input aria-label="기록 시작일" type="date" value={dateStart} onChange={e => setDateStart(e.target.value)}/><span>~</span><input aria-label="기록 종료일" type="date" value={dateEnd} onChange={e => setDateEnd(e.target.value)}/></>}</div></label><label>여행팀<select aria-label="여행팀" value={project} onChange={e => setProject(e.target.value)}><option value="">전체 여행팀</option>{projectNames.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label><label>가이드<select aria-label="가이드" value={guide} onChange={e => setGuide(e.target.value)}><option value="">전체</option>{guides.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label><button className="op-button" disabled={disabled} onClick={() => void safely(applyFilters)}>조회</button></div>{page === 'visits' && <div className="op-filter-bottom"><div className="op-count-tabs">{([['all', '전체', rows.length], ['linked', '연결 완료', linked.length], ['review', '확인 필요', needs.length]] as const).map(([value, label, count]) => <button key={value} className={mode === value ? 'is-active' : ''} onClick={() => setMode(value)}>{label} <b>{count}건</b></button>)}</div><p>방문 후보 기준 · 연결 완료 {linked.length} / 확인 필요 {needs.length}</p></div>}</section>
 {(error || commands.message) && <p ref={feedback} tabIndex={-1} className={error ? 'op-feedback error' : 'op-feedback'} role={error ? 'alert' : 'status'}>{error || commands.message}</p>}
 {query.error && <div className="op-feedback error" role="alert">기록을 불러오지 못했습니다. <button onClick={() => void safely(reload)}>다시 조회</button></div>}
 {query.loading && <p role="status" className="op-loading">현장 기록을 불러오는 중입니다…</p>}
 {page === 'visits' && <>
 <section className="op-panel op-records"><div className="op-section-title"><h2>확인할 방문 후보 <span className="op-badge amber">{shown.length}건</span></h2><p>행 클릭 → 지도 · 장소 후보 함께 표시</p></div><div className="op-table-scroll"><table className="op-table"><thead><tr><th>후보 / 기록일</th><th>기록 구간</th><th>가이드 · 동행 범위</th><th>확인이 필요한 이유</th><th>상태</th></tr></thead><tbody>{shown.slice(0, 8).map((row, i) => { const t = eventTimes(row); return <tr key={row.id} className={current?.id === row.id ? 'is-selected' : ''} data-visit-row={row.id} onClick={() => chooseVisit(row)}><td><button onClick={() => chooseVisit(row)}>{day(t.start)} · 방문 {String(i + 1).padStart(2, '0')}</button></td><td>{clock(t.start)}~{clock(t.end)}</td><td>{rawName(row, 'guideName', '이름 미연결')}<small>{row.context.memberScope ? '동행 정보 확인 필요' : '동행 범위 미연결'}</small></td><td>{row.needsReview ? (row.decision?.auto.quality.reasons ?? []).slice(0, 2).map(reasonLabel).join(' · ') || '새 근거 또는 장소 연결 확인' : row.decision?.place?.name ?? '장소 연결 확인'}</td><td><span className={'op-status ' + (row.needsReview ? 'amber' : 'green')}>{row.needsReview && row.decision?.status !== 'HOLD' ? '확인 필요' : statusText[row.decision?.status ?? 'UNJUDGED'] ?? '검토 필요'}</span></td></tr>; })}</tbody></table></div>{!shown.length && <div className="op-empty">조회 조건에 맞는 방문 후보가 없습니다.<small>기간과 여행팀을 바꾸거나 전체 기록을 확인해보세요.</small></div>}{shown.length > 8 && <p className="op-muted">{shown.length}건 중 최근 8건 표시 · 조회 범위를 좁혀 확인해주세요.</p>}</section>
 <div className="op-split"><div><TelemetryMap title={current ? `${day(dates.start)} · ${clock(dates.start)}~${clock(dates.end)} 방문 근거` : '방문 근거 지도'} places={mapPlaces} points={points} selectedPlaceId={selection} onPlace={setSelection} maxGap={policy?.content.values.maxGapMinutes}/><section className="op-panel op-movement"><div className="op-section-title"><h2>연결될 이동 구간 · 미리보기</h2><span className="op-badge purple">경과 {minuteRange(segment?.content.elapsed)}</span></div><div className="op-endpoints"><div><small>출발 장소 · 선택 초안</small><b>{draftPlace?.content.name ?? '출발 장소 확인 필요'}</b><span>출발 추정 {current?.decision?.departure ? `${clock(current.decision.departure.min)}~${clock(current.decision.departure.max)}` : '근거 확인 필요'}</span></div><span className="op-arrow">→</span><div><small>다음 도착 장소 · 연결된 기록</small><b>{places.find(p => p.id === segment?.content.to.placeId)?.content.name ?? '연결된 다음 장소 없음'}</b><span>도착 추정 {segment ? `${clock(segment.content.arrival.min)}~${clock(segment.content.arrival.max)}` : '미확인'}</span></div></div><button className="op-button" disabled={!current} onClick={() => setDrawer('time')}>시각 근거 · 직접 보완</button><p className="op-muted">추정 범위는 보존하고, 이동시간·거리·경로는 품질별로 따로 확인합니다.</p></section></div>
 <aside><section className="op-panel op-candidate-panel"><div className="op-section-title"><h2>이번 기록의 연결 장소</h2><span className="op-badge purple">선택 초안</span></div>{analysisError&&<p role="alert">장소 대조 실패: {analysisError}</p>}{!candidates.length&&<p className="op-note">현재 GPS와 판정 범위가 겹치는 활성 등록 장소가 없습니다. 장소를 확인하거나 미연결로 유지하세요.</p>}{candidates.map(p => <label key={p.id} className={'op-candidate ' + (selection === p.id ? 'is-selected' : '')}><input type="radio" name="candidate" checked={selection === p.id} onChange={() => setSelection(p.id)}/><div><b>{p.content.name}</b><small>{p.content.placeType === 'GATE' ? '출입 지점' : p.content.placeType === 'LODGING' ? '숙소 대표 위치' : '등록 장소'} · {p.content.parentPlaceId ? '상위 장소 연결됨' : '독립 장소'}</small><span>{p.id === current?.decision?.placeId ? '현재 연결된 장소' : '대조 후보 · 선택 후 저장해야 연결됩니다.'}</span></div><Link to={`/dataset/places/${p.id}/edit`}>장소 상세</Link></label>)}<div className="op-candidate-other"><label>다른 장소 검색<select aria-label="연결할 장소" value={selection} onChange={e => setSelection(e.target.value)}><option value="">미연결로 유지</option>{places.filter(p=>p.usageStatus==='ACTIVE'||p.id===current?.decision?.placeId).map(p => <option key={p.id} value={p.id}>{p.content.name}</option>)}</select></label><Link className="op-button" to="/dataset/places/new">＋ 장소 등록</Link></div><label>보완 사유<textarea aria-label="보완 사유" rows={2} placeholder="어떤 근거로 이 장소를 선택했나요?" value={reason} onChange={e => setReason(e.target.value)}/></label><p className="op-muted">이 기록의 연결만 바꿉니다. 장소 좌표와 판정 범위는 유지합니다.</p></section><section className="op-panel op-context"><h2>예정 일정 · 동행 범위</h2><b>{rawName(current ?? undefined, 'projectName', '여행팀 이름 미연결')}</b><p>{current?.context.rootUseId ? '연결된 일정 사용본이 있습니다.' : '연결된 예정 일정이 없습니다.'}</p><div className="op-context-tags"><span>{current?.context.memberScope ? '동행 정보 확인 필요' : '동행 범위 미연결'}</span><span>{rawName(current ?? undefined, 'guideName', '가이드 이름 미연결')}</span></div><small>예정 일정은 참고 근거입니다. 실제 방문을 대신하지 않습니다.</small></section></aside></div>
 <footer className="op-savebar"><div><strong>{current ? `저장 대상 1건 · ${draftPlace?.content.name ?? '미연결로 유지'}` : '검토할 방문을 선택해주세요.'}</strong><small>선택한 기록의 장소 연결 · 원시 GPS · 장소 원본 · 기존 일정은 유지</small></div><div className="op-actions"><button className="op-button" disabled={disabled || !current} onClick={() => void planVisit({ hold: true }, [], '방문 검토 보류')}>검토 보류</button><button className="op-button op-primary" disabled={disabled || !current || !policy} onClick={() => void planVisit({ placeId: selection || null, hold: false }, [], '장소 연결 저장 · 재판정')}>연결 저장 · 재판정</button></div></footer></>}
 {page === 'routes' && <><RawTransferReview rows={rows} proposals={proposals} places={places.filter(p=>p.usageStatus==='ACTIVE').map(p=>({id:p.id,name:p.content.name,latitude:p.content.latitude??null,longitude:p.content.longitude??null,radius:p.content.visitRadiusM??null}))} maxGap={policy?.content.values.maxGapMinutes}/>{segments.length>0&&<><section className="op-panel op-route-header"><div><b>{places.find(p => p.id === segment?.content.from.placeId)?.content.name ?? '출발 장소 미확인'}</b><span> → </span><b>{places.find(p => p.id === segment?.content.to.placeId)?.content.name ?? '도착 장소 미확인'}</b></div><label>확인할 이동 기록<select aria-label="이동 기록" value={segment?.id ?? ''} onChange={e => {setSegmentId(e.target.value);setRouteId('');setEstimate(null);}}>{segments.map(s => <option key={s.id} value={s.id}>{day(s.content.departure.min)} {clock(s.content.departure.min)} · {minuteRange(s.content.elapsed)}</option>)}</select></label></section><div className="op-split"><div><TelemetryMap title="같은 출발·도착의 경로 비교" tracks={comparisonTracks} selectedTrackId={segment?.id} onTrack={id => { const found = segments.find(s => s.id === id); if (found) { setSegmentId(id); setRouteId(found.content.routeBinding?.routeId ?? ''); setEstimate(null); } }} focusEventId={cursorEvent} places={mapPlaces} points={points} selectedPlaceId={segment?.content.from.placeId ?? ''} onPlace={() => { }} maxGap={policy?.content.values.maxGapMinutes}/><section className="op-panel op-route-playback"><div className="op-section-title"><h2>선택 기록 · {segment ? day(segment.content.departure.min) : '기록 없음'}</h2><span className="op-badge amber">{segment?.content.stopReviewRequired ? '정차 확인 필요' : '정차 검토 완료'}</span></div><p>출발 {segment ? clock(segment.content.departure.min) : '미정'} → 도착 {segment ? clock(segment.content.arrival.max) : '미정'} · 경과 {minuteRange(segment?.content.elapsed)} · 거리 {segment?.content.distanceKm == null ? '미정' : `${segment.content.distanceKm.toFixed(1)}km`}</p>{segment && <OperatorTimeline key={segment.id} segment={segment} onCursor={setCursorEvent}/>}</section></div><aside><section className="op-panel op-route-comparison"><div className="op-section-title"><h2>같은 구간의 경로 비교</h2><span className="op-badge purple">{matchingRoutes.length}개 경로</span></div><p className="op-muted">지도 표시와 상세 선택은 따로 조정합니다.</p>{matchingRoutes.map((r, i) => <RouteComparisonCard key={r.entityId} route={r} color={routeColors[i % routeColors.length]!} selected={routeId === r.entityId} visible={visibleRouteIds.includes(r.entityId)} segments={segments} filters={filterTelemetryRequest(view.filters)} stamp={stamp} onVisibility={() => toggleRoute(r.entityId)} onSelect={() => focusRoute(r.entityId)}/>)}{!matchingRoutes.length && <p>같은 출발·도착으로 등록된 경로가 없습니다.</p>}</section><section className="op-panel op-estimate"><h2>새 일정의 예상값</h2><p>확인한 경로와 같은 조건의 기록을 참고합니다.</p><label>경로<select aria-label="예상값 경로" value={routeId} onChange={e => { setRouteId(e.target.value); setEstimate(null); }}><option value="">경로 선택</option>{matchingRoutes.map(r => <option key={r.entityId} value={r.entityId}>{String(r.content.name ?? '등록 경로')}</option>)}</select></label><button className="op-button" disabled={!routeId} onClick={() => void safely(async () => { const result = await readEstimate({ variables: { routeId, filters: cloneFilters(filterTelemetryRequest(view.filters)) } }); if (result.error)
        throw result.error; setEstimate(result.data.catalogTelemetryEstimate); })}>예상값 확인</button><div className="op-estimate-number"><small>새 일정에 사용할 예상시간</small><b>{estimate?minuteRange(estimateRange(estimate.plannedRange)):'조회 전'}</b><span>{estimate?`${minuteRange(estimateRange(estimate.timeRange))} + 여유 ${typeof estimate.bufferMinutes==='number'?estimate.bufferMinutes:0}분`:'경로를 선택하고 예상값을 확인해주세요.'}</span></div>{estimate && <p>{({FORWARD_OBSERVED:'동일 방향 기록',REVERSE_TEMPORARY:'반대 방향 임시 참고',MANUAL_FIXED:'수동 고정',UNKNOWN:'시간 미정'} as Record<string,string>)[String(estimate.timeSource)]??'근거 확인 필요'} · 시간 표본 {String(estimate.timeCount ?? 0)}회 · 거리 표본 {String(estimate.distanceCount ?? 0)}회</p>}<button className="op-button" disabled={!segment} onClick={() => setDrawer('stops')}>정차 분류 · 기록 보완</button><p className="op-note">미분류 정차는 임의로 차감하지 않습니다. 확인한 정차만 분리해 중복 계산을 막습니다.</p></section><section className="op-panel"><h2>이 기록의 연결 · 판정</h2><p>{segment?.effectiveValid ? '현재 근거에 맞는 이동 기록' : '최신 근거 검토 필요'}</p><p>{segment?.classificationNeedsReview ? '경로 조건이 달라 재분류가 필요합니다.' : '시간·거리·선형은 각각 품질을 확인합니다.'}</p><button className="op-button" onClick={() => { changePage('visits'); if (segment)
        setVisitId(segment.fromOccurrenceId); }}>장소 · 시간 연결</button></section></aside></div></>}{!segments.length&&<p className="op-note">장소 연결이 확정된 이동 관측은 아직 없습니다. 위 원시 이동에서 근거를 먼저 확인해주세요.</p>}</>}
 {page === 'rules' && <><section className="op-panel op-rule-target"><div><h2>{rule?.content.name ?? '장소 선택'}</h2><p>적용 범위 · 이 장소 1개</p></div><label>대상 장소<select aria-label="판정 기준 장소" value={rule?.id ?? ''} onChange={e => setRulePlace(e.target.value)}>{places.map(p => <option key={p.id} value={p.id}>{p.content.name}</option>)}</select></label><div><small>현재 기준 → 수정 초안</small><b>반경 {rule?.content.visitRadiusM ?? '미정'}m → {radius || '미정'}m</b></div></section><div className="op-split"><TelemetryMap title="현재 범위와 수정 초안" places={mapPlaces} points={points} selectedPlaceId={rule?.id ?? ''} onPlace={setRulePlace} draftRadius={Number(radius) > 0 ? Number(radius) : null} maxGap={policy?.content.values.maxGapMinutes}/><section className="op-panel op-rule-form"><div className="op-section-title"><h2>이 장소의 판정 기준</h2><span className="op-badge purple">수정 초안</span></div><div className="op-form-two"><label>판정 유형<select aria-label="판정 유형" value={ruleMode} onChange={e => setRuleMode(e.target.value)}><option value="STAY">체류형 · 머문 근거</option><option value="PASS">통과형 · 출입 지점</option></select></label><label>판정 반경 · m<input aria-label="판정 반경" type="number" min="1" value={radius} onChange={e => setRadius(e.target.value)}/></label></div><label>최소 체류시간 · 분<input aria-label="최소 체류시간" type="number" min="0" disabled={ruleMode === 'PASS'} value={stay} onChange={e => setStay(e.target.value)}/></label><p className="op-muted">통과형에는 체류시간을 강제하지 않습니다.</p><details><summary>GPS 품질 · 기록 공백 등 고급 기준</summary><p>현재 기준 v{policy?.version ?? '미등록'} · 기록 간격 {policy?.content.values.maxGapMinutes ?? '미설정'}분</p><p>이 화면에서는 장소 기준만 수정합니다. 공통 기준은 추가 도구에서 검토할 수 있습니다.</p></details><label>변경 사유<textarea aria-label="기준 변경 사유" rows={2} value={reason} onChange={e => setReason(e.target.value)} placeholder="예: 가까운 숙소와 출입구 판정 범위 구분"/></label><p className="op-note">반경을 바꾸면 과거 기록을 먼저 비교하세요. 지도 편집만으로 판정이 변경되지는 않습니다.</p></section></div><section className="op-panel op-review-scope"><div><h2>과거 기록 재분석 범위</h2><p>현재 조회 범위 {rows.length}건 · 수동 판정은 보호합니다.</p></div><button className="op-button op-primary" disabled={previewBusy || !rows.length} onClick={() => void safely(previewChanges)}>변경 미리 분석</button></section>{comparison && <><div className="op-kpis">{[['범위 내 방문 후보', comparison.rows.length], ['달라지는 결과', comparison.rows.filter(r => r.status === 'CHANGED').length], ['같은 결과', comparison.rows.filter(r => r.status === 'SAME').length], ['보호 · 확인 필요', comparison.rows.filter(r => ['PROTECTED', 'FAILED'].includes(r.status)).length]].map(([label, count]) => <section className="op-panel" key={String(label)}><small>{label}</small><b>{count}건</b></section>)}</div><section className="op-panel op-comparison"><h2>결과 비교 · 반영 대상 선택</h2><div className="op-table-scroll"><table className="op-table"><thead><tr><th>선택</th><th>기록</th><th>현재 판정</th><th>비교 기준의 결과</th><th>상태</th></tr></thead><tbody>{comparison.rows.map((r, i) => <tr key={r.id} data-comparison-id={r.id} onClick={() => { const row = rows.find(o => o.id === r.id); if (row)
        chooseVisit(row); }}><td><input onClick={e => e.stopPropagation()} aria-label={`비교 결과 ${i + 1} 선택`} type="checkbox" disabled={r.status !== 'CHANGED'} checked={chosenChanges.includes(r.id)} onChange={e => setChosenChanges(ids => e.target.checked ? [...ids, r.id] : ids.filter(id => id !== r.id))}/></td><td>방문 {i + 1}</td><td>{r.before?.place?.name ?? '미연결'}</td><td>{r.after?.place?.name ?? r.message ?? '확인 필요'}</td><td>{({ CHANGED: '변경', SAME: '유지', PROTECTED: '보호', FAILED: '확인 필요' } as Record<string, string>)[r.status] ?? r.status}</td></tr>)}</tbody></table></div></section></>}<footer className="op-savebar"><div><strong>저장할 기준 1개 · {rule?.content.name ?? '장소 미선택'}</strong><small>좌표와 장소 ID는 유지 · 과거 판정 반영은 별도 선택</small></div><div className="op-actions"><button className="op-button" disabled={disabled || !rule} onClick={() => void safely(async () => { const radiusM = telemetryOptionalNumber(radius), minStayMinutes = ruleMode === 'PASS' ? null : telemetryOptionalNumber(stay); if (!radiusM || ruleMode === 'STAY' && minStayMinutes == null)
        throw Error('반경과 체류시간을 확인해주세요.'); await plan('GPS_RULE_SAVE', { placeId: rule!.id, expectedVersion: rule!.version, mode: ruleMode, radiusM, minStayMinutes }, '장소 판정 기준만 저장'); })}>기준만 저장</button><button className="op-button op-primary" disabled={disabled || !comparison || (!comparison.canApply && !(ruleDirty && policy?.status === 'APPROVED')) || !chosenChanges.length} onClick={() => void safely(async () => { if (!policy)
        return; const placeDraft = ruleDirty ? { placeId: rule!.id, mode: ruleMode, radiusM: telemetryOptionalNumber(radius), minStayMinutes: ruleMode === 'PASS' ? null : telemetryOptionalNumber(stay) } : null;
        const start = previewStamp; const response = await readPreview({ variables: { input: { targets: rows.filter(r => chosenChanges.includes(r.id)).map(target), policyVersion: policy.version, retainProtected: false, ...(placeDraft ? { placeDraft } : {}) } } }); if (response.error)
        throw response.error; if (stampRef.current !== start) throw Error('초안 또는 근거가 바뀌었습니다. 다시 비교해주세요.');
        const selected = response.data.catalogTelemetryPreview; if (selected.rows.some((r: Proposal) => { const shown = comparison?.rows.find(row => row.id === r.id); return r.status !== 'CHANGED' || JSON.stringify([r.status, r.before, r.after]) !== JSON.stringify([shown?.status, shown?.before, shown?.after]); })) { setComparison(null); throw Error('선택한 기록의 결과가 달라졌습니다. 다시 비교해주세요.'); }
        if (placeDraft) { const { retainProtected: _protected, ...request } = selected.request; await plan('GPS_RULE_APPLY', { ...request, ...placeDraft, expectedVersion: rule!.version }, `기준 저장·선택 ${chosenChanges.length}건 반영`); }
        else await plan('GPS_APPLY', selected.request, '저장 기준으로 선택 기록 반영'); })}>{ruleDirty ? '기준 저장·' : ''}선택 {chosenChanges.length}건 반영</button></div></footer><p className="op-muted">{ruleDirty ? '저장되지 않은 장소 초안으로 비교합니다. 변경될 기록을 선택하면 기준과 함께 한 번에 저장할 수 있습니다.' : '현재 저장 기준으로 비교합니다. 동일·보호 결과는 유지합니다.'}</p></>}
 <div className="op-secondary-tools"><span>{data?.hasMore ? '일치하는 기록이 더 있습니다. 기간을 좁혀주세요.' : '선택한 조회 범위의 기록입니다.'}</span><button onClick={() => setDrawer('jobs')}>연동 상태 · 다시 집계</button><button onClick={() => setDrawer('advanced')}>추가 관리 도구</button></div>
 {commands.preview && <div className="op-modal-backdrop" role="presentation"><section className="op-confirm" role="dialog" aria-modal="true" aria-labelledby="op-confirm-title"><p className="op-eyebrow">저장 전 확인</p><h2 id="op-confirm-title">{pendingTitle || '선택 변경 저장'}</h2><p>{pendingTitle.startsWith('기준 저장·') ? '장소 기준과 선택 기록을 함께 저장합니다. 일부 저장에 실패하면 둘 다 반영하지 않습니다. 이동 구간의 후속 집계는 별도로 처리합니다.' : pendingTitle.includes('기준') ? '장소의 판정 기준을 새 버전으로 저장합니다. 과거 판정은 자동 변경하지 않습니다.' : '선택한 기록의 확인 내용을 저장합니다. 원시 GPS와 이전 판정은 보존합니다.'}</p><dl><dt>대상</dt><dd>{draftPlace?.content.name ?? rule?.content.name ?? '선택한 기록'}</dd><dt>사유</dt><dd>{reason || pendingReason}</dd></dl>{error && <p className="op-feedback error" role="alert">{error}</p>}{preparedStamp !== stamp && <p role="alert">근거가 달라졌습니다. 최신 기록을 다시 확인해주세요.</p>}<div className="op-actions"><button className="op-button" disabled={disabled} onClick={() => commands.discardPreview()}>취소</button><button className="op-button op-primary" disabled={disabled || preparedStamp !== stamp} onClick={() => void safely(save)}>{disabled ? '저장 중…' : '확인하고 저장'}</button></div></section></div>}
 {drawer !== 'none' && <div className="op-drawer-backdrop" onClick={() => setDrawer('none')}><section className="op-drawer" role="dialog" aria-modal="true" aria-label={drawer === 'jobs' ? '연동 상태' : '기록 추가 보완'} onClick={e => e.stopPropagation()}><header><h2>{drawer === 'jobs' ? '연동 상태 · 처리 결과' : drawer === 'advanced' ? '추가 관리 도구' : drawer === 'stops' ? '정차 분류 · 관측 보완' : '시각 근거 · 직접 보완'}</h2><button className="op-icon-button" aria-label="상세 닫기" onClick={() => setDrawer('none')}>×</button></header>{error && <p role="alert" className="op-feedback error">{error}</p>}{drawer === 'advanced' ? <TelemetryTechnicalWorkspace /> : drawer === 'jobs' ? <><p className="op-note">원천 수집·장소 판정·파생 구간 처리는 별도 단계입니다. 실패한 작업만 다시 확인할 수 있습니다.</p>{data?.followups.map(task => <div className="op-job" data-task-id={task.id} key={task.id}><b>{task.kind === 'REBUILD_TELEMETRY' ? '이동 구간 다시 계산' : '장소·경로 변경 영향 확인'}</b><span>{task.status === 'PENDING' ? '처리 대기' : '기록 재확인 필요'}</span><button className="op-button" onClick={() => { setPendingReason('선택 후속 작업 다시 처리'); void commands.plan('GPS_FOLLOWUP', { taskId: task.id, reason: '선택 후속 작업 다시 처리' }); setPreparedStamp(stamp); setPendingTitle('선택 작업 다시 처리'); }}>다시 처리</button></div>)}{!data?.followups.length && <p>대기 중인 작업이 없습니다.</p>}</> : drawer === 'stops' && segment ? <><p className="op-note">구간 경과 {minuteRange(segment.content.elapsed)} · 확인한 정차만 분리합니다.</p><StopCorrection key={segment.id + ':' + segment.latestRevision} segment={segment} plan={plan}/><details><summary>시간·거리 등 개별값 직접 보완</summary><SegmentEditor row={segment} routeRows={routes} plan={(op, payload) => plan(op, payload, '관측값 보완 저장')}/></details></> : current ? <TimeCorrection key={current.id + ':' + current.latestDecision} row={current} policyVersion={policy?.version ?? 0} plan={plan}/> : null}{drawer !== 'jobs' && drawer !== 'advanced' && <label className="op-drawer-reason">보완 사유<textarea value={reason} onChange={e => setReason(e.target.value)}/></label>}</section></div>}
 </fieldset>;
}
