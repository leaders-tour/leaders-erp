import {EditActionLabel, EditIcon} from '../../components/EditActionLabel';
import { AppSelect } from '../../components/AppSelect';
import { RegionWorkspaceEditor } from './RegionWorkspaceEditor';
import { JourneyDialog } from './JourneyDialog';
import {DatasetSearchSection, DatasetSearchInput, DatasetFilterChoices} from '../../features/dataset/DatasetSearchSection';
import {DatasetListHeading} from '../../features/dataset/DatasetListHeading';
import {DatasetSortHeader} from '../../features/dataset/DatasetSortHeader';
import {JourneyIcon} from './JourneyIcon';
import {BulkLink} from '../../features/dataset/BulkLink';
import {UsageLink} from '../../features/dataset/UsageLink';
import {nextPlaceDraftValues} from '../../features/dataset/place-editor-draft';
import {PlaceWorkspaceEditor} from './PlaceWorkspaceEditor';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../features/auth/context';
import { useCatalogWorkspaceCommands } from '../../features/dataset/catalog-workspace-hooks';
import { usePlaceWorkspace, useAccommodationEvidence, type PlaceWorkspace } from '../../features/dataset/place-workspace-hooks';
import { filterPlaceSources, placeCoordinateState, placeColumns, finishPlaceReturn, type WorkspaceSource } from '../../features/dataset/place-workspace';
import { usePlaceViewState, type PlaceViewState } from '../../features/dataset/place-view-state';
import { allVisibleSelected, toggleVisibleSelection } from '../../features/dataset/selection';
import { DatasetTable, DatasetSelectAll, DatasetTableAction, DatasetReviewTable, DatasetSelectionBar, DatasetPagination, DatasetButton, DatasetCard, DatasetPageHeader, DatasetPageShell, datasetControlClass as control } from '../../features/dataset/ui';
import { CATALOG_PLACE_TYPES, PLACE_TYPE_LABEL } from '../../features/dataset/labels';
import { DatasetRegionWorkspace } from './DatasetRegionWorkspace';
import { DatasetPlaceMap } from './DatasetPlaceMap';
import type { CatalogPlaceRow } from '../../features/dataset/hooks';
const emptyData: PlaceWorkspace = { places: [], regions: [], accommodations: [] };
const pageSize = 20;
const originLabels:Record<string,string>={UNKNOWN:'원천 미확인',MAP:'지도 지정',MANUAL:'직접 입력',PASTE:'붙여넣기',IMPORT:'가져오기',SAMPLE:'표본',VISIT:'방문 기록',CATALOG:'기존 장소'};
const usageLabels:Record<string,string>={READY:'조회 완료',EMPTY:'이용 기록 없음',FILTER_EMPTY:'조건에 맞는 이용 기록 없음',UNINTEGRATED:'미연동'};
const roleLabels:Record<string,string>={REPRESENTATIVE:'대표',ENTRANCE:'출입구',PICKUP:'픽업',MEETING:'미팅',RESTAURANT:'식당',OTHER:'기타'};
const columnLabels: Record<string, string> = { name: '이름', id: 'ID', type: '유형', country: '국가', regions: '분류', coordinates: '좌표', accommodation: '숙소 연결' };
export function DatasetPlaceWorkspacePage() { const { employee } = useAuth(); const [params] = useSearchParams(); const scope = params.get('scope') ?? 'source'; return <PlaceWorkspaceContent key={`${employee?.id}:${scope}`} employeeId={employee?.id ?? 'unknown'} scope={scope}/>; }
function PlaceWorkspaceContent({ employeeId, scope }: {
    employeeId: string;
    scope: string;
}) {
    const query = usePlaceWorkspace(), commands = useCatalogWorkspaceCommands(), navigate = useNavigate(), location = useLocation(), route = useParams();
    const [params] = useSearchParams();
    const [columnsOpen,setColumnsOpen]=useState(false);
    const [advancedOpen, setAdvancedOpen] = useState(false);
    const [rateDialogId, setRateDialogId] = useState<string | null>(null);
    const [wideTable, setWideTable] = useState(false);
    const [selectedRegionId, setSelectedRegionId] = useState('');
    const [regionPlaceId, setRegionPlaceId] = useState<string | null>(null);
    const [state, setState] = usePlaceViewState(employeeId, scope);
    const data = query.data?.catalogPlaceWorkspace ?? emptyData;
    const [reason, setReason] = useState(''), [formNonce, setFormNonce] = useState(0);
    const [regionFilters, setRegionFilters] = useState({ search: '', country: '', parentId: '' });
    const regionKeyword = regionFilters.search.trim().toLocaleLowerCase();
    const matchingRegions = data.regions.filter(row =>
      (!regionFilters.country || row.content.country === regionFilters.country) &&
      (!regionFilters.parentId || row.content.parentRegionId === regionFilters.parentId) &&
      (!regionKeyword || [row.id, row.content.name, ...(row.content.aliases ?? [])].join(' ').toLocaleLowerCase().includes(regionKeyword)));
    const activeRegionId = selectedRegionId
      ? matchingRegions.find(row => row.id === selectedRegionId)?.id ?? ''
      : (matchingRegions.find(row => row.usageStatus === 'ACTIVE') ?? matchingRegions[0])?.id ?? '';
    const continueRegistration = useRef(false);
    const scroll = useRef<HTMLDivElement>(null), restored = useRef(false);
    const editing = location.pathname.endsWith('/new') || location.pathname.endsWith('/edit');
    const token = params.get('returnToken');
    const requestedRegion=params.get('regionId');
    const regionEditor = location.pathname.startsWith('/dataset/places/regions/');
    const regionSource = route.regionId ? data.regions.find(row => row.id === route.regionId) ?? null : null;
    const selectedOnReturn = location.state?.selectedRegionId;
    useEffect(() => { if (selectedOnReturn) setSelectedRegionId(selectedOnReturn); }, [selectedOnReturn]);
    const requestedTab=params.get('tab');useEffect(()=>{setState(old=>({...old,tab:regionEditor || requestedTab==='regions'?'regions':'places'}));},[regionEditor,requestedTab,setState]);
    const source = route.placeId ? data.places.find(row => row.id === route.placeId) ?? null : null;
    const searchResults = useMemo(() => filterPlaceSources(data.places, data.regions, { ...state.filters, selectedOnly: false }, []), [data.places, data.regions, state.filters]);
    const selectedIds = useMemo(() => new Set(state.selected), [state.selected]);
    const filtered = useMemo(() => state.filters.selectedOnly ? searchResults.filter(row => selectedIds.has(row.id)) : searchResults, [state.filters.selectedOnly, searchResults, selectedIds]);
    const page = Math.min(Math.max(1, state.filters.page), Math.max(1, Math.ceil(filtered.length / pageSize))), visible = filtered.slice((page - 1) * pageSize, page * pageSize);
    const pageIds = visible.map(row => row.id);
    const pageSelected = allVisibleSelected(selectedIds, pageIds);
    const canSelectResults = pageSelected && filtered.some(row => !selectedIds.has(row.id));
    useEffect(() => {
        if (!state.selected.length && state.filters.selectedOnly) {
            setState(old => ({ ...old, filters: { ...old.filters, selectedOnly: false, page: 1 } }));
        }
    }, [state.selected.length, state.filters.selectedOnly, setState]);
    const outside = state.selected.filter(id => !filtered.some(row => row.id === id)).length;
    const mapRows = useMemo(() => filtered.filter(row => placeCoordinateState(row.content) === 'PRESENT'), [filtered]);
    const mapPlaces = useMemo(() => mapRows.map(row => ({ ...row.content, id: row.id, code: row.content.code ?? '', status: row.usageStatus, regionIds: [], regions: [], region: null, parentPlace: null, accommodation: null }) as unknown as CatalogPlaceRow), [mapRows]);
    const detail = data.places.find(row => row.id === (state.tab === 'regions' ? regionPlaceId : state.detailId) && (state.tab !== 'regions' || (row.content.placeRegions ?? []).some((r: { regionId: string }) => r.regionId === activeRegionId))) ?? null;
    const patch = (value: Partial<PlaceViewState>) => setState(old => ({ ...old, ...value }));
    const filter = (key: string, value: unknown) => setState(old => ({ ...old, filters: { ...old.filters, [key]: value, page: key === 'page' ? Number(value) : 1 } }));
    useLayoutEffect(() => { if (!editing && !query.loading && scroll.current && !restored.current) {
        scroll.current.scrollTop = state.scroll;
        restored.current = true;
    } if (editing)
        restored.current = false; }, [editing, query.loading, state.scroll]);
    const suffix = () => { const p = new URLSearchParams({ scope }); if (token)
        p.set('returnToken', token); return '?' + p; };
    const goList = () => navigate('/dataset/places' + suffix());
    const draftKey = `catalog.placeDraft.v1:${employeeId}:${scope}:${route.placeId ?? 'new'}:${token ?? 'none'}`;
    async function apply() { if (commands.preview?.operation !== 'PLACE_SAVE') return; const receipt = await commands.apply(); if (!receipt || !['SUCCEEDED', 'UNCHANGED'].includes(receipt.status))
        return; const refreshed = await query.refetch().catch(()=>undefined);
        try {
            sessionStorage.removeItem(draftKey);
        }
        catch { }
        const id = receipt.result.entityId;
        if (continueRegistration.current && !token) {
            const saved = refreshed?.data.catalogPlaceWorkspace.places.find(row => row.id === id);
            if (!saved) { continueRegistration.current = false; patch({detailId:id}); goList(); return; }
            const content = nextPlaceDraftValues(saved);
            const nextKey = `catalog.placeDraft.v1:${employeeId}:${scope}:new:none`;
            try {sessionStorage.setItem(nextKey,JSON.stringify({version:1,baseVersion:null,content}));} catch {continueRegistration.current=false;goList();return;}
            continueRegistration.current=false;setReason('');setFormNonce(n=>n+1);navigate('/dataset/places/new'+suffix());return;
        }
        if (token) {
            try {
                navigate(finishPlaceReturn(token, employeeId, id));
            }
            catch (error) {
                alert((error as Error).message);
                goList();
            }
        }
        else {
            patch({ detailId: id, mapId: id });
            goList();
        }
    }
    function cancel() { if (token) {
        try {
            navigate(finishPlaceReturn(token, employeeId));
            return;
        }
        catch { }
    } goList(); }
    useEffect(() => {
        if (!editing || route.placeId || !token) return;
        const back = (event: Event) => {
            event.preventDefault();
            try { navigate(finishPlaceReturn(token, employeeId)); }
            catch { navigate('/dataset/places'); }
        };
        window.addEventListener('erp:page-back', back);
        return () => window.removeEventListener('erp:page-back', back);
    }, [editing, route.placeId, token, employeeId, navigate]);
    function cell(row: WorkspaceSource, column: string) { const c = row.content; if (column === 'name')
        return c.name; if (column === 'id')
        return row.id; if (column === 'type')
        return c.placeType==='OTHER'?`기타 · ${c.otherTypeLabel??'유형명 미확인'}`:PLACE_TYPE_LABEL[c.placeType as keyof typeof PLACE_TYPE_LABEL]; if (column === 'country')
        return c.country; if (column === 'regions')
        return (c.placeRegions ?? []).map((r: any) => data.regions.find(v => v.id === r.regionId)?.content.name ?? r.regionId).join(', ') || '분류 없음'; if (column === 'coordinates')
        return placeCoordinateState(c)==='MISSING'?'좌표 미등록':placeCoordinateState(c)==='INVALID'?'좌표 검토 필요':`${c.latitude}, ${c.longitude}`; return c.accommodationId ? `${data.accommodations.find(v => v.id === c.accommodationId)?.name ?? c.accommodationId} · ${roleLabels[c.lodgingRole] ?? '용도 미확인'}` : '연결 없음'; }
    const detailTrigger = useRef<HTMLElement | null>(null);
    const detailHeading = useRef<HTMLHeadingElement>(null);
    const selectPlace = (id: string) => {
        detailTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        patch({ mapId: id, detailId: id });
        if (state.tab === 'places' && window.matchMedia('(max-width: 767px)').matches) {
            requestAnimationFrame(() => detailHeading.current?.focus());
        }
    };
    const closeDetail = () => {
        if (state.tab === 'regions') setRegionPlaceId(null);
        else patch({ detailId: null });
        requestAnimationFrame(() => detailTrigger.current?.focus());
    };
    const regionEditorPath = (id: string) => '/dataset/places/regions/' + (id === 'new' ? 'new' : encodeURIComponent(id) + '/edit') + suffix();
    const openRegionEditor = (id: string) => navigate(regionEditorPath(id), { state: { selectedRegionId: activeRegionId } });
    const returnToRegions = (id?: string) => {
        if (id) setSelectedRegionId(id);
        navigate('/dataset/places' + suffix() + '&tab=regions', { replace: true, state: { selectedRegionId: id } });
    };
    const clearFilters = () => setState(old => ({ ...old, filters: { ...old.filters, search: '', country: '', regionId: '', type: '', coordinates: '', accommodation: '', status: '', selectedOnly: false, page: 1 } }));
    const fields = 'grid min-w-0 gap-2 text-sm font-medium text-slate-600';
    const searchSelectClass = control + ' !h-11 !w-full !min-w-0 !rounded-lg !text-sm';
    const selectClass = searchSelectClass + ' !block';
    const { coordinates, accommodation, status, selectedOnly } = state.filters;
    const advancedCount = [coordinates, accommodation].filter(Boolean).length;
    const columnSettings = <fieldset className="mt-4 border-t border-slate-100 pt-4"><legend className="text-sm font-medium text-slate-600">넓은 표의 표시 열 · 순서</legend><div className="flex flex-wrap gap-3">{placeColumns.map(column => <label className="flex min-h-11 items-center gap-2 text-sm" key={column}><input type="checkbox" checked={state.columns.includes(column)} onChange={e => patch({ columns: e.target.checked ? [...state.columns, column] : state.columns.filter(c => c !== column) })}/>{columnLabels[column]}</label>)}</div><div className="flex flex-wrap gap-2">{state.columns.map((column, i) => <DatasetButton key={column} aria-label={`${column} 열 앞으로`} disabled={!i} onClick={() => { const next = [...state.columns]; [next[i - 1], next[i]] = [next[i]!, next[i - 1]!]; patch({ columns: next }); }}>{columnLabels[column]} ←</DatasetButton>)}</div></fieldset>;
    const placeDetails = detail && <PlaceDetail key={detail.id} source={detail} filters={state.rateFilters} setFilters={rateFilters => patch({ rateFilters })} onEdit={() => navigate(`/dataset/places/${detail.id}/edit` + suffix())} returnTo={location.pathname + location.search}/>;
    const detailPanel = detail ? <section aria-label="선택 장소 상세" className="place-selected-detail min-w-0 break-words rounded-xl border border-slate-200 bg-white p-5">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-b border-slate-200 pb-4">
        <h2 ref={detailHeading} tabIndex={-1} className="min-w-0 text-xl font-semibold text-slate-900">{detail.content.name}</h2>
        <div className="flex items-center gap-1.5">
          <DatasetButton className="place-detail-edit" variant="primary" aria-label="장소 편집" title="장소 편집"
            onClick={() => navigate(`/dataset/places/${detail.id}/edit` + suffix())}>
            <EditIcon/><span>장소 편집</span>
          </DatasetButton>
          <button type="button" className="journey-icon-button" aria-label="상세 닫기" title="상세 닫기" onClick={closeDetail}>
            <JourneyIcon name="close"/>
          </button>
        </div>
        <p className="col-span-2 text-sm text-slate-500">{cell(detail,'country')} / {cell(detail,'regions')} · {cell(detail,'type')}</p>
      </header><div className={state.tab === "places" && !wideTable ? "mt-4 grid gap-3" : "mt-5 grid gap-3 md:grid-cols-2"}><div className="rounded-lg bg-emerald-50 p-4"><h3 className="text-sm font-semibold text-emerald-900">방문 판정 범위</h3><p className="mt-2 text-sm text-emerald-900">반경 {detail.content.visitRadiusM == null ? '개별 설정 없음' : `${detail.content.visitRadiusM}m`} · {detail.content.visitJudgmentType === 'PASS' ? '통과형 · 최소 체류시간 없음' : `최소 체류 ${detail.content.visitMinStayMinutes == null ? '개별 설정 없음' : `${detail.content.visitMinStayMinutes}분`}`}</p><p className="mt-2 text-xs leading-5 text-emerald-800">개별 설정이 없는 항목은 판정 기준 화면에서 공통 기준을 확인하세요.</p></div><div className="rounded-lg bg-slate-50 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold text-slate-900">연결 정보</h3><Link className="text-sm font-medium text-violet-700" to={`/dataset/telemetry?screen=visits&relatedPlaceId=${encodeURIComponent(detail.id)}`}>방문 기록 보기</Link></div><p className="mt-2 text-sm text-slate-600">{detail.content.parentPlaceId ? `상위 장소 · ${data.places.find(row => row.id === detail.content.parentPlaceId)?.content.name ?? '이름 확인 필요'}` : '독립 장소'}</p><p className="mt-2 text-sm text-slate-600">{cell(detail,'accommodation')}</p></div></div><div className="mt-4 border-t border-slate-100 pt-4">{detail.content.accommodationId ? <>
      <DatasetButton onClick={() => setRateDialogId(detail.id)}>객실별 요금 · 숙소 상세</DatasetButton>
      {rateDialogId === detail.id && <JourneyDialog wide title={detail.content.name + ' · 숙소 상세'} onClose={() => setRateDialogId(null)}>{placeDetails}</JourneyDialog>}
    </> : <details><summary className="cursor-pointer py-2 text-sm font-medium text-slate-600">위치 · 저장 정보</summary>{placeDetails}</details>}</div></section> : null;
    if (!editing && requestedRegion && requestedTab === 'regions') return <Navigate replace to={regionEditorPath(requestedRegion)} />;
    if (regionEditor) {
        const key = `catalog.regionDraft:${employeeId}:${scope}:${route.regionId ?? 'new'}`;
        return <DatasetPageShell showLegacyNotice={false}><div className="place-workspace mx-auto grid max-w-[1600px] gap-5">
          <DatasetPageHeader breadcrumb="일정 데이터 관리 / 지역 · 권역" title={route.regionId ? '지역 정보 편집' : '지역 등록'} description={regionSource?.content.name ?? ''}/>
          {query.error ? <p role="alert">지역 정보를 불러오지 못했습니다. <DatasetButton onClick={() => void query.refetch()}>다시 조회</DatasetButton></p>
            : query.loading ? <p role="status">지역을 불러오는 중입니다…</p>
            : route.regionId && !regionSource ? <p role="alert">지역을 찾을 수 없습니다. <DatasetButton onClick={() => returnToRegions()}>목록으로</DatasetButton></p>
            : <RegionWorkspaceEditor key={key} draftKey={key} source={regionSource} regions={data.regions}
                onSaved={id => {
                    setRegionFilters({ search: '', country: '', parentId: '' });
                    setRegionPlaceId(null);
                    returnToRegions(id);
                    void query.refetch().catch(() => undefined);
                }}/>}
        </div></DatasetPageShell>;
    }
    return <DatasetPageShell><div className="place-workspace mx-auto grid max-w-[1600px] gap-5">
  <DatasetPageHeader breadcrumb="일정 데이터 관리 / 장소 · 지역 · 경로" title={editing ? (source ? '장소 편집' : '장소 등록') : state.tab === 'regions' ? '지역 · 권역 관리' : '장소 관리 · 지도'} description={editing ? (source?.content.name ?? '') : ''} actions={!editing ? <><BulkLink kind={state.tab === 'regions' ? 'REGION' : 'PLACE'}/><DatasetButton variant="primary" onClick={() => state.tab === 'regions' ? openRegionEditor('new') : navigate('/dataset/places/new' + suffix())}>{state.tab === 'regions' ? '+ 지역 등록' : '+ 장소 등록'}</DatasetButton></> : undefined}/>
  {query.error ? <p role="alert">자료 조회 오류: {query.error.message}<DatasetButton onClick={() => void query.refetch()}>다시 조회</DatasetButton></p> : query.loading ? <p role="status">장소를 불러오는 중입니다…</p> : editing ? (route.placeId && !source ? <p role="alert">장소를 찾을 수 없습니다. 목록을 새로 불러와주세요.<DatasetButton data-page-back onClick={goList}>목록으로</DatasetButton></p> : <PlaceWorkspaceEditor key={`${draftKey}:${formNonce}`} source={source} data={data} draftKey={draftKey} onStatusChanged={()=>query.refetch()} reason={reason} onReason={setReason} loading={commands.loading} allowContinue={!token} preview={commands.preview?.operation==='PLACE_SAVE'} onConfirm={() => void apply()} onDiscard={commands.discardPreview} onPlan={(values, parentChoice, next) => {continueRegistration.current=next;commands.discardPreview();void commands.plan('PLACE_SAVE', { kind: 'PLACE', entityId: source?.id ?? null, expectedVersionNumber: values.baseVersion, values: values.content, reason: source ? reason : '장소 등록', ...(parentChoice ? { parentChoice } : {}) });}} onCancel={() => {commands.discardPreview();cancel();}} onReload={() => { commands.discardPreview();try { sessionStorage.removeItem(draftKey); } catch { } void query.refetch().then(() => setFormNonce(n => n + 1)).catch(()=>undefined); }}/>) : <>
  <div className="flex flex-wrap items-center justify-between gap-3"><nav aria-label="장소 관리 화면" className="dataset-tabs flex-1"><DatasetButton aria-pressed={state.tab === 'places'} variant={state.tab === 'places' ? 'primary' : 'ghost'} onClick={() => { navigate('/dataset/places' + suffix() + '&tab=places'); }}>장소</DatasetButton><DatasetButton aria-pressed={state.tab === 'regions'} variant={state.tab === 'regions' ? 'primary' : 'ghost'} onClick={() => { navigate('/dataset/places' + suffix() + '&tab=regions'); }}>지역 · 권역</DatasetButton></nav><div className="flex gap-2"><DatasetButton aria-pressed={!wideTable} variant={!wideTable ? 'soft' : 'ghost'} aria-label="지도 + 목록" title="지도 + 목록" className="!h-10 !w-10 !p-0" onClick={() => setWideTable(false)}><svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="m2 5 6-2 8 3 6-2v15l-6 2-8-3-6 2zM8 3v15m8-12v15"/></svg></DatasetButton><DatasetButton aria-pressed={wideTable} variant={wideTable ? 'soft' : 'ghost'} aria-label="표 넓게 보기" title="표 넓게 보기" className="!h-10 !w-10 !p-0" onClick={() => setWideTable(true)}><svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14h18M9 9v11"/></svg></DatasetButton></div></div>
  {state.tab === 'regions' ? <DatasetRegionWorkspace
    data={data}
    regionId={activeRegionId}
    filters={regionFilters}
    onFilters={filters => { setRegionFilters(filters); setRegionPlaceId(null); }}
    placeId={regionPlaceId}
    wideTable={wideTable}
    onSelectRegion={id => { setSelectedRegionId(id); setRegionPlaceId(null); }}
    onSelectPlace={id => { setRegionPlaceId(id); selectPlace(id); }}
    onEditRegion={openRegionEditor}
    placeEditorUrl={id => `/dataset/places/${id}/edit` + suffix()}
  /> : <div className="grid min-w-0 gap-3">
  <DatasetSearchSection title="장소 검색" className={detail ? 'hidden md:block' : ''} onReset={clearFilters} resetDisabled={!(state.filters.search||state.filters.country||state.filters.regionId||state.filters.type||coordinates||accommodation||status||selectedOnly)}>
  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
   <label className={fields + ' xl:col-span-2'}>장소 이름·별칭·ID<DatasetSearchInput aria-label="장소 검색" placeholder="장소 이름 · 지역 별칭 · ID로 검색" className={selectClass} value={state.filters.search} onChange={e => filter('search', e.target.value)}/></label>
   <label className={fields}>국가<AppSelect aria-label="국가 필터" className={searchSelectClass} value={state.filters.country} onChange={e => filter('country', e.target.value)}><option value="">전체 국가</option>{[...new Set(data.places.map(row => row.content.country))].sort().map(country => <option key={country}>{country}</option>)}</AppSelect></label>
   <label className={fields}>지역 · 권역<AppSelect aria-label="분류 필터" className={searchSelectClass} value={state.filters.regionId} onChange={e => filter('regionId', e.target.value)}><option value="">전체 지역</option>{data.regions.map(r => <option key={r.id} value={r.id}>{r.content.name}</option>)}</AppSelect></label>
   <label className={fields}>장소 유형<AppSelect aria-label="유형 필터" className={searchSelectClass} value={state.filters.type} onChange={e => filter('type', e.target.value)}><option value="">전체 유형</option>{CATALOG_PLACE_TYPES.map(v => <option key={v} value={v}>{PLACE_TYPE_LABEL[v]}</option>)}</AppSelect></label>
  </div>
  <div className="dataset-search-footer">
    <DatasetFilterChoices label="사용 상태" value={status} options={[['', '전체'], ['ACTIVE', '사용 중'], ['INACTIVE', '사용 중지']]} onChange={value => filter('status', value)}/>
    <button type="button" className="journey-advanced-button" aria-controls="place-advanced-filters" aria-expanded={advancedOpen} onClick={() => setAdvancedOpen(open => !open)}>
      {wideTable ? '상세 조건' : '상세 조건 · 정렬 · 표시 열'}{advancedCount > 0 && <b>{advancedCount}</b>}<JourneyIcon name="down"/>
    </button>
  </div>
  <div id="place-advanced-filters" hidden={!advancedOpen}><div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
   <label className={fields}>위치 등록<AppSelect aria-label="좌표 필터" className={selectClass} value={state.filters.coordinates} onChange={e => filter('coordinates', e.target.value)}><option value="">전체</option><option value="MISSING">미등록</option><option value="PRESENT">등록</option><option value="INVALID">좌표 검토 필요</option></AppSelect></label>
   <label className={fields}>숙소 연결<AppSelect aria-label="숙소 필터" className={selectClass} value={state.filters.accommodation} onChange={e => filter('accommodation', e.target.value)}><option value="">전체</option><option value="LINKED">연결 있음</option><option value="UNLINKED">연결 없음</option>{data.accommodations.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</AppSelect></label>
   {!wideTable && <><label className={fields}>정렬<AppSelect aria-label="정렬" className={selectClass} value={state.filters.sort} onChange={e => filter('sort', e.target.value)}>{[['name','장소 이름'],['id','장소 ID'],['country','국가'],['placeType','장소 유형']].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</AppSelect></label><label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={state.filters.descending} onChange={e => filter('descending', e.target.checked)}/>내림차순</label></>}
  </div>{!wideTable && columnSettings}</div></DatasetSearchSection>

  <div className={wideTable ? 'grid min-w-0 gap-5' : 'grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(240px,0.95fr)_minmax(0,1.65fr)_minmax(290px,1.1fr)]'}>

  <DatasetCard className={'min-w-0 !overflow-visible !rounded-xl ' + (detail ? 'hidden md:block' : '')}>
  {wideTable ? <>
    <DatasetListHeading title="장소 목록" count={filtered.length+'건'} mode="filter" groupLabel="장소 목록 보기"
      choices={[{value:'all',label:'검색 결과 '+searchResults.length},{value:'selected',label:'선택한 장소 '+(state.selected.length-outside),disabled:!state.selected.length}]}
      value={selectedOnly?'selected':'all'} onChange={v=>filter('selectedOnly',v==='selected')}>
      <button type="button" aria-label="열 설정" title="열 설정" aria-expanded={columnsOpen} onClick={()=>setColumnsOpen(v=>!v)}><JourneyIcon name="columns"/></button>
    </DatasetListHeading>
    {columnsOpen && columnSettings}
  </> : <>  <header className="place-results-heading">
    <div>
      <h2>장소 목록</h2>
    </div>
    {state.selected.length > 0 && <BulkLink kind="PLACE" ids={state.selected} label={`${state.selected.length}건 대량 관리`}/>}
  </header>
  <div className="place-results-views dataset-tabs" role="group" aria-label="장소 목록 보기">
    <button type="button" aria-pressed={!selectedOnly} onClick={() => filter('selectedOnly', false)}>검색 결과 <b>{searchResults.length}</b></button>
    <button type="button" aria-pressed={selectedOnly} disabled={!state.selected.length} onClick={() => filter('selectedOnly', true)}>선택한 장소 <b>{state.selected.length - outside}</b></button>
  </div>
</>}
  {wideTable && state.selected.length ? <DatasetSelectionBar count={state.selected.length} label="장소 선택 범위" onClear={()=>patch({selected:[]})}
    note={outside>0&&<span>필터 밖 선택 {outside}건 포함</span>}
    actions={<>
      {canSelectResults&&<DatasetButton onClick={()=>patch({selected:[...new Set([...state.selected,...filtered.map(row=>row.id)])]})}>검색 결과 {filtered.length}건 모두 선택</DatasetButton>}
      <BulkLink kind="PLACE" ids={state.selected} label="장소 대량 관리"/></>}/> : !wideTable && <div className="place-results-tools" role="group" aria-label="장소 선택 범위">
    <button type="button" disabled={!pageIds.length} onClick={() => patch({ selected: [...toggleVisibleSelection(selectedIds, pageIds)] })}>
      {pageSelected ? '이 페이지 해제' : '이 페이지 선택'}
    </button>
    {state.selected.length > 0 && <button type="button" onClick={() => patch({ selected: [] })}>전체 선택 해제</button>}
    {canSelectResults && <button className="place-results-all" type="button" onClick={() => patch({ selected: [...new Set([...state.selected, ...filtered.map(row => row.id)])] })}>검색 결과 {filtered.length}건 모두 선택</button>}
    {outside > 0 && <p role="status">필터 밖 선택 {outside}건 포함</p>}
  </div>}
  <div ref={scroll} aria-label="장소 목록 스크롤" className={wideTable ? 'dataset-list-scroll' : 'max-h-[600px] overflow-y-auto'} onScroll={e => {if(restored.current)patch({ scroll: e.currentTarget.scrollTop });}}>
  {wideTable ? <DatasetTable scroll="parent"><thead className="bg-slate-50 text-xs text-slate-500"><tr><th scope="col"><DatasetSelectAll label="현재 페이지 전체 선택" total={pageIds.length} selected={pageIds.filter(id=>selectedIds.has(id)).length} onChange={() => patch({ selected: [...toggleVisibleSelection(selectedIds, pageIds)] })}/></th>{state.columns.map(c => ['name','id','type','country'].includes(c)
    ? <DatasetSortHeader key={c} field={c==='type'?'placeType':c} sort={state.filters.sort} descending={state.filters.descending} label={columnLabels[c] ?? c}
        onChange={order=>setState(old=>({...old,filters:{...old.filters,...order,page:1}}))}/>
    : <th scope="col" key={c}>{columnLabels[c]}</th>)}<th className="p-4">관리</th></tr></thead><tbody>{visible.map(row => <tr key={row.id} data-place-id={row.id} data-active={state.mapId===row.id} data-selected={state.selected.includes(row.id)}><td className="p-4"><input aria-label={`${row.content.name} 작업 선택`} type="checkbox" checked={state.selected.includes(row.id)} onChange={() => patch({ selected: [...toggleVisibleSelection(new Set(state.selected), [row.id])] })}/></td>{state.columns.map(c => <td key={c} className={c === 'type' ? 'dataset-table-label p-4' : 'max-w-64 break-words p-4'}>{c === 'name' ? <button className="dataset-row-title" onClick={() => selectPlace(row.id)}>{cell(row,c)}</button> : cell(row,c)}</td>)}<td className="p-4"><div className="flex flex-wrap gap-2"><DatasetTableAction onClick={() => navigate(`/dataset/places/${row.id}/edit` + suffix())}><EditActionLabel>편집</EditActionLabel></DatasetTableAction>{token && <DatasetTableAction onClick={() => navigate(finishPlaceReturn(token, employeeId, row.id))}>초안에 선택</DatasetTableAction>}</div></td></tr>)}</tbody></DatasetTable> : <ul className="divide-y divide-slate-100 p-2">{visible.map(row => <li key={row.id} data-place-id={row.id} className={'flex items-start gap-3 rounded-lg px-3 py-2 ' + (state.mapId === row.id ? 'bg-violet-50 ring-1 ring-inset ring-violet-200' : 'hover:bg-slate-50')}><label className="flex min-h-11 w-6 shrink-0 items-center justify-center"><input aria-label={`${row.content.name} 작업 선택`} type="checkbox" checked={state.selected.includes(row.id)} onChange={() => patch({ selected: [...toggleVisibleSelection(new Set(state.selected), [row.id])] })}/></label><div className="min-w-0 flex-1"><button className="min-h-11 w-full break-words text-left text-sm font-semibold leading-6 text-violet-700 underline-offset-4 hover:underline" onClick={() => selectPlace(row.id)}>{row.content.name}</button><p className="text-xs leading-5 text-slate-500">{cell(row,'type')} · {cell(row,'regions')}</p><div className="mt-1 flex flex-wrap gap-2 text-xs"><span className={'rounded-md px-2 py-1 ' + (row.usageStatus === 'ACTIVE' ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600')}>{row.usageStatus === 'ACTIVE' ? '사용 중' : '사용 중지'}</span>{placeCoordinateState(row.content) !== 'PRESENT' && <span className="rounded-md bg-amber-50 px-2 py-1 text-amber-800">{placeCoordinateState(row.content) === 'INVALID' ? '좌표 검토 필요' : '좌표 미등록'}</span>}{row.content.accommodationId && <span className="rounded-md bg-blue-50 px-2 py-1 text-blue-800">숙소 연결</span>}</div></div>{token && <DatasetButton onClick={() => navigate(finishPlaceReturn(token, employeeId, row.id))}>초안에 선택</DatasetButton>}</li>)}</ul>}
  {!visible.length && <div className="grid justify-items-center gap-3 px-5 py-16 text-center"><h3 className="font-semibold text-slate-900">조건에 맞는 장소가 없습니다</h3><p className="text-sm text-slate-500">검색어나 필터를 바꿔 다시 찾아보세요.</p><DatasetButton onClick={clearFilters}>필터 초기화</DatasetButton></div>}</div>
  <DatasetPagination label="장소 목록" page={page} total={filtered.length} pageSize={pageSize} unit="건" onPageChange={page => filter('page', page)}/></DatasetCard>
  <DatasetCard className={(wideTable ? 'hidden' : detail ? 'hidden md:block' : '') + ' min-w-0 !rounded-xl'}>

  {mapRows.length > 0 ? <div className="h-[360px] xl:h-[560px]"><DatasetPlaceMap places={mapPlaces} selectedId={state.mapId} onSelect={selectPlace}/></div> : <p className="flex h-80 items-center justify-center text-sm text-slate-500">현재 조건에 지도에 표시할 좌표가 없습니다.</p>}
  </DatasetCard>
  {detailPanel ?? (!wideTable && <p className="hidden rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500 xl:block">장소를 선택하면 상세 정보가 표시됩니다.</p>)}</div>
  </div>}
  {state.tab === "regions" && detailPanel}
  </>}
  {commands.message ? <p role="status">{commands.message}</p> : null}
 </div></DatasetPageShell>;
}
function PlaceDetail({ source, filters, setFilters, onEdit, returnTo }: {
    source: WorkspaceSource;
    filters: Record<string, string>;
    setFilters: (filters: Record<string, string>) => void;
    onEdit: () => void;
    returnTo: string;
}) {
    const [read, state] = useAccommodationEvidence();
    const c = source.content;
    const evidence = state.data?.catalogAccommodationEvidence;
    useEffect(() => { if (c.accommodationId)
        void read({ variables: { id: c.accommodationId, filters } }).catch(()=>undefined); }, [c.accommodationId, filters, read]);
    const optionNames: Record<string, string> = { OFF: '비수기', PEAK: '성수기', PURCHASE: '매입 · 구분 확인 필요', SALE: '판매 · 구분 확인 필요' };
    const current = evidence?.source.id === c.accommodationId ? evidence : null;
    return <div className="place-evidence grid gap-4">
      {c.accommodationId ? <>
        <section className="place-evidence-block">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-semibold">연결 숙소 · {current?.source.name ?? '숙소 정보 조회'}</h3>
            <Link className="underline" to={`/accommodations/${c.accommodationId}?${new URLSearchParams({ ...filters, returnTo })}`}>숙소 상세 보기 →</Link>
          </div>
          <h3>객실 · 요금</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label>조회 날짜<input aria-label="요금 날짜" type="date" className={control} value={filters.date} onChange={e => setFilters({ ...filters, date: e.target.value })}/></label>
            {([['season', '시즌', ['', 'OFF', 'PEAK']], ['currency', '통화', ['', 'MNT', 'USD']], ['level', '등급', ['', 'LV2', 'LV3', 'LV4', 'LV5']], ['rateKind', '요금 종류', ['', 'PURCHASE', 'SALE']]] as [string,string,string[]][]).map(([key,label,options]) => <label key={key}>{label}<AppSelect aria-label={label} className={control} value={filters[key]} onChange={e => setFilters({ ...filters, [key]: e.target.value })}>{options.map(value => <option key={value} value={value}>{optionNames[value] ?? (value || '선택 안 함')}</option>)}</AppSelect></label>)}
            <label>객실<AppSelect aria-label="객실" className={control} value={filters.roomId} onChange={e => setFilters({ ...filters, roomId: e.target.value })}><option value="">전체 객실</option>{current?.source.options.map((row:any) => <option key={row.id} value={row.id}>{row.roomType} · {row.level}</option>)}</AppSelect></label>
          </div>
          <p className="place-evidence-note my-4">등록된 성수기·비수기 요금입니다. 날짜별 적용기간과 매입·판매 구분은 확인이 필요합니다.</p>
          {state.loading ? <p role="status">숙소 정보를 불러오는 중입니다…</p> : state.error ? <p role="alert">숙소 정보를 불러오지 못했습니다.<DatasetButton onClick={() => void read({ variables: { id:c.accommodationId, filters } }).catch(()=>undefined)}>숙소 다시 조회</DatasetButton></p> : current ? <>
            {current.unsupported.map((message:string) => <p className="mb-2 text-sm text-amber-800" key={message}>확인 필요 · {message}</p>)}
            {current.rows.length ? <div className="min-w-0 overflow-x-auto"><DatasetReviewTable className="room-rate-table" aria-label="객실별 요금"><thead><tr>{['객실 / 등급','선택 요금','통화 / 단위','비수기 / 성수기','요금 수정 시각 (UTC)'].map(t=><th key={t}>{t}</th>)}</tr></thead><tbody>{current.rows.map((row:any) => <tr key={row.id}><th scope="row" className="text-left">{row.roomType} · {row.level}</th><td>{row.priceState==='UNSUPPORTED_FILTER'?'조건 확인 필요':row.priceState==='SEASON_NOT_SELECTED'?'시즌을 선택하세요':row.price==null?'미등록':row.price.toLocaleString('ko-KR')}</td><td>{row.currency} · {row.unit ?? '단위 미등록'}</td><td>{row.offSeason?.toLocaleString('ko-KR') ?? '미등록'} / {row.peakSeason?.toLocaleString('ko-KR') ?? '미등록'}</td><td><time dateTime={row.sourceVersion} title={row.sourceVersion}>{row.sourceVersion.slice(0,19).replace('T',' ')}</time></td></tr>)}</tbody></DatasetReviewTable></div> : <p>조건에 맞는 객실·요금 자료가 없습니다.</p>}
          </> : null}
        </section>
        {!state.loading && !state.error && current && <div className="grid gap-2">
          <section className="place-evidence-block"><h3>과거 이용기록 · {usageLabels[current.usage.state] ?? '확인 필요'}</h3>
            <p className="place-evidence-note">{current.usage.message}</p>
            {current.usage.total != null && <p className="my-3 text-sm">이용 기록 {current.usage.total}건{current.usage.hasMore ? ' · 최근 100건 표시' : ''}</p>}
            {current.usage.rows?.map((row:any) => <article className="border-t border-slate-100 py-3 text-sm" key={row.id}><b>{row.lodgingNameSnapshot}</b><p>{row.checkInDate} ~ {row.checkOutDate} · {row.nights}박 · {row.roomCount}객실</p><p className="mt-1 text-slate-500">당시 1박 {row.pricePerNightKrw ?? '미등록'} KRW · 합계 {row.totalPriceKrw ?? '미등록'} KRW</p></article>)}
          </section>
          <section className="flex flex-wrap items-baseline gap-2 px-1 text-xs text-slate-500"><strong>리뷰 · {current.reviews.state === 'UNINTEGRATED' ? '미연동' : current.reviews.state}</strong><p>{current.reviews.message}</p></section>
        </div>}
      </> : <section className="place-evidence-block"><h3>연결 숙소 없음</h3><p>숙소와 연결하면 객실과 요금을 함께 확인할 수 있습니다.</p></section>}
      <section className="place-evidence-block">
        <h3>위치와 저장 정보</h3>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-slate-500">좌표</dt><dd>{placeCoordinateState(c) === 'PRESENT' ? `${c.latitude}, ${c.longitude}` : '좌표 미등록 또는 확인 필요'}</dd></div>
          <div><dt className="text-slate-500">입력 출처</dt><dd>{originLabels[c.coordinateProvenance?.origin ?? 'UNKNOWN'] ?? '확인 필요'}</dd></div>
          <div><dt className="text-slate-500">장소 ID</dt><dd className="break-all">{source.id}</dd></div>
          <div><dt className="text-slate-500">저장 버전</dt><dd>{source.version}</dd></div>
        </dl>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <DatasetButton onClick={onEdit}><EditActionLabel>장소 편집</EditActionLabel></DatasetButton>
          <UsageLink kind="PLACE" id={source.id}/>
          <Link className="underline" to={`/dataset/versions?kind=PLACE&id=${source.id}&version=${source.version}`}>저장 당시 정보 보기</Link>
        </div>
      </section>
    </div>;
}
