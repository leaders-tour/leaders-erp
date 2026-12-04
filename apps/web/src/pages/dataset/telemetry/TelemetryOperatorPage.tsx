import {EditActionLabel} from '../../../components/EditActionLabel';
import { AppSelect } from '../../../components/AppSelect';
import {DatasetSearchSection} from '../../../features/dataset/DatasetSearchSection';
import {DatasetListHeading} from '../../../features/dataset/DatasetListHeading';
import { DatasetTable, DatasetReviewTable,  DatasetHeaderActions } from '../../../features/dataset/ui';
import { VisitMovementPreview } from './VisitMovementPreview';
import { JourneyIcon } from '../JourneyIcon';
import { asRange, needsRouteReview, recordElapsed, routeName, routeRecords } from './RouteComparison';
import { RouteEstimatePanel } from './RouteEstimatePanel';
import { RouteRecordSearch, type RoutePair } from './RouteRecordSearch';
import { StopCorrection } from './OperatorCorrections';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import type { TelemetryPoint } from '@tour/domain';
import { validRadiusCenter } from '../../../features/dataset/telemetry-radius';
import { useAuth } from '../../../features/auth/context';
import { usePlaceWorkspace } from '../../../features/dataset/place-workspace-hooks';
import { useCatalogSourceIndex, useCatalogWorkspaceCommands } from '../../../features/dataset/catalog-workspace-hooks';
import { useTelemetryWorkspace, useTelemetryRouteRepresentatives, useTelemetryPreview, telemetryOptionalNumber } from '../../../features/dataset/catalog-telemetry-hooks';
import { useTelemetryViewState, filterTelemetryRequest } from '../../../features/dataset/telemetry-view-state';
import { TelemetryMap, type MapPlace, type MapTrack } from './TelemetryMap';
import { clock, day, eventTimes, minuteRange, statusText, reasonLabel, rawName, type Occurrence, type Segment, type Workspace, type Decision } from './types';
import { TelemetryTechnicalWorkspace, SegmentEditor } from '../TelemetryTechnicalWorkspace';
import { OperatorTimeline } from './OperatorTimeline';
function localDate(value: string) { if (!value)
    return ''; const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ulaanbaatar', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(value)); return ['year', 'month', 'day'].map(key => parts.find(p => p.type === key)?.value ?? '').join('-'); }
const routeTrackColors = ['#6946c6', '#117765', '#a03b52', '#285e9a', '#8b5314'];
type RouteRepresentative = {
    state: 'MANUAL' | 'AUTO' | 'UNAVAILABLE' | 'UNSET' | 'EMPTY';
    line: { id: string; at: number; points: TelemetryPoint[] } | null;
};
const visitRoles = { DEPARTURE: '출발', ARRIVAL: '도착', STAY: '체류', PASS: '통과' };
const visitReasons = {
    OVERLAPPING_PLACES: '장소 판정 범위 겹침', GPS_GAP: 'GPS 공백',
    REVISIT: '동일 장소 재방문', FIELD_CONFIRMATION: '현장 확인', OTHER: '기타',
};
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
function visitTimeRange(range: Decision['arrival'] | undefined) {
    if (!range) return '추정 근거 없음';
    const start = clock(range.min);
    const end = clock(range.max);
    if (day(range.min) !== day(range.max)) {
        return `${day(range.min)} ${start} ~ ${day(range.max)} ${end}`;
    }
    return start === end ? start : `${start} ~ ${end}`;
}

export function TelemetryOperatorPage() { const { employee } = useAuth(); const [params] = useSearchParams();
    const context = params.get('relatedPlaceId') || params.get('occurrenceId');
    return <Operator key={JSON.stringify([employee?.id, context])} scope={context ? 'visit:' + context : 'source'}/>; }
function Operator({ scope }: { scope: string }) {
    const { employee } = useAuth(), [view, setView] = useTelemetryViewState(employee?.id ?? 'unknown', scope), placesQuery = usePlaceWorkspace(), routesQuery = useCatalogSourceIndex('ROUTE'), commands = useCatalogWorkspaceCommands();
    const [params, setParams] = useSearchParams();
    const { pathname } = useLocation();
    const routeEntry = params.get('screen') ?? (pathname.endsWith('/telemetry/routes') ? 'routes' : 'visits');
    const [page, setPage] = useState<'visits' | 'routes' | 'rules'>(routeEntry === 'routes' || routeEntry === 'visits' || routeEntry === 'rules' ? routeEntry : view.tab === 'policy' ? 'rules' : view.tab === 'segments' || view.tab === 'routes' ? 'routes' : 'visits');
    const relatedPlaceId = params.get('relatedPlaceId'), occurrenceId = params.get('occurrenceId');
    const [mode, setMode] = useState<'all' | 'linked' | 'review'>(params.get('queue') === 'review' ? 'review' : 'all');
    const query = useTelemetryWorkspace({ ...(scope === 'source' ? filterTelemetryRequest(view.filters) : {}), visitTotals: true, reviewOnly: page === 'visits' && mode === 'review', ...(relatedPlaceId && { relatedPlaceId }), ...(occurrenceId && { occurrenceId }) }), data = query.data?.catalogTelemetryWorkspace as Workspace | undefined;
    const places = placesQuery.data?.catalogPlaceWorkspace.places ?? [], rows = data?.occurrences ?? [], segments = data?.segments ?? [], policies = data?.policies ?? [], routes = routesQuery.data?.catalogSourceIndex ?? [];
    const [visitId, setVisitId] = useState(view.detailId), [segmentId, setSegmentId] = useState(''), [selection, setSelection] = useState(''), [reason, setReason] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [drawer, setDrawer] = useState<'none' | 'advanced' | 'stops' | 'jobs' | 'source'>('none');
    const [dateStart, setDateStart] = useState(localDate(view.filters.from)), [dateEnd, setDateEnd] = useState(localDate(view.filters.to)), [dateOpen, setDateOpen] = useState(!!view.filters.from || !!view.filters.to), [project, setProject] = useState(view.filters.projectId), [guide, setGuide] = useState('');
    // Route searches always start across all teams, independently of the visit workspace.
    useEffect(() => {
        if (page !== 'routes') return;
        setProject('');
        setView(old => ({ ...old,
            filters: { ...old.filters, projectId: '' },
            draftFilters: { ...old.draftFilters, projectId: '' },
        }));
    }, [page]);
    const [visitRole, setVisitRole] = useState('');
    const [visitReasonCode, setVisitReasonCode] = useState('');
    const [visitNavigation, setVisitNavigation] = useState<{ run: () => void } | null>(null);
    const afterVisitSave = useRef<(() => void) | null>(null);
    const resetVisitAfterSave = useRef(false);
    const draftVisitId = useRef('');
    const [visitConflict, setVisitConflict] = useState(false);
    const [visitPreviewRefresh, setVisitPreviewRefresh] = useState(0);
    const [searchedPair, setActivePair] = useState<RoutePair>();
    const [routeGpsOpen, setRouteGpsOpen] = useState(false);
    const [detailRouteId, setDetailRouteId] = useState('');
    const openedRoute = routes.find(route => route.entityId === detailRouteId);
    const activePair = searchedPair ?? (openedRoute ? {
        from: String(openedRoute.content.fromPlaceId), to: String(openedRoute.content.toPlaceId)
    } : undefined);
    const routeDetailHeading = useRef<HTMLHeadingElement>(null);
    const routeDetailTrigger = useRef<HTMLButtonElement | null>(null);
    const [reviewRecordId, setReviewRecordId] = useState('');
    const [detailTab, setDetailTab] = useState<'records' | 'estimate'>('records');
    useEffect(() => {
        if (routeEntry === 'routes' || routeEntry === 'visits' || routeEntry === 'rules') {
            setPage(routeEntry);
            setDetailRouteId('');
            setDrawer('none');
        }
    }, [routeEntry]);
    const [rulePlace, setRulePlace] = useState(''), [radius, setRadius] = useState(''), [stay, setStay] = useState(''), [ruleMode, setRuleMode] = useState('STAY');
    const [readPreview, { loading: previewBusy }] = useTelemetryPreview(), [ruleComparison, setComparison] = useState<{ preview: Preview; stamp: string } | null>(null), [chosenChanges, setChosenChanges] = useState<string[]>([]);
    const [ruleRecordId, setRuleRecordId] = useState('');
    const [ruleReviewOnly, setRuleReviewOnly] = useState(false);
    const [readVisitAnalysis] = useTelemetryPreview(), [visitAnalysis,setVisitAnalysis]=useState<{stamp:string;rows:Record<string,Decision|null>}>({stamp:'',rows:{}}),[analysisError,setAnalysisError]=useState('');
    const [pendingReason, setPendingReason] = useState(''), [cursorEvent, setCursorEvent] = useState(''), [pendingTitle, setPendingTitle] = useState(''), [preparedStamp, setPreparedStamp] = useState('');
    const [publishedVersion] = useState(Number(view.policyVersion) || 0);
    const feedback = useRef<HTMLParagraphElement>(null);
    const policy = policies.find(p => p.version === publishedVersion) ?? policies.find(p => p.status === 'APPROVED') ?? policies[0];
    const placeName = (id: unknown) => places.find(place => place.id === id)?.content.name ?? '장소 미확인';
    const pairSegments = activePair ? segments.filter(record => record.content.from.placeId === activePair.from &&
        record.content.to.placeId === activePair.to) : [];
    const matchingRoutes = activePair ? routes.filter(route => route.content.fromPlaceId === activePair.from &&
        route.content.toPlaceId === activePair.to) : [];
    const recentPairs = Array.from(new Map(
        segments.filter(record => !needsRouteReview(record)).sort((a, b) => b.content.departure.min - a.content.departure.min)
            .map(record => {
                const pair = { from: record.content.from.placeId, to: record.content.to.placeId };
                return [JSON.stringify(pair), pair] as const;
            })
    ).values()).slice(0, 3);
    const placeOptions = places.map(place => ({ id: place.id, name: String(place.content.name ?? '이름 미확인') }))
        .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    const detailRoute = openedRoute;
    const scopedRecords = detailRoute ? routeRecords(detailRoute, pairSegments).filter(record => !needsRouteReview(record)) : [];
    const segment = scopedRecords.find(record => record.id === segmentId) ?? scopedRecords[0] ?? null;
    const recordedMoving = segment && !segment.content.stopReviewRequired ? segment.content.moving : null;
    const moving = segment?.content.manual.moving ? asRange(segment.content.manual.moving.value) : recordedMoving;
    // The stored moving range deducts only confirmed, separated stops, with overlaps counted once.
    const deductedMinutes = recordedMoving && segment?.content.elapsed
        ? segment.content.elapsed.max - recordedMoving.max : null;

    const routesWithRecords = matchingRoutes.filter(route => routeRecords(route, pairSegments).some(record => !needsRouteReview(record)));
    const representativeRouteIds = page === 'routes' ? routesWithRecords.map(route => route.entityId).sort() : [];
    const representativesQuery = useTelemetryRouteRepresentatives(representativeRouteIds);
    const representatives = (representativesQuery.data?.catalogTelemetryRouteRepresentatives ?? {}) as Record<string, RouteRepresentative>;
    const representative = detailRoute ? representatives[detailRoute.entityId] : undefined;
    const representativeLine = representative?.line;
    const recordLabel = (record: Segment) => `${day(record.content.departure.min)} ${clock(record.content.departure.min)} · ${minuteRange(recordElapsed(record))}`;
    const routeTracks: MapTrack[] = detailRoute ? scopedRecords.map(record => ({
        id: record.id, label: recordLabel(record),
        color: record.id === segment?.id ? '#6946c6' : record.id === representativeLine?.id ? '#117765' : '#627997',
        points: record.content.rawPath ?? [],
        dashed: record.id === representativeLine?.id && record.id !== segment?.id,
    })) : routesWithRecords.flatMap((route, index) => {
        const line = representatives[route.entityId]?.line;
        return line ? [{ id: route.entityId, label: routeName(route), color: routeTrackColors[index % routeTrackColors.length]!, points: line.points }] : [];
    });
    if (detailRoute && representativeLine && !routeTracks.some(track => track.id === representativeLine.id)) {
        routeTracks.unshift({
            id: representativeLine.id, label: '대표 기록 · ' + day(representativeLine.at),
            color: '#117765', points: representativeLine.points, dashed: true,
        });
    }
    routeTracks.sort((left, right) => Number(left.id === segment?.id) - Number(right.id === segment?.id));
    const reviewRecords = pairSegments.filter(record => needsRouteReview(record) ||
        !matchingRoutes.some(route => route.entityId === record.content.routeBinding?.routeId &&
            record.content.routeBinding.direction === 'FORWARD'));
    const linked = rows.filter(r => r.decision?.placeId && !r.needsReview), needs = rows.filter(r => r.needsReview || !r.decision?.placeId);
    const shown = rows.filter(r => (mode === 'all' || mode === 'linked' && linked.includes(r) || mode === 'review' && needs.includes(r)) && (!guide || r.evidence?.events.some(e => e.sourceUserId === guide)));
    const current = (page === 'visits' ? shown : rows).find(row => row.id === visitId) ??
        (page === 'visits' ? ((relatedPlaceId || occurrenceId || mode === 'review') ? shown[0] ?? null : null) : rows.find(row => row.needsReview) ?? rows[0] ?? null);
    const savedPlace = current?.decision?.placeId ?? '';
    const visitDecision = current?.decision;
    const gpsTiming = visitDecision?.evidenceGeneration === current?.latestEvidence
        ? visitDecision?.auto.candidates.find(candidate => candidate.place.id === selection)
        : undefined;
    const savedRole = String(current?.decision?.manual.role?.value ?? '');
    const savedReasonCode = String(current?.decision?.manual.reasonCode?.value ?? '');
    const visitDirty = page === 'visits' && !!current && (
        selection !== savedPlace || visitRole !== savedRole || visitReasonCode !== savedReasonCode || !!reason.trim()
    );
    const canSaveVisit = !visitConflict && !!(visitDirty && current && policy && visitReasonCode);
    const draftPlace = places.find(p => p.id === selection), rule = places.find(p => p.id === rulePlace);
    const rawPoints: TelemetryPoint[] = page === 'routes' ? segment?.content.rawPath ?? [] : current?.decision?.auto?.rawPoints ?? current?.evidence?.events[0]?.points ?? [];
    const selectedTimes = eventTimes(current), margin = (policy?.content.values.boundaryToleranceMinutes ?? 0) * 60000;
    const points = page === 'routes' ? rawPoints : rawPoints.filter(p => p.at == null || selectedTimes.start == null || selectedTimes.end == null || p.at >= selectedTimes.start - margin && p.at <= selectedTimes.end + margin);
    const proposals=visitAnalysis.stamp===JSON.stringify([rows.map(target),places.map(p=>[p.id,p.version]),policy?.version])?visitAnalysis.rows:{};
    const proposal=current?proposals[current.id]:null;
    const candidateIds = (proposal?.auto?.candidates??current?.decision?.auto?.candidates??[]).map(c=>c.place.id);
    const candidates = places.filter(p => p.usageStatus==='ACTIVE'&&(candidateIds.includes(p.id) || p.id === current?.decision?.placeId || p.id === selection));
    const ruleDirty = !!rule && (String(rule.content.visitRadiusM ?? '') !== radius || (rule.content.visitJudgmentType ?? 'STAY') !== ruleMode || (ruleMode === 'STAY' && String(rule.content.visitMinStayMinutes ?? '') !== stay));
    const mapPlaces: MapPlace[] = places.filter(p => page === 'rules' ? p.id === rule?.id : page === 'routes' ? [activePair?.from, activePair?.to].includes(p.id) : candidates.some(c => c.id === p.id)).map(p => ({ id: p.id, name: p.content.name, latitude: p.content.latitude ?? null, longitude: p.content.longitude ?? null, radius: p.content.visitRadiusM ?? policy?.content.values.defaultRadiusM ?? null }));
    const stamp = JSON.stringify([rows.map(target), segments.map(s => [s.id, s.latestRevision, s.effectiveValid]), places.map(p => [p.id, p.version]), policies.map(p => [p.version, p.status]), view.filters]);
    const analysisStamp=JSON.stringify([rows.map(target),places.map(p=>[p.id,p.version]),policy?.version]);
    useEffect(()=>{let active=true;setAnalysisError('');if(page !== 'visits' || !policy || !rows.length || rows.length > 100){setVisitAnalysis({stamp:'',rows:{}});return;}void readVisitAnalysis({variables:{input:{targets:rows.map(target),policyVersion:policy.version,retainProtected:false}}}).then(result=>{if(!active)return;if(result.error)throw result.error;const compared=result.data.catalogTelemetryPreview as Preview;setVisitAnalysis({stamp:analysisStamp,rows:Object.fromEntries(compared.rows.filter(r=>r.status!=='FAILED').map(r=>[r.id,r.after]))});}).catch(e=>{if(active)setAnalysisError((e as Error).message);});return()=>{active=false;};},[analysisStamp,readVisitAnalysis,page]);
    const previewStamp = JSON.stringify([stamp, rule?.id, radius, stay, ruleMode, policy?.version, ruleReviewOnly]);
    const comparison = ruleComparison?.stamp === previewStamp ? ruleComparison.preview : null;
    const ruleRecords = ruleReviewOnly ? rows.filter(row => row.needsReview) : rows;
    const scopePending = dateStart !== localDate(view.filters.from) || dateEnd !== localDate(view.filters.to) ||
        project !== view.filters.projectId;
    const ruleRecord = !scopePending && comparison?.rows.some(row => row.id === ruleRecordId)
        ? rows.find(row => row.id === ruleRecordId) : undefined;
    const ruleMapPoints = ruleRecord?.evidence?.events.flatMap(event => event.points) ?? [];
    const ruleCoordsReady = !!rule && validRadiusCenter(rule.content.latitude, rule.content.longitude);
    const appliedRuleRadius = rule?.content.visitRadiusM ?? policy?.content.values.defaultRadiusM;
    const changedRuleRows = comparison?.rows.filter(row => row.status === 'CHANGED') ?? [];
    const protectedRuleRows = comparison?.rows.filter(row => row.status === 'PROTECTED') ?? [];
    const affectedRuleMovements = new Set(changedRuleRows.flatMap(row => row.impact?.map(item => item.id) ?? [])).size;
    const rulePreviewRow = ruleRecord && comparison?.rows.find(row => row.id === ruleRecordId);
    const stampRef = useRef(previewStamp);
    stampRef.current = previewStamp;
    useEffect(() => {
        if (ruleComparison && (ruleComparison.stamp !== previewStamp || scopePending)) {
            setChosenChanges([]);
            setRuleRecordId('');
        }
    }, [ruleComparison, previewStamp, scopePending]);
    function resetVisitDraft() {
        setVisitConflict(false);
        setSelection(savedPlace);
        setVisitRole(savedRole);
        setVisitReasonCode(savedReasonCode);
        setReason('');
    }
    useEffect(() => {
        const id = current?.id ?? '';
        if (page === 'visits' && id && draftVisitId.current === id && visitDirty && !resetVisitAfterSave.current) {
            setVisitConflict(true);
            return;
        }
        draftVisitId.current = id;
        resetVisitAfterSave.current = false;
        resetVisitDraft();
    }, [page, current?.id, current?.latestDecision, current?.latestEvidence]);
    useEffect(() => {
        if (!visitDirty && !(page === 'rules' && ruleDirty)) return;
        const unload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
        const leaveByLink = (event: MouseEvent) => {
            const link = (event.target as Element | null)?.closest<HTMLAnchorElement>('a[href]');
            if (!link || link.target === '_blank' || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            if (!window.confirm(page === 'rules' ? '저장하지 않은 판정 기준을 버리고 이동할까요?' : '저장하지 않은 방문 초안을 버리고 이동할까요?')) {
                event.preventDefault();
                event.stopPropagation();
            }
        };
        window.addEventListener('beforeunload', unload);
        document.addEventListener('click', leaveByLink, true);
        return () => {
            window.removeEventListener('beforeunload', unload);
            document.removeEventListener('click', leaveByLink, true);
        };
    }, [visitDirty, ruleDirty, page]);
    useEffect(() => { if (!rule)
        return; setRadius(String(rule.content.visitRadiusM ?? '')); setStay(String(rule.content.visitMinStayMinutes ?? '')); setRuleMode(rule.content.visitJudgmentType ?? 'STAY'); setComparison(null); setRuleRecordId(''); setChosenChanges([]); }, [rule?.id, rule?.version]);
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
    function navigateVisit(run: () => void) {
        if (visitDirty) setVisitNavigation({ run });
        else run();
    }
    function endpointLinks(record: Segment) {
        return (['출발', '도착'] as const).map((label, index) => {
            const id = index === 0 ? record.fromOccurrenceId : record.toOccurrenceId;
            return <Link key={label} className="op-button" to={`/dataset/telemetry?screen=visits&occurrenceId=${encodeURIComponent(id)}`}>{label} 방문 열기</Link>;
        });
    }
    function changePage(next: typeof page) {
        if (next === page) return;
        if (page === 'rules' && ruleDirty) {
            if (!window.confirm('저장하지 않은 판정 기준을 버리고 이동할까요?')) return;
            setRulePlace('');
            setComparison(null);
            setReason('');
        }
        navigateVisit(() => switchPage(next));
    }
    function switchPage(next: typeof page) {
        commands.clearMessage();
        setPage(next);
        setView(old => ({ ...old, tab: next === 'rules' ? 'policy' : next === 'routes' ? 'segments' : 'visits' }));
        setParams(previous => {
            const updated = new URLSearchParams(previous);
            for (const key of ['relatedPlaceId', 'occurrenceId', 'queue']) updated.delete(key);
            updated.set('screen', next);
            return updated;
        }, { replace: true });
        setDetailRouteId('');
        setDrawer('none');
        setError('');
    }
    function chooseVisit(row: Occurrence) {
        if (row.id === visitId) return;
        navigateVisit(() => {
            commands.clearMessage();
            setVisitId(row.id);
            setView(old => ({ ...old, detailId: row.id }));
            setDrawer('none');
        });
    }
    async function safely(fn: () => Promise<unknown>) { setError(''); try {
        await fn();
    }
    catch (e) {
        setError((e as Error).message);
    } }
    async function reload() {
        await Promise.all([query.refetch(), placesQuery.refetch(), routesQuery.refetch(),
            ...(representativeRouteIds.length ? [representativesQuery.refetch()] : [])]);
        setVisitPreviewRefresh(value => value + 1);
    }
    async function plan(operation: string, payload: Record<string, unknown>, title: string, note = reason, next: (() => void) | null = null) { if (busy || commands.loading || query.loading)
        return; const why = note.trim(); if (!why) {
        setError(operation === 'GPS_APPLY' ? '반영 사유를 입력해주세요.' : operation.startsWith('GPS_RULE_') ? '변경 사유를 입력해주세요.' : '보완 사유를 입력해주세요.');
        return;
    }
        afterVisitSave.current = next;
        setPreparedStamp(stamp);
        setPendingTitle(title);
        await commands.plan(operation, { ...payload, reason: why });
    }
    async function save() { setError(''); setBusy(true); try {
        const receipt = await commands.apply();
        if (receipt?.status === 'FAILED') {
            setError(receipt.errorMessage ?? '저장하지 못했습니다. 다시 시도해주세요.');
            if (commands.preview?.operation === 'GPS_FOLLOWUP') setVisitPreviewRefresh(value => value + 1);
            return;
        }
        if (receipt) {
            if (commands.preview?.operation === 'GPS_DECIDE') resetVisitAfterSave.current = receipt.status === 'SUCCEEDED';
            await reload();
            setPendingTitle('');
            setReason('');
            setComparison(null);
            setDrawer('none');
            if (commands.preview?.operation === 'GPS_DECIDE') {
                const next = afterVisitSave.current;
                afterVisitSave.current = null;
                next?.();
            }
        }
    }
    finally {
        setBusy(false);
    } }
    function planVisit(fields: Record<string, unknown>, reset: string[] = [], title = '장소 연결 저장', note = reason, next: (() => void) | null = null) { if (!current || !policy || visitConflict)
        return; return plan('GPS_DECIDE', { ...target(current), policyVersion: policy.version, fields, reset }, title, note, next); }
    function planVisitSave(next: (() => void) | null = null) {
        if (!canSaveVisit) return;
        const role = selection && visitRole;
        const reset = !role && savedRole ? ['role'] : [];
        return planVisit({
            placeId: selection || null, hold: false, ...(role ? { role } : {}), reasonCode: visitReasonCode,
        }, reset, '장소 연결 저장 · 재판정', reason.trim() || visitReasons[visitReasonCode as keyof typeof visitReasons], next);
    }
    async function applyFilters(start = dateStart, end = dateEnd, team = project) { commands.clearMessage(); const from = start ? new Date(start + 'T00:00:00+08:00').toISOString() : '', to = end ? new Date(end + 'T23:59:59.999+08:00').toISOString() : ''; const next = { ...view.filters, from, to, projectId: team }; filterTelemetryRequest(next); setView(old => ({ ...old, filters: next, draftFilters: next, detailId: '' })); setVisitId(''); }
    function selectRulePlace(id: string) {
        if (id === rulePlace) return;
        if (ruleDirty && !window.confirm('저장하지 않은 판정 기준을 버리고 다른 장소를 볼까요?')) return;
        setRulePlace(id);
        setReason('');
    }
    async function applyRuleScope() {
        if (dateStart && dateEnd && dateStart > dateEnd) {
            throw Error('종료일을 시작일과 같거나 그 이후로 선택해주세요.');
        }
        await applyFilters();
    }
    async function previewChanges() { if (!policy || !rule || !ruleCoordsReady || scopePending) {
        setError('검토할 판정 기준이 아직 없습니다.');
        return;
    } const targets = ruleRecords.map(target); if (!targets.length) {
        setError('조회 범위에 기록이 없습니다.');
        return;
    } if (targets.length > 100) {
        setError('한 번에 100개까지 비교할 수 있습니다. 기간이나 여행팀을 좁혀주세요.');
        return;
    } const radiusM = telemetryOptionalNumber(radius), minStayMinutes = ruleMode === 'PASS' ? null : telemetryOptionalNumber(stay); if (ruleDirty && (!radiusM || ruleMode === 'STAY' && minStayMinutes == null))
        throw Error('반경과 최소 체류시간을 확인해주세요.'); const start = previewStamp; const response = await readPreview({ variables: { input: { targets, policyVersion: policy.version, retainProtected: false, ...(ruleDirty ? { placeDraft: { placeId: rule!.id, radiusM, mode: ruleMode, minStayMinutes } } : {}) } } }); if (response.error)
        throw response.error; if (stampRef.current === start) {
        const preview = response.data.catalogTelemetryPreview as Preview;
        const results = preview.rows.flatMap(row => {
            if (row.status === 'FAILED') return [row];
            const decisions = [row.before, row.after];
            const related = decisions.some(decision => decision?.placeId === rule.id ||
                decision?.auto.candidates.some(candidate => candidate.place.id === rule.id));
            if (!related) return [];
            const manual = row.before?.manual;
            const protectedVisit = manual && (Object.hasOwn(manual, 'placeId') || manual.hold?.value === true);
            return protectedVisit ? [{ ...row, status: 'PROTECTED' }] : [row];
        });
        setComparison({ preview: { ...preview, rows: results }, stamp: start });
        setRuleRecordId((results.find(row => row.status === 'CHANGED') ?? results.find(row => row.status !== 'FAILED'))?.id ?? '');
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
    useEffect(() => { const dialog = document.querySelector<HTMLElement>(commands.preview ? '.op-confirm' : visitNavigation ? '.op-visit-unsaved' : drawer !== 'none' ? '.op-drawer' : '[data-no-dialog]'); if (!dialog)
        return; const previous = document.activeElement as HTMLElement | null; dialog.tabIndex = -1; dialog.focus(); const keys = (event: KeyboardEvent) => { if (event.key === 'Escape' && !dialogBusy.current) {
        event.preventDefault();
        if (commands.preview) {
            afterVisitSave.current = null;
            commands.discardPreview();
        } else if (visitNavigation) setVisitNavigation(null);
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
        previous.focus(); }; }, [commands.preview?.id, drawer, visitNavigation]);
    function searchPair(pair: RoutePair) {
        if (dateStart && dateEnd && dateStart > dateEnd) {
            setError('종료일을 시작일과 같거나 그 이후로 선택해주세요.');
            return false;
        }
        setActivePair(pair);
        setDetailRouteId('');
        setSegmentId('');
        setReviewRecordId('');
        void safely(async () => {
            await applyFilters();
            if (representativeRouteIds.length) await representativesQuery.refetch();
        });
        return true;
    }
    function openRoute(id: string, trigger: HTMLButtonElement) {
        routeDetailTrigger.current = trigger;
        setRouteGpsOpen(false);
        setDetailRouteId(id);
        setDetailTab('records');
        setSegmentId('');
        setCursorEvent('');
        setReason('');
        requestAnimationFrame(() => routeDetailHeading.current?.focus());
    }
    function closeRoute() {
        setDetailRouteId('');
        setReason('');
        setError('');
        commands.clearMessage();
        requestAnimationFrame(() => routeDetailTrigger.current?.focus());
    }
    const { from: appliedFrom, to: appliedTo, projectId: appliedProject } = view.filters;
    const periodLimited = !!(appliedFrom || appliedTo);
    const title = page === 'visits' ? '방문 기록에 장소 연결' : page === 'routes'
        ? '경로'
        : '장소 판정 기준 · 재분석';
    return <fieldset className="telemetry-operator" data-screen={page} aria-label="현장 방문·경로 관리" data-telemetry-workspace aria-busy={disabled} disabled={disabled}>
 <header className="op-header"><div><p className="op-breadcrumb">일정 데이터 관리 / 방문·이동 기록 / {page === 'rules' ? '판정 기준' : page === 'routes' ? '경로' : '방문 기록에 장소 연결'}</p><h1>{title}</h1></div><DatasetHeaderActions className="op-header-actions" label="방문·이동 기록 화면">{(page !== 'routes' || detailRoute) && <><button className="op-button" onClick={() => changePage('visits')} aria-current={page === 'visits' ? 'page' : undefined}>방문 기록에 장소 연결</button><button className="op-button" onClick={() => changePage('rules')} aria-current={page === 'rules' ? 'page' : undefined}>판정 기준</button><button className="op-button" onClick={() => changePage('routes')} aria-current={page === 'routes' ? 'page' : undefined}>경로</button><button className="op-icon-button" aria-label="연동 상태와 추가 도구" onClick={() => setDrawer('jobs')}>⋯</button></>}{page === 'routes' && <Link className="op-button" to="/dataset/places/route-observations">이전 경로 분석 →</Link>}</DatasetHeaderActions></header>
 {page === 'visits' && scope === 'source' && <DatasetSearchSection title="방문 기록 검색" className="op-filter"><div className="op-filter-grid"><label>기록 기간 · 울란바토르 현지 시각<div className="op-date-pair">{!dateOpen ? <button className="op-button op-date-summary" onClick={() => setDateOpen(true)}>전체 기간 <span aria-hidden="true">⌄</span></button> : <><input aria-label="기록 시작일" type="date" value={dateStart} onChange={e => setDateStart(e.target.value)}/><span>~</span><input aria-label="기록 종료일" type="date" value={dateEnd} onChange={e => setDateEnd(e.target.value)}/></>}</div></label><label>여행팀<AppSelect aria-label="여행팀" value={project} onChange={e => setProject(e.target.value)}><option value="">전체 여행팀</option>{projectNames.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</AppSelect></label><label>가이드<AppSelect aria-label="가이드" value={guide} onChange={e => { const next = e.target.value; navigateVisit(() => setGuide(next)); }}><option value="">전체</option>{guides.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</AppSelect></label><button className="op-button dataset-query-submit" disabled={disabled} onClick={() => navigateVisit(() => void safely(applyFilters))}>조회</button></div></DatasetSearchSection>}
 {(error || commands.message) && <p ref={feedback} tabIndex={-1} className={error ? 'op-feedback error' : 'op-feedback'} role={error ? 'alert' : 'status'}>{error || commands.message}</p>}
 {query.error && <div className="op-feedback error" role="alert">기록을 불러오지 못했습니다. <button onClick={() => void safely(reload)}>다시 조회</button></div>}
 {query.loading && <p role="status" className="op-loading">현장 기록을 불러오는 중입니다…</p>}
 {page === 'visits' && <>
 <section className="op-panel op-records"><DatasetListHeading title={relatedPlaceId ? (places.find(place => place.id === relatedPlaceId)?.content.name ?? '선택 장소') + ' 방문 기록' : '방문 기록'} count={shown.length+'건'} mode="filter" groupLabel="방문 기록 상태"
   choices={[{value:'all',label:'전체 '+(data?.visitTotal ?? rows.length)},{value:'linked',label:'연결 완료 '+(data ? data.visitTotal - data.reviewTotal : 0)},{value:'review',label:'확인 필요 '+(data?.reviewTotal ?? needs.length)}] as const}
   value={mode} onChange={value=>{if(value!==mode)navigateVisit(()=>setMode(value));}}/>
   <div className="op-table-scroll dataset-list-scroll"><DatasetTable scroll="parent" className="op-table"><thead><tr><th>방문일</th><th>기록 구간</th><th>가이드</th><th>연결 장소 · 확인 사유</th><th>상태</th></tr></thead><tbody>{shown.map((row, i) => { const t = eventTimes(row); return <tr key={row.id} data-active={current?.id===row.id} data-visit-row={row.id} onClick={() => chooseVisit(row)}><td><button className="dataset-row-title" aria-pressed={current?.id===row.id} onClick={event => { event.stopPropagation(); chooseVisit(row); }}>{day(t.start)} · 방문 {String(i + 1).padStart(2, '0')}</button></td><td>{clock(t.start)}~{clock(t.end)}</td><td>{rawName(row, 'guideName', '이름 미연결')}</td><td>{row.needsReview ? (row.decision?.auto.quality.reasons ?? []).slice(0, 2).map(reasonLabel).join(' · ') || '새 근거 또는 장소 연결 확인' : row.decision?.place?.name ?? '장소 연결 확인'}</td><td><span className={'op-status ' + (row.needsReview ? 'amber' : 'green')}>{row.needsReview && !['HOLD', 'UNLINKED'].includes(row.decision?.status ?? '') ? '검토 필요' : statusText[row.decision?.status ?? 'UNJUDGED'] ?? '검토 필요'}</span></td></tr>; })}</tbody></DatasetTable></div>{!shown.length && <div className="op-empty">조회 조건에 맞는 방문 후보가 없습니다.<small>기간과 여행팀을 바꾸거나 전체 기록을 확인해보세요.</small></div>}</section>
 {current && <>
 <div className="op-split"><div>
    <TelemetryMap title={`${day(dates.start)} · ${clock(dates.start)}~${clock(dates.end)} 방문 근거`}
        places={mapPlaces} points={points} selectedPlaceId={selection} onPlace={setSelection} maxGap={policy?.content.values.maxGapMinutes}/>
    <div className="visit-map-details">
    <section className="op-panel" aria-label="GPS 추정 시각">
        <div className="op-section-title"><h2>GPS 추정 시각</h2><p>울란바토르 현지 시각</p></div>
        <div className="op-correction-summary">
            <div><small>도착 추정</small><b>{visitTimeRange(gpsTiming?.arrival)}</b></div>
            <div><small>출발 추정</small><b>{visitTimeRange(gpsTiming?.departure)}</b></div>
        </div>
        {!selection && <p className="op-muted">장소 후보를 선택하면 해당 장소의 추정 시각을 볼 수 있어요.</p>}
    </section>
    <VisitMovementPreview key={`${current.id}:${current.latestDecision}:${visitPreviewRefresh}`} visit={current} policyVersion={policy?.version}
        placeId={selection} dirty={selection !== savedPlace} placeName={placeName}/>
    </div>
 </div>
 <aside><section className="op-panel op-candidate-panel"><div className="op-section-title"><h2>연결할 장소</h2>{visitDirty && <span className="op-badge purple">저장 전</span>}</div>
 {visitConflict && <div className="op-note" role="alert">
    최신 근거 또는 판정이 바뀌었습니다. 초안을 확인한 뒤 최신 판정을 불러와주세요.
    <button type="button" className="op-button" onClick={resetVisitDraft}>초안 버리고 최신 판정 불러오기</button>
 </div>}
 {analysisError&&<p role="alert">장소 대조 실패: {analysisError}</p>}{!candidates.length&&<p className="op-note">현재 GPS와 판정 범위가 겹치는 활성 등록 장소가 없습니다. 장소를 확인하거나 미연결로 유지하세요.</p>}{candidates.map(p => <label key={p.id} className={'op-candidate ' + (selection === p.id ? 'is-selected' : '')}><input type="radio" name="candidate" checked={selection === p.id} onChange={() => setSelection(p.id)}/><div><b>{p.content.name}</b><small>{p.content.placeType === 'GATE' ? '출입 지점' : p.content.placeType === 'LODGING' ? '숙소 대표 위치' : '등록 장소'} · {p.content.parentPlaceId ? '상위 장소 연결됨' : '독립 장소'}</small><span>{p.id === current?.decision?.placeId ? '현재 연결된 장소' : 'GPS 후보'}</span></div><Link to={`/dataset/places/${p.id}/edit`}><EditActionLabel>장소 편집</EditActionLabel></Link></label>)}<div className="op-candidate-other"><label>등록 장소에서 선택<AppSelect aria-label="연결할 장소" value={selection} onChange={e => setSelection(e.target.value)}><option value="">미연결로 유지</option>{places.filter(p=>p.usageStatus==='ACTIVE'||p.id===current?.decision?.placeId).map(p => <option key={p.id} value={p.id}>{p.content.name}</option>)}</AppSelect></label><Link className="op-button" to="/dataset/places/new">+ 장소 등록</Link></div><div className="op-visit-fields">
    <label>연결 역할 (선택)<AppSelect aria-label="연결 역할" value={selection ? visitRole : ''} disabled={!selection} onChange={event => setVisitRole(event.target.value)}>
        <option value="">미지정</option>
        {Object.entries(visitRoles).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </AppSelect></label>
    <label>사유 유형<AppSelect aria-label="사유 유형" value={visitReasonCode} onChange={event => setVisitReasonCode(event.target.value)}>
        <option value="">사유 선택</option>
        {Object.entries(visitReasons).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </AppSelect></label>
 </div><label>근거 메모 (선택)<textarea aria-label="보완 사유" rows={2} placeholder="어떤 근거로 이 장소를 선택했나요?" value={reason} onChange={e => setReason(e.target.value)}/></label></section>
 <footer className="op-savebar"><div><strong>저장 대상 · {day(dates.start)} {clock(dates.start)}~{clock(dates.end)} · {draftPlace?.content.name ?? '미연결로 유지'}</strong><small>선택한 방문 기록에 적용</small></div><div className="op-actions"><button className="op-button" disabled={disabled || visitConflict || !current} onClick={() => void planVisit({ hold: true }, [], '방문 검토 보류')}>검토 보류</button><button className="op-button op-primary" disabled={disabled || !canSaveVisit} onClick={() => void planVisitSave()}>연결 저장 · 재판정</button></div></footer>
 </aside></div>
 </>}
 {!current && shown.length > 0 && <p className="op-panel op-muted">목록에서 방문을 선택하면 지도와 저장 대상이 표시됩니다.</p>}
 </>}
 {page === 'routes' && <>
    <RouteRecordSearch allRoutes={routes} onOpenRoute={openRoute} onResetPair={() => {setActivePair(undefined); setDetailRouteId(''); setReviewRecordId('');}} pair={searchedPair} recent={recentPairs} places={placeOptions} placeName={placeName}
        onSearch={searchPair} routes={routesWithRecords.map(route => ({ route, onOpen: trigger => openRoute(route.entityId, trigger) }))}
        segments={pairSegments} periodLimited={periodLimited}
        appliedConditions={[periodLimited && [appliedFrom || '시작일 제한 없음', appliedTo || '종료일 제한 없음'].join(' ~ '), appliedProject && (knownProjects.current.get(appliedProject) || '선택한 여행팀')].filter(Boolean).join(' · ')}
        loading={query.loading || routesQuery.loading || placesQuery.loading}
        failed={!!(query.error || routesQuery.error || placesQuery.error)}
        onRetry={() => void safely(reload)}
        onClearPeriod={() => {
            setDateStart(''); setDateEnd(''); setDateOpen(false); setProject(appliedProject);
            setReviewRecordId('');
            void safely(() => applyFilters('', '', appliedProject));
        }}
        period={<details className="op-route-period">
            <summary className="op-route-chevron"><span>기록 기간</span><b>{dateStart || dateEnd ?
                [dateStart || '시작일 제한 없음', dateEnd || '종료일 제한 없음'].join(' ~ ') : '전체 기간'}</b></summary>
            <div className="op-route-period-fields">
                <label>시작일<input type="date" value={dateStart} onChange={event => setDateStart(event.target.value)}/></label>
                <label>종료일<input type="date" value={dateEnd} onChange={event => setDateEnd(event.target.value)}/></label>
                <small>울란바토르 현지 시각 기준</small>
            </div>
        </details>}
        team={<label className="op-route-team-filter">여행팀
            <AppSelect aria-label="여행팀" value={project} onChange={event => setProject(event.target.value)}>
                <option value="">모든 여행팀</option>
                {projectNames.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </AppSelect>
        </label>}
        map={activePair && <div className="op-route-map-region">
            <TelemetryMap title={detailRoute ? routeName(detailRoute) + ' · 이동 기록' : '경로별 대표 이동 기록'}
                places={mapPlaces} tracks={routeTracks} points={[]} selectedPlaceId={activePair.from} onPlace={() => {}}
                showTrackLegend={false} selectedTrackId={segment?.id} focusEventId={cursorEvent}
                maxGap={policy?.content.values.maxGapMinutes} onTrack={id => {
                    if (detailRoute) {
                        if (scopedRecords.some(record => record.id === id)) { setSegmentId(id); setCursorEvent(''); }
                    } else {
                        document.querySelector<HTMLButtonElement>(`[data-route-card="${CSS.escape(id)}"] button`)?.click();
                    }
                }}/>
            {representativesQuery.error ? <p role="alert">대표 기록을 불러오지 못했습니다. <button type="button" className="op-button" onClick={() => void safely(reload)}>다시 조회</button></p> :
                representativesQuery.loading ? <p role="status">대표 기록을 불러오는 중입니다.</p> :
                detailRoute ? <p className="op-route-map-key">
                    <span>굵은 실선 · 선택 기록</span>
                    {representativeLine && <span>{representativeLine.id === segment?.id ? '선택 기록이 대표 기록입니다' : '점선 · 대표 기록'}</span>}
                </p> : routesWithRecords.length > 0 && <ul className="op-route-map-key">
                    {routesWithRecords.map((route, index) => <li key={route.entityId}>
                        {representatives[route.entityId]?.line && <i style={{ background: routeTrackColors[index % routeTrackColors.length] }}/>}
                        {routeName(route)} · {representatives[route.entityId]?.line ? '대표 기록' :
                            representatives[route.entityId]?.state === 'UNAVAILABLE' ? '대표 확인 필요' : '대표 기록 미표시'}
                    </li>)}
                </ul>}
                    {detailRoute && detailTab === 'records' && segment && <details className="op-route-gps" open={routeGpsOpen}
                        onToggle={event => setRouteGpsOpen(event.currentTarget.open)}>
                        <summary>기록 재생</summary>
                        {routeGpsOpen && <div className="op-route-playback">
                            <OperatorTimeline key={segment.id} segment={segment} onCursor={setCursorEvent}/>
                        </div>}
                    </details>}
        </div>}
        selectedRouteId={detailRoute?.entityId}
        detail={detailRoute && <aside id="op-route-detail" className="op-route-detail" aria-labelledby="op-route-detail-heading">
            <div className="op-route-detail-heading">
                <h2 id="op-route-detail-heading" ref={routeDetailHeading} tabIndex={-1}>{routeName(detailRoute)}</h2>
                <button type="button" className="journey-icon-button" aria-label="경로 목록으로" title="경로 상세 닫기" onClick={closeRoute}>
                    <JourneyIcon name="close"/>
                </button>
            </div>

            <div className="op-route-view-tabs dataset-tabs" role="tablist" aria-label="조회 항목" onKeyDown={event => {
                if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                event.preventDefault();
                const next = event.key === 'Home' ? 'records' : event.key === 'End' ? 'estimate' : detailTab === 'records' ? 'estimate' : 'records';
                setDetailTab(next);
                event.currentTarget.querySelector<HTMLElement>(`#op-route-${next}-tab`)?.focus();
            }}>
                {([['records', '실제 이동 기록'], ['estimate', '예상시간 설정']] as const).map(([id, label]) =>
                    <button key={id} type="button"
                        id={`op-route-${id}-tab`} role="tab" aria-selected={detailTab === id} aria-controls={`op-route-${id}-panel`}
                        tabIndex={detailTab === id ? 0 : -1} onClick={() => setDetailTab(id)}>{label}</button>
                )}
            </div>
            <div id="op-route-records-panel" role="tabpanel" aria-labelledby="op-route-records-tab" hidden={detailTab !== 'records'}>
                {detailTab === 'records' && <div>
                    <section className="op-panel op-route-comparison">
                        <h2>실제 이동 기록 · {scopedRecords.length}건</h2>
                        {segment ? <>
                            <ul className="op-route-record-list" aria-label="이 경로의 이동 기록">
                                {scopedRecords.map(record => <li key={record.id}>
                                    <button type="button" className="op-button" data-record-id={record.id} aria-pressed={segment.id === record.id} onClick={() => {
                                        setSegmentId(record.id); setCursorEvent('');
                                    }}>
                                        {recordLabel(record)}
                                        {representativeLine?.id === record.id && <span>대표{representative?.state === 'AUTO' ? ' · 자동' : ''}</span>}
                                    </button>
                                </li>)}
                            </ul>
                            <dl className="op-record-times">
                                <div><dt>전체 경과{segment.content.manual.elapsed && ' · 직접 입력'}</dt><dd>{minuteRange(recordElapsed(segment))}</dd></div>
                                <div><dt>차감한 정차</dt><dd>{deductedMinutes == null ? '미확인' : minuteRange({ min: deductedMinutes, max: deductedMinutes })}</dd></div>
                                <div><dt>정차 제외{segment.content.manual.moving && ' · 직접 입력'}</dt><dd>{minuteRange(moving)}</dd></div>
                            </dl>
                            <p className="text-xs text-slate-500">{clock(segment.content.departure.min)} 출발 → {clock(segment.content.arrival.max)} 도착</p>
                            {employee?.role === 'ADMIN' && representative && representative.state !== 'AUTO' && <details className="op-route-representative">
                                <summary className="op-route-chevron">대표 기록 설정</summary>
                                <p>{representative.state === 'UNAVAILABLE' ? '저장된 대표 기록을 다시 확인해주세요.' :
                                    representative.line ? '현재 대표 · ' + day(representative.line.at) : '지도의 비교 기준이 될 기록을 선택하세요.'}</p>
                                <label>변경 사유<input value={reason} onChange={event => setReason(event.target.value)}/></label>
                                <div className="op-actions">
                                    <button type="button" className="op-button" disabled={disabled || !reason.trim() || !!segment.content.manual.lineExcluded?.value ||
                                        !!segment.content.quality?.reasons?.length || (segment.content.rawPath?.length ?? 0) < 2 ||
                                        segment.id === representative.line?.id}
                                        onClick={() => void plan('GPS_ROUTE_REPRESENTATIVE', {
                                            kind: 'ROUTE', entityId: detailRoute.entityId, expectedVersion: detailRoute.currentVersionNumber,
                                            record: { id: segment.id, revision: segment.latestRevision },
                                        }, '대표 기록 지정')}>선택 기록을 대표로 지정</button>
                                    {(representative.state === 'MANUAL' || representative.state === 'UNAVAILABLE') && <button type="button"
                                        className="op-button" disabled={disabled || !reason.trim()}
                                        onClick={() => void plan('GPS_ROUTE_REPRESENTATIVE', {
                                            kind: 'ROUTE', entityId: detailRoute.entityId, expectedVersion: detailRoute.currentVersionNumber, record: null,
                                        }, '대표 기록 해제')}>지정 해제</button>}
                                </div>
                            </details>}
                            <div className="op-route-record-actions">
                                <button type="button" aria-label="정차 기록 검토" onClick={() => setDrawer('stops')}>
                                    <span className="op-route-action-copy">
                                        <span className="op-route-action-title"><strong>정차 기록 검토</strong>
                                            {segment.content.stopReviewRequired && <span className="op-status amber">확인 필요</span>}
                                        </span>

                                    </span>
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
                                </button>
                                {endpointLinks(segment)}
                            </div>
                        </> : <p>현재 조회 조건에서 이 경로에 연결된 유효한 이동 기록이 없습니다.</p>}
                    </section>

                </div>}
            </div>
            <div id="op-route-estimate-panel" role="tabpanel" aria-labelledby="op-route-estimate-tab" hidden={detailTab !== 'estimate'}>
                <RouteEstimatePanel key={`${detailRoute.entityId}:${detailRoute.currentVersionNumber}`} route={detailRoute}
                    filters={filterTelemetryRequest(view.filters)} stamp={stamp} plan={plan}
                    canEdit={employee?.role === 'ADMIN'} reason={reason} onReason={setReason}/>
            </div>
        </aside>}
        visitQueue={<button type="button" className="op-button" disabled={!data?.reviewTotal} onClick={() => {
            setGuide(''); setMode('review'); setVisitId(needs[0]?.id ?? '');
            setParams({ screen: 'visits', queue: 'review' });
        }}>장소 확인 필요 {data?.reviewTotal ?? 0}건</button>}
        reviewCount={reviewRecords.length}
        review={<details className="op-route-review" key={activePair && JSON.stringify(activePair)}>
            <summary className="op-route-chevron"><span>확인 필요한 기록 {reviewRecords.length}건</span></summary>
            <p className="op-muted">경로 연결을 확인해야 하는 기록입니다. 경로별 소요시간 집계에서 제외돼요.</p>
            {reviewRecords.map(record => <div key={record.id} className="mt-3">
                <b>{day(record.content.departure.min)} {clock(record.content.departure.min)}</b> · 실제 경과 {minuteRange(recordElapsed(record))}
                <button type="button" className="op-button op-route-gps-button ml-3" aria-expanded={reviewRecordId === record.id}
                    onClick={() => setReviewRecordId(previous => previous === record.id ? '' : record.id)}>GPS 근거 <span aria-hidden="true">{reviewRecordId === record.id ? '−' : '+'}</span></button>
                {endpointLinks(record)}
                {reviewRecordId === record.id && <>
                    <TelemetryMap title="확인 필요한 이동" places={mapPlaces} points={record.content.rawPath}
                        selectedPlaceId={activePair?.from ?? ''} onPlace={() => {}} maxGap={policy?.content.values.maxGapMinutes}/>

                </>}
            </div>)}
        </details>}
    />
 </>}
 {page === 'rules' && <div className="op-route-search op-rules">
    <section className="op-rule-place" aria-label="대상 장소">
        <label>장소 선택
            <AppSelect aria-label="판정 기준 장소" value={rulePlace} onChange={event => selectRulePlace(event.target.value)}>
                <option value="">장소 선택</option>
                {places.filter(place => place.usageStatus === 'ACTIVE' && place.content.placeType !== 'AREA')
                    .map(place => <option key={place.id} value={place.id}>{place.content.name}</option>)}
            </AppSelect>
        </label>
        {rule && <Link className="op-button" to={`/dataset/places/${rule.id}/edit`}><EditActionLabel>장소 편집</EditActionLabel></Link>}
    </section>
    {rule && <>
        {!ruleCoordsReady && <section className="op-route-results" role="status">
            이 장소에 좌표가 없어요. 장소 편집에서 위치를 먼저 등록해주세요.
        </section>}
        <div className="op-route-workspace" data-has-map="true">
            <div className="op-rule-map">
                <TelemetryMap key={ruleRecordId || rule.id} title={ruleRecord
                    ? `${day(eventTimes(ruleRecord).start)} ${clock(eventTimes(ruleRecord).start)} · 선택한 방문`
                    : `${rule.content.name} · 판정 범위`}
                    places={mapPlaces} points={ruleMapPoints} selectedPlaceId={rule.id} onPlace={() => {}}
                    draftRadius={ruleDirty && Number(radius) > 0 ? Number(radius) : null} maxGap={policy?.content.values.maxGapMinutes}/>
                <p className="op-route-search-hint">현재 반경 {appliedRuleRadius == null ? '미설정' : `${appliedRuleRadius}m`}
                    {rule.content.visitRadiusM == null && appliedRuleRadius != null && ' · 공통 기준'}
                    {ruleDirty && radius && ` / 초안 ${radius}m`}
                </p>
                {rulePreviewRow && <p className="op-route-search-hint">
                    선택 기록 · {rulePreviewRow.before?.place?.name ?? '미연결'}
                    {rulePreviewRow.status === 'PROTECTED' ? ' · 수동 판정 보호'
                        : ` → ${rulePreviewRow.after?.place?.name ?? '미연결'}`}
                </p>}
            </div>
            <section className="op-route-search-form" aria-label="장소 판정 기준">
                <div className="op-route-search-heading"><h2>방문 판정 기준</h2>
                    <span className={`op-badge ${ruleDirty ? 'purple' : 'green'}`}>{ruleDirty ? '수정 초안' : '저장된 기준'}</span>
                </div>
                <div className="op-route-search-fields">
                    <label>판정 유형<AppSelect aria-label="판정 유형" value={ruleMode} onChange={event => setRuleMode(event.target.value)}>
                        <option value="STAY">체류형 · 머문 기록</option><option value="PASS">통과형 · 지나간 기록</option>
                    </AppSelect></label>
                    <label>판정 반경 (m)<input aria-label="판정 반경" type="number" min="1" value={radius} onChange={event => setRadius(event.target.value)}/></label>
                {ruleMode === 'STAY' ? <label>최소 체류시간 (분)
                    <input aria-label="최소 체류시간" type="number" min="0" value={stay} onChange={event => setStay(event.target.value)}/>
                </label> : null}
                </div>
                <p className="op-route-search-hint">GPS 공통 기준 v {policy?.version ?? '미등록'} · 허용 기록 공백 {policy?.content.values.maxGapMinutes ?? '미설정'}분</p>
                {ruleDirty && <label>변경 사유<textarea aria-label="기준 변경 사유" rows={2} value={reason} onChange={event => setReason(event.target.value)}
                    placeholder="예: 숙소와 출입구의 판정 범위가 겹침"/></label>}
                <div className="op-rule-action"><span className="op-route-search-hint">과거 기록은 별도로 반영합니다.</span>
                    <button className="op-route-search-primary" disabled={disabled || !ruleCoordsReady || !ruleDirty} onClick={() => void safely(async () => { const radiusM = telemetryOptionalNumber(radius), minStayMinutes = ruleMode === 'PASS' ? null : telemetryOptionalNumber(stay); if (!radiusM || ruleMode === 'STAY' && minStayMinutes == null)
        throw Error('반경과 체류시간을 확인해주세요.'); await plan('GPS_RULE_SAVE', { placeId: rule!.id, expectedVersion: rule!.version, mode: ruleMode, radiusM, minStayMinutes }, '장소 판정 기준만 저장'); })}>기준만 저장</button>
                </div>
            </section>
        </div>
        <form className="op-route-search-form" aria-label="과거 기록 재분석 범위" onSubmit={event => {
            event.preventDefault(); void safely(scopePending ? applyRuleScope : previewChanges);
        }}>
            <div className="op-route-search-heading"><h2>과거 기록 재분석</h2>
                <span className="op-route-search-hint">미리 분석은 저장 없이 결과를 비교해요.</span>
            </div>
            <div className="op-rule-scope-fields">
                <label>기록 기간 · 울란바토르 현지 시각
                    <span className="op-date-pair">
                        <input aria-label="기록 시작일" type="date" value={dateStart} onChange={event => setDateStart(event.target.value)}/>
                        <span>~</span>
                        <input aria-label="기록 종료일" type="date" value={dateEnd} onChange={event => setDateEnd(event.target.value)}/>
                    </span>
                </label>
                <label>여행팀<AppSelect aria-label="여행팀" value={project} onChange={event => setProject(event.target.value)}>
                    <option value="">전체 여행팀</option>
                    {projectNames.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </AppSelect></label>
                <label>기록 상태<AppSelect value={ruleReviewOnly ? 'review' : 'all'} onChange={event => setRuleReviewOnly(event.target.value === 'review')}>
                    <option value="all">전체 기록</option><option value="review">확인 필요 기록</option>
                </AppSelect></label>
            </div>
            <div className="op-route-search-actions op-rule-scope-actions">
                <p className="op-route-search-hint">{scopePending ? '바뀐 조회 조건을 적용해주세요.'
                    : `조회 범위 내 방문 ${ruleRecords.length}건`}</p>
                <button className="op-route-search-primary" type="submit" disabled={previewBusy || !scopePending && (!policy || !ruleCoordsReady || !ruleRecords.length)}>
                    {scopePending ? '조회 범위 적용' : previewBusy ? '분석 중…' : '변경 미리 분석'}
                </button>
            </div>
        </form>
        {ruleComparison && (!comparison || scopePending) && <p className="op-note" role="status">기준이나 조회 조건이 바뀌었어요. 결과를 다시 분석해주세요.</p>}
        {comparison && !scopePending && <section className="op-route-results op-rule-results">
            <div className="op-route-search-heading"><h2>과거 기록 비교 결과</h2><span className="op-route-search-hint">저장 전</span></div>
            <p className="op-route-search-hint">
                관련 방문 {comparison.rows.filter(row => row.status !== 'FAILED').length}건 · 변경 {changedRuleRows.length}건 · 유지 {comparison.rows.filter(row => row.status === 'SAME').length}건 · 수동 보호 {protectedRuleRows.length}건
                {affectedRuleMovements > 0 && ` · 다시 확인할 기존 이동 ${affectedRuleMovements}건`}
            </p>
            {comparison.rows.length ? <div className="op-table-scroll"><DatasetReviewTable className="op-table" aria-label="재분석 결과">
                <thead><tr><th>반영</th><th>방문 기록</th><th>현재 판정</th><th>비교 결과</th><th>상태</th></tr></thead>
                <tbody>{comparison.rows.map((row, index) => {
                    const record = rows.find(item => item.id === row.id);
                    const time = eventTimes(record ?? null);
                    const label = { CHANGED: '변경', SAME: '유지', PROTECTED: '수동 보호', FAILED: '분석 실패' }[row.status] ?? row.status;
                    return <tr key={row.id} data-comparison-id={row.id} data-selected={chosenChanges.includes(row.id)} data-active={ruleRecordId===row.id} className={ruleRecordId === row.id ? 'is-selected' : ''}>
                        <td><input aria-label={`비교 결과 ${index + 1} 선택`} type="checkbox" disabled={row.status !== 'CHANGED'}
                            checked={chosenChanges.includes(row.id)} onChange={event => setChosenChanges(ids =>
                                event.target.checked ? [...ids, row.id] : ids.filter(id => id !== row.id))}/></td>
                        <td><button type="button" aria-pressed={ruleRecordId === row.id} onClick={() => setRuleRecordId(row.id)}>
                            {day(time.start)} {clock(time.start)}
                        </button></td>
                        <td>{row.before?.place?.name ?? '미연결'}</td>
                        <td>{row.status === 'PROTECTED' ? '수동 판정 유지' : row.after?.place?.name ?? row.message ?? '미연결'}
                            {row.after && row.status === 'CHANGED' && <small>{statusText[row.after.status] ?? row.after.status}
                                {row.after.auto.quality.reasons[0] && ` · ${reasonLabel(row.after.auto.quality.reasons[0])}`}
                            </small>}
                        </td>
                        <td><span className={`op-status ${row.status === 'SAME' ? 'green' : 'amber'}`}>{label}</span></td>
                    </tr>;
                })}</tbody>
            </DatasetReviewTable></div> : <div className="op-route-empty" role="status">선택한 장소와 관련된 방문 기록이 없어요.</div>}
            {changedRuleRows.length > 0 && <footer className="op-rule-save">
                {!ruleDirty && <label>반영 사유<input aria-label="반영 사유" value={reason} onChange={event => setReason(event.target.value)}/></label>}
                <button className="op-route-search-primary" disabled={disabled || previewBusy || scopePending || !comparison || (!comparison.canApply && !(ruleDirty && policy?.status === 'APPROVED')) || !chosenChanges.length} onClick={() => void safely(async () => { if (!policy || !comparison || scopePending) return; const placeDraft = ruleDirty ? { placeId: rule!.id, mode: ruleMode, radiusM: telemetryOptionalNumber(radius), minStayMinutes: ruleMode === 'PASS' ? null : telemetryOptionalNumber(stay) } : null;
        const start = previewStamp; const response = await readPreview({ variables: { input: { targets: rows.filter(r => chosenChanges.includes(r.id)).map(target), policyVersion: policy.version, retainProtected: false, ...(placeDraft ? { placeDraft } : {}) } } }); if (response.error)
        throw response.error; if (stampRef.current !== start) throw Error('초안 또는 근거가 바뀌었습니다. 다시 비교해주세요.');
        const selected = response.data.catalogTelemetryPreview; if (selected.rows.some((r: Proposal) => { const shown = comparison?.rows.find(row => row.id === r.id); return r.status !== 'CHANGED' || JSON.stringify([r.status, r.before, r.after]) !== JSON.stringify([shown?.status, shown?.before, shown?.after]); })) { setComparison(null); throw Error('선택한 기록의 결과가 달라졌습니다. 다시 비교해주세요.'); }
        if (placeDraft) { const { retainProtected: _protected, ...request } = selected.request; await plan('GPS_RULE_APPLY', { ...request, ...placeDraft, expectedVersion: rule!.version }, `기준 저장·선택 ${chosenChanges.length}건 반영`); }
        else await plan('GPS_APPLY', selected.request, '저장 기준으로 선택 기록 반영'); })}>{ruleDirty ? '기준 저장·' : ''}선택 {chosenChanges.length}건 반영</button>
            </footer>}
        </section>}

    </>}
 </div>}
 {page === 'visits' && <nav aria-label="방문 장소 관련 작업" className="op-visit-links">
   <Link className="op-button" to="/dataset/places/from-samples">+ GPS로 새 장소 등록</Link>
   <Link className="op-button" to="/dataset/places/visit-links">이전 연결 내역</Link>
 </nav>}
 <div className="op-secondary-tools"><span>{data?.hasMore ? '일치하는 기록이 더 있습니다. 기간을 좁혀주세요.' : '선택한 조회 범위의 기록입니다.'}</span><button onClick={() => setDrawer('jobs')}>연동 상태 · 다시 집계</button><button onClick={() => setDrawer('advanced')}>추가 관리 도구</button></div>
 {visitNavigation && !commands.preview && <div className="op-modal-backdrop">
    <section className="op-confirm op-visit-unsaved" role="dialog" aria-modal="true" aria-labelledby="op-visit-unsaved-title">
        <h2 id="op-visit-unsaved-title">저장하지 않은 방문 초안</h2>
        <p>현재 초안을 저장하거나 버린 뒤 이동할 수 있습니다.</p>
        <div className="op-actions">
            <button type="button" className="op-button" onClick={() => setVisitNavigation(null)}>계속 편집</button>
            <button type="button" className="op-button" onClick={() => {
                resetVisitDraft();
                setVisitNavigation(null); visitNavigation.run();
            }}>초안 버리고 이동</button>
            <button type="button" className="op-button op-primary" disabled={!canSaveVisit || disabled} onClick={async () => {
                const next = visitNavigation.run;
                setVisitNavigation(null);
                await planVisitSave(next);
            }}>저장 후 이동</button>
        </div>
    </section>
 </div>}
 {commands.preview && <div className="op-modal-backdrop" role="presentation"><section className="op-confirm" role="dialog" aria-modal="true" aria-labelledby="op-confirm-title"><p className="op-eyebrow">저장 전 확인</p><h2 id="op-confirm-title">{pendingTitle || '선택 변경 저장'}</h2><p>{commands.preview.operation === 'GPS_ROUTE_PROFILE' ? '선택한 경로와 차종의 예상시간 규칙을 저장합니다.' : commands.preview.operation === 'GPS_ROUTE_REPRESENTATIVE' ? '지도에서 비교할 대표 기록 설정을 저장합니다.' : pendingTitle.startsWith('기준 저장·') ? '장소 기준과 선택 기록을 함께 저장합니다. 일부 저장에 실패하면 둘 다 반영하지 않습니다. 이동 구간의 후속 집계는 별도로 처리합니다.' : pendingTitle.includes('기준') ? '장소의 판정 기준을 새 버전으로 저장합니다. 과거 판정은 자동 변경하지 않습니다.' : '선택한 기록의 확인 내용을 저장합니다. 원시 GPS와 이전 판정은 보존합니다.'}</p><dl><dt>대상</dt><dd>{['GPS_ROUTE_PROFILE', 'GPS_ROUTE_REPRESENTATIVE'].includes(commands.preview.operation) && detailRoute ? routeName(detailRoute) : draftPlace?.content.name ?? rule?.content.name ?? '선택한 기록'}</dd><dt>사유</dt><dd>{String(commands.preview.payload.reason ?? (reason || pendingReason))}</dd></dl>{error && <p className="op-feedback error" role="alert">{error}</p>}{preparedStamp !== stamp && <p role="alert">근거가 달라졌습니다. 최신 기록을 다시 확인해주세요.</p>}<div className="op-actions"><button className="op-button" disabled={disabled} onClick={() => commands.discardPreview()}>취소</button><button className="op-button op-primary" disabled={disabled || preparedStamp !== stamp} onClick={() => void safely(save)}>{disabled ? '저장 중…' : '확인하고 저장'}</button></div></section></div>}
 {drawer !== 'none' && <div className="op-drawer-backdrop" onClick={() => setDrawer('none')}><section className="op-drawer" role="dialog" aria-modal="true" aria-label={drawer === 'jobs' ? '연동 상태' : '기록 추가 보완'} onClick={e => e.stopPropagation()}><header><h2>{drawer === 'jobs' ? '연동 상태 · 처리 결과' : drawer === 'advanced' ? '추가 관리 도구' : '정차 분류 · 관측 보완'}</h2><button className="op-icon-button" aria-label="상세 닫기" onClick={() => setDrawer('none')}>×</button></header>{error && <p role="alert" className="op-feedback error">{error}</p>}{drawer === 'advanced' ? <TelemetryTechnicalWorkspace /> : drawer === 'jobs' ? <><p className="op-note">원천 수집·장소 판정·파생 구간 처리는 별도 단계입니다. 실패한 작업만 다시 확인할 수 있습니다.</p>{data?.followups.map(task => <div className="op-job" data-task-id={task.id} key={task.id}><b>{task.kind === 'REBUILD_TELEMETRY' ? '이동 구간 다시 계산' : '장소·경로 변경 영향 확인'}</b><span>{task.status === 'PENDING' ? '처리 대기' : '기록 재확인 필요'}</span><button className="op-button" onClick={() => { setPendingReason('선택 후속 작업 다시 처리'); void commands.plan('GPS_FOLLOWUP', { taskId: task.id, reason: '선택 후속 작업 다시 처리' }); setPreparedStamp(stamp); setPendingTitle('선택 작업 다시 처리'); }}>다시 처리</button></div>)}{!data?.followups.length && <p>대기 중인 작업이 없습니다.</p>}</> : drawer === 'stops' && segment ? <><p className="op-note">구간 경과 {minuteRange(segment.content.elapsed)} · 확인한 정차만 분리합니다.</p><StopCorrection key={segment.id + ':' + segment.latestRevision} segment={segment} plan={plan}/><details><summary>시간·거리 등 개별값 직접 보완</summary><SegmentEditor row={segment} routeRows={routes} plan={(op, payload) => plan(op, payload, '관측값 보완 저장')}/></details></> : null}{drawer !== 'jobs' && drawer !== 'advanced' && <label className="op-drawer-reason">보완 사유<textarea value={reason} onChange={e => setReason(e.target.value)}/></label>}</section></div>}
 </fieldset>;
}
