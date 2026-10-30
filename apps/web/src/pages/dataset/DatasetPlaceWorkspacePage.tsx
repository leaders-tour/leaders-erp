import { TelemetryPlaceLayers } from './TelemetryPlaceLayers';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../features/auth/context';
import { useCatalogWorkspaceCommands } from '../../features/dataset/catalog-workspace-hooks';
import { usePlaceWorkspace, useParentPlacePreview, useAccommodationEvidence, type PlaceWorkspace } from '../../features/dataset/place-workspace-hooks';
import { filterPlaceSources, placeCoordinateState, parsePlaceCoordinatePair, placeColumns, placeValues, regionValues, finishPlaceReturn, type WorkspaceSource } from '../../features/dataset/place-workspace';
import { usePlaceViewState, type PlaceViewState } from '../../features/dataset/place-view-state';
import { toggleVisibleSelection, allVisibleSelected } from '../../features/dataset/selection';
import { DatasetButton, DatasetCard, DatasetPageHeader, DatasetPageShell, datasetControlClass as control } from '../../features/dataset/ui';
import { CATALOG_PLACE_TYPES, PLACE_TYPE_LABEL } from '../../features/dataset/labels';
import { DatasetPlaceMap } from './DatasetPlaceMap';
import { DatasetPlaceFormMap } from './DatasetPlaceFormMap';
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
    const [wideTable, setWideTable] = useState(false);
    const [fitNonce, setFitNonce] = useState(0);
    const [state, setState] = usePlaceViewState(employeeId, scope);
    const data = query.data?.catalogPlaceWorkspace ?? emptyData;
    const [reason, setReason] = useState(''), [regionEdit, setRegionEdit] = useState<string | null>(null), [formNonce, setFormNonce] = useState(0);
    const scroll = useRef<HTMLDivElement>(null), restored = useRef(false);
    const editing = location.pathname.endsWith('/new') || location.pathname.endsWith('/edit');
    const token = params.get('returnToken');
    const requestedTab=params.get('tab');useEffect(()=>{if(requestedTab==='regions'||requestedTab==='places')setState(old=>({...old,tab:requestedTab}));},[requestedTab,setState]);
    const source = route.placeId ? data.places.find(row => row.id === route.placeId) ?? null : null;
    const filtered = useMemo(() => filterPlaceSources(data.places, data.regions, state.filters, state.selected), [data.places, data.regions, state.filters, state.selected]);
    const page = Math.min(Math.max(1, state.filters.page), Math.max(1, Math.ceil(filtered.length / pageSize))), visible = filtered.slice((page - 1) * pageSize, page * pageSize);
    const outside = state.selected.filter(id => !filtered.some(row => row.id === id)).length;
    const mapRows = useMemo(() => filtered.filter(row=>placeCoordinateState(row.content)==='PRESENT').filter(row => !state.regionLayerId || (row.content.placeRegions ?? []).some((r: {regionId: string}) => r.regionId === state.regionLayerId)), [filtered, state.regionLayerId]);
    const mapPlaces = useMemo(() => mapRows.map(row => ({ ...row.content, id: row.id, code: row.content.code ?? '', status: row.usageStatus, regionIds: [], regions: [], region: null, parentPlace: null, accommodation: null }) as unknown as CatalogPlaceRow), [mapRows]);
    const detail = data.places.find(row => row.id === state.detailId) ?? null;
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
    async function apply() { const receipt = await commands.apply(); if (!receipt || !['SUCCEEDED', 'UNCHANGED'].includes(receipt.status))
        return; await query.refetch().catch(()=>undefined); if (receipt.operation === 'PLACE_SAVE') {
        try {
            sessionStorage.removeItem(draftKey);
        }
        catch { }
        const id = receipt.result.entityId;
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
            patch({ detailId: id });
            goList();
        }
    }
    else {
        try {
            sessionStorage.removeItem(`catalog.regionDraft:${employeeId}:${scope}:${regionEdit ?? 'new'}`);
        }
        catch { }
        setRegionEdit(null);
    } }
    function cancel() { if (token) {
        try {
            navigate(finishPlaceReturn(token, employeeId));
            return;
        }
        catch { }
    } goList(); }
    function cell(row: WorkspaceSource, column: string) { const c = row.content; if (column === 'name')
        return c.name; if (column === 'id')
        return row.id; if (column === 'type')
        return c.placeType==='OTHER'?`기타 · ${c.otherTypeLabel??'유형명 미확인'}`:PLACE_TYPE_LABEL[c.placeType as keyof typeof PLACE_TYPE_LABEL]; if (column === 'country')
        return c.country; if (column === 'regions')
        return (c.placeRegions ?? []).map((r: any) => data.regions.find(v => v.id === r.regionId)?.content.name ?? r.regionId).join(', ') || '분류 없음'; if (column === 'coordinates')
        return placeCoordinateState(c)==='MISSING'?'좌표 미등록':placeCoordinateState(c)==='INVALID'?'좌표 검토 필요':`${c.latitude}, ${c.longitude}`; return c.accommodationId ? `${data.accommodations.find(v => v.id === c.accommodationId)?.name ?? c.accommodationId} · ${c.lodgingRole ?? '용도 미검토'}` : '연결 없음'; }
    const selectPlace = (id: string) => patch({ mapId: id, detailId: id });
    const clearFilters = () => setState(old => ({ ...old, filters: { ...old.filters, search: '', country: '', regionId: '', type: '', coordinates: '', accommodation: '', status: '', selectedOnly: false, page: 1 } }));
    const registered = filtered.filter(row => placeCoordinateState(row.content) === 'PRESENT').length;
    const missing = filtered.filter(row => placeCoordinateState(row.content) !== 'PRESENT').length;
    const fields = 'grid min-w-0 gap-2 text-sm font-medium text-slate-600';
    const selectClass = control + ' !block !h-11 !w-full !min-w-0 !rounded-lg !text-sm';
    const selectedPlace = data.places.find(row => row.id === state.mapId);
    return <DatasetPageShell><div className="mx-auto grid max-w-[1600px] gap-5">
  <DatasetPageHeader breadcrumb="일정 데이터 관리 / 장소 · 지역 · 경로" title={editing ? '장소 등록 · 편집' : '장소 관리 · 지도'} description={editing ? '장소의 위치와 연결 정보를 확인하고 변경 내용을 저장합니다.' : '지도에서 장소를 찾고, 지역과 연결 정보를 함께 확인하세요.'} actions={!editing ? <><DatasetButton onClick={() => navigate('/dataset/telemetry')}>방문 · 이동 확인</DatasetButton><DatasetButton variant="primary" className="!bg-slate-900 !text-white" onClick={() => navigate('/dataset/places/new' + suffix())}>+ 장소 등록</DatasetButton></> : undefined}/>
  {(editing || regionEdit) && <label className={fields}>변경 사유<input aria-label="변경 사유" className={selectClass} value={reason} onChange={e => setReason(e.target.value)} placeholder="어떤 내용을 왜 변경하는지 입력해주세요"/></label>}
  {query.error ? <p role="alert">자료 조회 오류: {query.error.message}<DatasetButton onClick={() => void query.refetch()}>다시 조회</DatasetButton></p> : query.loading ? <p role="status">장소를 불러오는 중입니다…</p> : editing ? (route.placeId && !source ? <p role="alert">장소가 없거나 기준 이관이 필요합니다.<DatasetButton onClick={goList}>목록 복귀</DatasetButton></p> : <PlaceEditor key={`${draftKey}:${formNonce}`} source={source} data={data} draftKey={draftKey} disabled={commands.loading || !reason.trim()} onPlan={(values, parentChoice) => void commands.plan('PLACE_SAVE', { kind: 'PLACE', entityId: source?.id ?? null, expectedVersionNumber: values.baseVersion, values: values.content, reason, ...(parentChoice ? { parentChoice } : {}) })} onCancel={cancel} onReload={() => { try { sessionStorage.removeItem(draftKey); } catch { } void query.refetch().then(() => setFormNonce(n => n + 1)).catch(()=>undefined); }}/>) : <>
  <div className="flex flex-wrap items-center justify-between gap-3"><nav aria-label="장소 관리 화면" className="flex gap-2"><DatasetButton aria-pressed={state.tab === 'places'} variant={state.tab === 'places' ? 'primary' : 'ghost'} onClick={() => patch({ tab: 'places' })}>장소</DatasetButton><DatasetButton aria-pressed={state.tab === 'regions'} variant={state.tab === 'regions' ? 'primary' : 'ghost'} onClick={() => patch({ tab: 'regions' })}>지역 · 권역</DatasetButton></nav><div className="flex gap-2"><DatasetButton aria-pressed={!wideTable} variant={!wideTable ? 'soft' : 'ghost'} onClick={() => setWideTable(false)}>지도 + 목록</DatasetButton><DatasetButton aria-pressed={wideTable} variant={wideTable ? 'soft' : 'ghost'} onClick={() => setWideTable(true)}>표 넓게 보기</DatasetButton></div></div>
  <DatasetCard className="!rounded-xl p-5"><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
   <label className={fields + ' xl:col-span-2'}>장소 검색<input aria-label="장소 검색" placeholder="장소 이름 · 지역 별칭 · ID로 검색" className={selectClass} value={state.filters.search} onChange={e => filter('search', e.target.value)}/></label>
   <label className={fields}>국가<select aria-label="국가 필터" className={selectClass} value={state.filters.country} onChange={e => filter('country', e.target.value)}><option value="">전체 국가</option>{[...new Set(data.places.map(row => row.content.country))].sort().map(country => <option key={country}>{country}</option>)}</select></label>
   <label className={fields}>지역 · 권역<select aria-label="분류 필터" className={selectClass} value={state.filters.regionId} onChange={e => filter('regionId', e.target.value)}><option value="">전체 지역</option>{data.regions.map(r => <option key={r.id} value={r.id}>{r.content.name}</option>)}</select></label>
   <label className={fields}>장소 유형<select aria-label="유형 필터" className={selectClass} value={state.filters.type} onChange={e => filter('type', e.target.value)}><option value="">전체 유형</option>{CATALOG_PLACE_TYPES.map(v => <option key={v} value={v}>{PLACE_TYPE_LABEL[v]}</option>)}</select></label>
  </div><div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4"><p className="text-sm text-slate-500">좌표가 없는 장소도 목록에서 확인할 수 있습니다.</p><DatasetButton variant="ghost" onClick={clearFilters}>필터 초기화</DatasetButton></div>
  <details className="border-t border-slate-100 pt-3"><summary className="cursor-pointer py-2 text-sm font-semibold text-slate-600">상세 필터 · 정렬 · 표시 열</summary><div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
   <label className={fields}>위치 등록<select aria-label="좌표 필터" className={selectClass} value={state.filters.coordinates} onChange={e => filter('coordinates', e.target.value)}><option value="">전체</option><option value="MISSING">미등록</option><option value="PRESENT">등록</option><option value="INVALID">좌표 검토 필요</option></select></label>
   <label className={fields}>숙소 연결<select aria-label="숙소 필터" className={selectClass} value={state.filters.accommodation} onChange={e => filter('accommodation', e.target.value)}><option value="">전체</option><option value="LINKED">연결 있음</option><option value="UNLINKED">연결 없음</option>{data.accommodations.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
   <label className={fields}>사용 상태<select aria-label="상태 필터" className={selectClass} value={state.filters.status} onChange={e => filter('status', e.target.value)}><option value="">전체</option><option value="ACTIVE">사용 중</option><option value="INACTIVE">사용 안 함</option></select></label>
   <label className={fields}>정렬<select aria-label="정렬" className={selectClass} value={state.filters.sort} onChange={e => filter('sort', e.target.value)}>{[['name','장소 이름'],['id','장소 ID'],['country','국가'],['placeType','장소 유형']].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={state.filters.descending} onChange={e => filter('descending', e.target.checked)}/>내림차순</label>
  </div><fieldset className="mt-4 border-t border-slate-100 pt-4"><legend className="text-sm font-medium text-slate-600">넓은 표의 표시 열 · 순서</legend><div className="flex flex-wrap gap-3">{placeColumns.map(column => <label className="flex min-h-11 items-center gap-2 text-sm" key={column}><input type="checkbox" checked={state.columns.includes(column)} onChange={e => patch({ columns: e.target.checked ? [...state.columns, column] : state.columns.filter(c => c !== column) })}/>{columnLabels[column]}</label>)}</div><div className="flex flex-wrap gap-2">{state.columns.map((column, i) => <DatasetButton key={column} aria-label={`${column} 열 앞으로`} disabled={!i} onClick={() => { const next = [...state.columns]; [next[i - 1], next[i]] = [next[i]!, next[i - 1]!]; patch({ columns: next }); }}>{columnLabels[column]} ←</DatasetButton>)}</div></fieldset></details></DatasetCard>
  <div className="flex flex-wrap items-center justify-between gap-3"><p role="status" className="text-sm text-slate-600">검색 결과 <strong className="text-slate-900">{filtered.length}</strong>건 · 작업 선택 <strong>{state.selected.length}</strong>건{outside > 0 && <span className="text-amber-700"> · 필터 밖 {outside}건</span>}</p><details className="relative"><summary className="cursor-pointer rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm">작업 대상 선택</summary><div className="absolute right-0 z-20 mt-2 grid w-64 gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-lg"><DatasetButton onClick={() => patch({ selected: [...toggleVisibleSelection(new Set(state.selected), visible.map(r => r.id))] })}>현재 페이지 선택/해제</DatasetButton><DatasetButton onClick={() => patch({ selected: [...new Set([...state.selected, ...filtered.map(r => r.id)])] })}>검색 결과 전체 선택</DatasetButton><DatasetButton onClick={() => patch({ selected: [] })}>선택 전체 해제</DatasetButton><label className="flex min-h-11 items-center gap-2 text-sm"><input aria-label="선택만 보기" type="checkbox" checked={state.filters.selectedOnly} onChange={e => filter('selectedOnly', e.target.checked)}/>선택만 보기</label></div></details></div>
  {state.tab === 'regions' && <RegionWorkspace draftScope={`${employeeId}:${scope}`} data={data} editing={regionEdit} setEditing={setRegionEdit} disabled={commands.loading || !reason.trim()} onPlan={(source, values) => void commands.plan('REGION_SAVE', { kind: 'REGION', entityId: source?.id ?? null, expectedVersionNumber: source?.version ?? null, values, reason })}/>}
  <div className={wideTable ? 'grid min-w-0 gap-5' : 'grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(340px,1fr)]'}>
  <DatasetCard className={(wideTable ? 'hidden' : '') + ' !rounded-xl'}><div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 p-4"><label className="flex min-h-11 items-center gap-2 text-sm font-medium"><input aria-label="장소 지도 표시" type="checkbox" checked={state.layers.includes('places')} onChange={e => patch({ layers: e.target.checked ? ['places'] : [] })}/>장소 핀</label><DatasetButton variant="ghost" onClick={() => setFitNonce(n => n + 1)}>전체 범위</DatasetButton><label className="flex min-w-0 items-center gap-2 text-sm"><span className="whitespace-nowrap">지역 범위</span><select aria-label="지역 지도 ID" className={selectClass + ' !w-40'} value={state.regionLayerId} onChange={e => patch({ regionLayerId: e.target.value })}><option value="">전체 장소</option>{data.regions.map(r => <option key={r.id} value={r.id}>{r.content.name}</option>)}</select></label></div>
  <div className="border-b border-slate-100 bg-violet-50 px-4 py-3 text-sm text-violet-800">{selectedPlace ? <>선택 장소 · <strong>{selectedPlace.content.name}</strong>{placeCoordinateState(selectedPlace.content) !== 'PRESENT' && ' · 좌표 미등록, 지도 핀 없음'}</> : '핀 또는 장소 이름을 누르면 상세를 함께 확인할 수 있습니다.'}</div>
  {state.layers.includes('places') && mapRows.length > 0 ? <div className="h-[360px] xl:h-[560px]"><DatasetPlaceMap places={mapPlaces} selectedId={state.mapId} onSelect={selectPlace} mapTypeId="roadmap" fitNonce={fitNonce}/></div> : <p className="flex h-80 items-center justify-center text-sm text-slate-500">{state.layers.includes('places') ? '현재 조건에 지도에 표시할 좌표가 없습니다. 장소 목록에서 위치를 확인해주세요.' : '장소 핀 표시가 꺼져 있습니다.'}</p>}
  <details className="border-t border-slate-100 p-4"><summary className="cursor-pointer py-2 text-sm font-medium text-slate-600">현장 기록 레이어</summary><p className="my-3 text-xs leading-5 text-slate-500">지역은 연결된 장소 핀으로 표시합니다. 행정 경계 자료는 아직 연결되지 않았습니다.</p><TelemetryPlaceLayers regionId={state.regionLayerId}/></details></DatasetCard>
  <DatasetCard className="min-w-0 !rounded-xl"><div className="flex items-center justify-between gap-2 border-b border-slate-100 p-5"><div><h2 className="text-lg font-semibold text-slate-900">장소 목록</h2><p className="mt-1 text-xs text-slate-500">좌표 등록 {registered} · 미등록/검토 {missing}</p></div><label className="flex min-h-11 items-center gap-2 text-sm text-slate-500"><input aria-label="현재 페이지 모두 선택" type="checkbox" checked={allVisibleSelected(new Set(state.selected), visible.map(r => r.id))} onChange={() => patch({ selected: [...toggleVisibleSelection(new Set(state.selected), visible.map(r => r.id))] })}/>페이지 선택</label></div>
  <div ref={scroll} aria-label="장소 목록 스크롤" className={wideTable ? 'overflow-x-auto' : 'max-h-[600px] overflow-y-auto'} onScroll={e => {if(restored.current)patch({ scroll: e.currentTarget.scrollTop });}}>
  {wideTable ? <table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="p-4">선택</th>{state.columns.map(c => <th className="whitespace-nowrap p-4" key={c}>{columnLabels[c]}</th>)}<th className="p-4">관리</th></tr></thead><tbody>{visible.map(row => <tr key={row.id} data-place-id={row.id} className={state.mapId === row.id ? 'bg-violet-50' : 'border-t border-slate-100 hover:bg-slate-50'}><td className="p-4"><input aria-label={`${row.content.name} 작업 선택`} type="checkbox" checked={state.selected.includes(row.id)} onChange={() => patch({ selected: [...toggleVisibleSelection(new Set(state.selected), [row.id])] })}/></td>{state.columns.map(c => <td key={c} className="max-w-64 break-words p-4">{c === 'name' ? <button className="min-h-11 text-left font-semibold text-violet-700 underline-offset-4 hover:underline" onClick={() => selectPlace(row.id)}>{cell(row,c)}</button> : cell(row,c)}</td>)}<td className="p-4"><DatasetButton onClick={() => navigate(`/dataset/places/${row.id}/edit` + suffix())}>편집</DatasetButton>{token && <DatasetButton onClick={() => navigate(finishPlaceReturn(token, employeeId, row.id))}>초안에 선택</DatasetButton>}</td></tr>)}</tbody></table> : <ul className="divide-y divide-slate-100 p-2">{visible.map(row => <li key={row.id} data-place-id={row.id} className={'flex items-start gap-3 rounded-lg p-3 ' + (state.mapId === row.id ? 'bg-violet-50 ring-1 ring-inset ring-violet-200' : 'hover:bg-slate-50')}><label className="flex min-h-11 w-6 shrink-0 items-center justify-center"><input aria-label={`${row.content.name} 작업 선택`} type="checkbox" checked={state.selected.includes(row.id)} onChange={() => patch({ selected: [...toggleVisibleSelection(new Set(state.selected), [row.id])] })}/></label><div className="min-w-0 flex-1"><button className="min-h-11 w-full break-words text-left text-sm font-semibold leading-6 text-violet-700 underline-offset-4 hover:underline" onClick={() => selectPlace(row.id)}>{row.content.name}</button><p className="text-xs leading-5 text-slate-500">{cell(row,'type')} · {cell(row,'regions')}</p><div className="mt-2 flex flex-wrap gap-2 text-xs"><span className={'rounded-md px-2 py-1 ' + (row.usageStatus === 'ACTIVE' ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600')}>{row.usageStatus === 'ACTIVE' ? '사용 중' : '사용 안 함'}</span>{placeCoordinateState(row.content) !== 'PRESENT' && <span className="rounded-md bg-amber-50 px-2 py-1 text-amber-800">{placeCoordinateState(row.content) === 'INVALID' ? '좌표 검토 필요' : '좌표 미등록'}</span>}{row.content.accommodationId && <span className="rounded-md bg-blue-50 px-2 py-1 text-blue-800">숙소 연결</span>}</div></div><DatasetButton variant="ghost" className="!px-2" aria-label={`${row.content.name} 편집`} onClick={() => navigate(`/dataset/places/${row.id}/edit` + suffix())}>편집</DatasetButton>{token && <DatasetButton onClick={() => navigate(finishPlaceReturn(token, employeeId, row.id))}>초안에 선택</DatasetButton>}</li>)}</ul>}
  {!visible.length && <div className="grid justify-items-center gap-3 px-5 py-16 text-center"><h3 className="font-semibold text-slate-900">조건에 맞는 장소가 없습니다</h3><p className="text-sm text-slate-500">검색어나 필터를 바꿔 다시 찾아보세요.</p><DatasetButton onClick={clearFilters}>필터 초기화</DatasetButton></div>}</div>
  <div className="flex items-center justify-between gap-2 border-t border-slate-100 p-4"><DatasetButton disabled={page <= 1} onClick={() => filter('page', page - 1)}>이전</DatasetButton><span className="text-sm text-slate-500">{page} / {Math.max(1, Math.ceil(filtered.length / pageSize))}</span><DatasetButton disabled={page * pageSize >= filtered.length} onClick={() => filter('page', page + 1)}>다음</DatasetButton></div></DatasetCard></div>
  {detail ? <section aria-label="선택 장소 상세" className="rounded-xl border border-slate-200 bg-white p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="mb-1 text-xs font-semibold text-violet-700">선택 장소</p><h2 className="text-xl font-semibold text-slate-900">{detail.content.name}</h2><p className="mt-2 text-sm text-slate-500">{cell(detail,'country')} / {cell(detail,'regions')} · {cell(detail,'type')}</p></div><div className="flex gap-2"><DatasetButton onClick={() => patch({ detailId: null })}>상세 닫기</DatasetButton><DatasetButton variant="primary" onClick={() => navigate(`/dataset/places/${detail.id}/edit` + suffix())}>장소 편집</DatasetButton></div></div><div className="mt-5 grid gap-3 md:grid-cols-2"><div className="rounded-lg bg-emerald-50 p-4"><h3 className="text-sm font-semibold text-emerald-900">방문 판정 범위</h3><p className="mt-2 text-sm text-emerald-900">반경 {detail.content.visitRadiusM == null ? '미정' : `${detail.content.visitRadiusM}m`} · 최소 체류 {detail.content.visitMinStayMinutes == null ? '미정' : `${detail.content.visitMinStayMinutes}분`}</p><p className="mt-2 text-xs leading-5 text-emerald-800">장소 위치와 방문 판정은 별도로 관리합니다.</p></div><div className="rounded-lg bg-slate-50 p-4"><h3 className="text-sm font-semibold text-slate-900">연결 정보</h3><p className="mt-2 text-sm text-slate-600">{detail.content.parentPlaceId ? `상위 장소 · ${data.places.find(row => row.id === detail.content.parentPlaceId)?.content.name ?? '이름 확인 필요'}` : '독립 장소'}</p><p className="mt-2 text-sm text-slate-600">{cell(detail,'accommodation')}</p></div></div><details className="mt-4 border-t border-slate-100 pt-4"><summary className="cursor-pointer py-2 text-sm font-medium text-slate-600">위치 · 연결 숙소 · 저장 정보 자세히 보기</summary><PlaceDetail source={detail} filters={state.rateFilters} setFilters={rateFilters => patch({ rateFilters })} onEdit={() => navigate(`/dataset/places/${detail.id}/edit` + suffix())} returnTo={location.pathname + location.search}/></details></section> : <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">지도 핀이나 장소 이름을 선택하면 여기에 상세 정보가 표시됩니다.</p>}
  <details className="text-sm text-slate-500"><summary className="cursor-pointer py-3">고급 관리</summary><Link className="inline-block py-3 text-violet-700 underline" to="/dataset/workspace">버전 작업공간 열기</Link></details>
  </>}
  {commands.preview ? <DatasetCard className="my-4 p-4"><h2>저장 전 고정 비교안</h2><p>비교 후 입력을 변경했다면 미리보기를 다시 만들어주세요.</p><pre className="max-h-64 overflow-auto whitespace-pre-wrap text-xs">{JSON.stringify(commands.preview.payload, null, 2)}</pre><DatasetButton disabled={commands.loading} onClick={() => void apply()}>비교안 저장</DatasetButton></DatasetCard> : null}
  {commands.message ? <p role="status">{commands.message}</p> : null}
 </div></DatasetPageShell>;
}
function PlaceEditor({ source, data, draftKey, disabled, onPlan, onCancel, onReload }: {
    source: WorkspaceSource | null;
    data: PlaceWorkspace;
    draftKey: string;
    disabled: boolean;
    onPlan: (draft: any, choice: any) => void;
    onCancel: () => void;
    onReload: () => void;
}) {
    const [draft, setDraft] = useState(() => { try {
        const saved = JSON.parse(sessionStorage.getItem(draftKey) ?? 'null');
        if (saved?.version === 1)
            return saved;
    }
    catch { } return { version: 1, baseVersion: source?.version ?? null, content: placeValues(source) }; });
    const v = draft.content;const[pasteCoordinates,setPasteCoordinates]=useState(''),[coordinateError,setCoordinateError]=useState<string|null>(null);
    const [previewParent, parentState] = useParentPlacePreview();
    const [candidate, setCandidate] = useState<any>(null), [apply, setApply] = useState<string[]>([]), [showMap, setShowMap] = useState(false);
    useEffect(() => { try {
        sessionStorage.setItem(draftKey, JSON.stringify(draft));
    }
    catch { } }, [draftKey, draft]);
    const patch = (value: Record<string, unknown>) => setDraft((old: any) => ({ ...old, content: { ...old.content, ...value } }));
    const effectiveAccommodationId=apply.includes('accommodationId')?candidate?.candidates.accommodationId.after:v.accommodationId;
    const linked = data.places.filter(row => row.id !== source?.id && effectiveAccommodationId && row.content.accommodationId === effectiveAccommodationId);
    return <DatasetCard className="my-4 grid gap-3 p-4"><h2>장소 초안 · 기준 {draft.baseVersion ?? '신규'}</h2><p>부모 좌표는 복사하지 않습니다. 분류/숙소 후보는 비교 후 선택한 항목만 반영합니다.</p><DatasetButton onClick={onReload}>저장 기준 다시 조회 · 초안 초기화</DatasetButton>
  <label>장소명<input aria-label="장소명" className={control} value={v.name} onChange={e => patch({ name: e.target.value })}/></label>
  <label>유형<select aria-label="장소 유형" className={control} value={v.placeType} onChange={e => patch({ placeType: e.target.value })}>{CATALOG_PLACE_TYPES.map(t => <option key={t} value={t}>{PLACE_TYPE_LABEL[t]}</option>)}</select></label>{v.placeType === 'OTHER' ? <label>기타 유형명<input className={control} value={v.otherTypeLabel ?? ''} onChange={e => patch({ otherTypeLabel: e.target.value || null })}/></label> : null}
  <label>국가<input aria-label="장소 국가" className={control} value={v.country} onChange={e => patch({ country: e.target.value, countryOrigin: 'DIRECT', countryParent: null })}/></label>
  <label>부모 장소<select aria-label="부모 장소" className={control} value={v.parentPlaceId ?? ''} onChange={e => { patch({ parentPlaceId: e.target.value || null }); setCandidate(null); setApply([]); }}><option value="">연결 해제</option>{data.places.filter(row => row.id !== source?.id).map(row => <option key={row.id} value={row.id}>{row.content.name} · {row.id}</option>)}</select></label>
  <DatasetButton onClick={() => patch({ countryOrigin: 'DIRECT', countryParent: null, classification: { mode: v.parentPlaceId ? 'EXCEPTION' : 'DIRECT', parentId: null, parentVersion: null }, accommodationParent: null })}>현재 값 직접 지정으로 유지</DatasetButton><DatasetButton disabled={!v.parentPlaceId || parentState.loading} onClick={() => void previewParent({ variables: { parentId: v.parentPlaceId, current: v } }).then(result => { setCandidate(result.data?.catalogParentPlacePreview); setApply([]); }).catch(()=>undefined)}>부모 변경 후보 비교</DatasetButton>
  {parentState.error ? <p role="alert">부모 후보 조회 오류</p> : null}{candidate ? <div><pre className="text-xs">{JSON.stringify(candidate.candidates, null, 2)}</pre>{['country', 'regionIds', 'accommodationId'].map(key => <label key={key} className="mr-4"><input aria-label={`부모 ${key} 적용`} type="checkbox" checked={apply.includes(key)} onChange={e => setApply(old => e.target.checked ? [...old, key] : old.filter(v => v !== key))}/>{key} 선택 적용</label>)}</div> : null}
  <fieldset><legend>복수 지역 분류 · ID 기준</legend>{data.regions.map(row => <label key={row.id} className="mr-4"><input aria-label={`분류 ${row.content.name}`} type="checkbox" checked={v.regionIds.includes(row.id)} onChange={e => patch({ regionIds: e.target.checked ? [...v.regionIds, row.id] : v.regionIds.filter((id: string) => id !== row.id), classification: { mode: v.parentPlaceId ? 'EXCEPTION' : 'DIRECT', parentId: null, parentVersion: null } })}/>{row.content.name}</label>)}<DatasetButton onClick={() => patch({ regionIds: [], classification: { mode: 'CLEARED', parentId: null, parentVersion: null } })}>분류 명시 해제</DatasetButton><p>분류 출처: {v.classification.mode==='UNKNOWN'?'원천 미확인':v.classification.mode} {v.classification.parentId ?? ''} {v.classification.parentVersion ?? ''}</p></fieldset>
  <label>실제 숙소 연결<select aria-label="숙소 원본" className={control} value={v.accommodationId ?? ''} onChange={e => patch({ accommodationId: e.target.value || null, accommodationParent: null, lodgingRole: e.target.value ? (v.lodgingRole ?? 'REPRESENTATIVE') : null })}><option value="">연결 해제</option>{data.accommodations.map(row => <option key={row.id} value={row.id}>{row.name} · {row.id}</option>)}</select></label>
  {(v.accommodationId || (apply.includes('accommodationId') && candidate?.candidates.accommodationId.after)) ? <><label>연결 용도<select aria-label="숙소 연결 용도" className={control} value={v.lodgingRole ?? ''} onChange={e => patch({ lodgingRole: e.target.value||null })}><option value="">용도 선택</option>{['REPRESENTATIVE', 'ENTRANCE', 'PICKUP', 'MEETING', 'RESTAURANT', 'OTHER'].map(value => <option key={value} value={value}>{roleLabels[value]??value}</option>)}</select></label><p>기존 연결 장소 {linked.length}건 · 자동 병합하지 않습니다.</p>{linked.map(row => <p key={row.id}>{row.content.name} · {row.id} · {row.content.lodgingRole ?? '용도 미검토'}</p>)}</> : null}
  <label>위도<input aria-label="위도" type="number" step="any" className={control} value={v.latitude ?? ''} onChange={e => patch({ latitude: e.target.value === '' ? null : Number(e.target.value), coordinateProvenance: { origin: 'MANUAL', sourceId: null, note: '직접 입력' } })}/></label><label>경도<input aria-label="경도" type="number" step="any" className={control} value={v.longitude ?? ''} onChange={e => patch({ longitude: e.target.value === '' ? null : Number(e.target.value), coordinateProvenance: { origin: 'MANUAL', sourceId: null, note: '직접 입력' } })}/></label>
  <label>좌표 쌍 붙여넣기<input aria-label="좌표 쌍" className={control} value={pasteCoordinates} onChange={e=>setPasteCoordinates(e.target.value)}/></label><DatasetButton onClick={()=>{const pair=parsePlaceCoordinatePair(pasteCoordinates);if(!pair){setCoordinateError('유효한 위도, 경도 두 값을 입력해주세요.');return;}patch({...pair,coordinateProvenance:{origin:'PASTE',sourceId:null,note:'좌표 쌍 붙여넣기'}});setCoordinateError(null);}}>좌표 쌍 적용</DatasetButton>{coordinateError?<p role="alert">{coordinateError}</p>:null}
  <DatasetButton onClick={() => patch({ latitude: null, longitude: null, coordinateProvenance: { origin: 'MANUAL', sourceId: null, note: '좌표 명시 해제' } })}>좌표 해제</DatasetButton>
  <label>입력 출처<select aria-label="좌표 출처" className={control} value={v.coordinateProvenance.origin} onChange={e => patch({ coordinateProvenance: { ...v.coordinateProvenance, origin: e.target.value } })}>{['UNKNOWN', 'MAP', 'MANUAL', 'PASTE', 'IMPORT', 'SAMPLE', 'VISIT', 'CATALOG'].map(value => <option key={value} value={value}>{originLabels[value]}</option>)}</select></label><label>원천 ID<input aria-label="좌표 원천 ID" className={control} value={v.coordinateProvenance.sourceId ?? ''} onChange={e => patch({ coordinateProvenance: { ...v.coordinateProvenance, sourceId: e.target.value || null } })}/></label>
  <DatasetButton onClick={() => setShowMap(old => !old)}>지도에서 좌표 지정</DatasetButton>{showMap ? <div className="h-80"><DatasetPlaceFormMap relatedPlaces={[]} latitude={placeCoordinateState(v)==='PRESENT'?v.latitude:null} longitude={placeCoordinateState(v)==='PRESENT'?v.longitude:null} focus={null} clickableIcons={false} onPick={(latitude, longitude) => patch({ latitude, longitude, coordinateProvenance: { origin: 'MAP', sourceId: null, note: '지도 지정' } })}/></div> : null}
  <label>표시명<input aria-label="표시명" className={control} value={v.displayName ?? ''} onChange={e => patch({ displayName: e.target.value || null })}/></label><label>내부 메모<textarea aria-label="장소 메모" className={control} value={v.internalNote ?? ''} onChange={e => patch({ internalNote: e.target.value || null })}/></label>
  <div className="flex gap-3"><DatasetButton onClick={onCancel}>취소 · 초안 유지</DatasetButton><DatasetButton disabled={disabled || !v.name.trim()} onClick={() => onPlan(draft, candidate && apply.length ? { expectedParentVersion: candidate.parentVersion, apply } : null)}>장소 저장 미리보기</DatasetButton></div>
 </DatasetCard>;
}
function RegionWorkspace({ draftScope, data, editing, setEditing, disabled, onPlan }: {
    draftScope: string;
    data: PlaceWorkspace;
    editing: string | null;
    setEditing: (id: string | null) => void;
    disabled: boolean;
    onPlan: (source: WorkspaceSource | null, values: any) => void;
}) { const source = data.regions.find(row => row.id === editing) ?? null; return <DatasetCard className="my-4 p-4"><h2>지역 별칭·상위 지역·현장 권역 연결</h2><DatasetButton onClick={() => setEditing('new')}>새 지역</DatasetButton>{data.regions.map(row => <div key={row.id}><DatasetButton onClick={() => setEditing(row.id)}>{row.content.name} · {row.id}</DatasetButton><span> 별칭 {(row.content.aliases ?? []).join(', ')} · 현장키 {(row.content.fieldRegionKeys ?? []).join(', ') || '미연결'}</span></div>)}{editing ? <RegionEditor key={editing} draftKey={`catalog.regionDraft:${draftScope}:${editing}`} source={source} data={data} disabled={disabled} onPlan={(values, version) => onPlan(source ? { ...source, version } : null, values)}/> : null}</DatasetCard>; }
function RegionEditor({ draftKey, source, data, disabled, onPlan }: {
    draftKey: string;
    source: WorkspaceSource | null;
    data: PlaceWorkspace;
    disabled: boolean;
    onPlan: (values: any, version: number) => void;
}) { const [saved] = useState(() => { try {
    return JSON.parse(sessionStorage.getItem(draftKey) ?? 'null');
}
catch {
    return null;
} }); const [baseVersion] = useState(saved?.baseVersion ?? source?.version ?? null); const [v, set] = useState(() => saved?.values ?? regionValues(source)); useEffect(() => { try {
    sessionStorage.setItem(draftKey, JSON.stringify({ baseVersion, values: v }));
}
catch { } }, [draftKey, baseVersion, v]); return <div className="mt-4 grid gap-3"><label>지역 이름<input aria-label="지역 이름" className={control} value={v.name} onChange={e => set({ ...v, name: e.target.value })}/></label><label>지역 국가<input className={control} value={v.country} onChange={e => set({ ...v, country: e.target.value })}/></label><label>별칭 · 쉼표 구분<input aria-label="지역 별칭" className={control} value={v.aliases.join(',')} onChange={e => set({ ...v, aliases: e.target.value.split(',') })}/></label><label>상위 지역<select aria-label="상위 지역" className={control} value={v.parentRegionId ?? ''} onChange={e => set({ ...v, parentRegionId: e.target.value || null })}><option value="">연결 해제</option>{data.regions.filter(r => r.id !== source?.id).map(r => <option key={r.id} value={r.id}>{r.content.name} · {r.id}</option>)}</select></label><fieldset><legend>현장 권역 연결키</legend>{['GOBI', 'CENTRAL', 'KHUVSGUL', 'TERELJ', 'ULAANBAATAR', 'OTHER'].map(key => <label key={key} className="mr-4"><input type="checkbox" checked={v.fieldRegionKeys.includes(key)} onChange={e => set({ ...v, fieldRegionKeys: e.target.checked ? [...v.fieldRegionKeys, key] : v.fieldRegionKeys.filter((k: string) => k !== key) })}/>{key}</label>)}</fieldset><label>설명<textarea className={control} value={v.description ?? ''} onChange={e => set({ ...v, description: e.target.value || null })}/></label><DatasetButton disabled={disabled || !v.name.trim()} onClick={() => onPlan({ ...v, aliases: v.aliases.map((s: string) => s.trim()).filter(Boolean) }, baseVersion)}>지역 저장 미리보기</DatasetButton></div>; }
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
    return <DatasetCard className="my-4 grid gap-3 p-4"><h2>장소 상세: {c.name}</h2><p>{source.id} · 고정 버전 {source.version} · {c.latitude == null ? '좌표 미등록' : `${c.latitude}, ${c.longitude}`} · 출처 {originLabels[c.coordinateProvenance?.origin??'UNKNOWN']??'원천 미확인'}</p><DatasetButton onClick={onEdit}>장소 편집</DatasetButton><Link to={`/dataset/versions?kind=PLACE&id=${source.id}&version=${source.version}`}>저장 당시 근거 조회</Link>
 {c.accommodationId ? <><h3>실제 숙소·객실·요금</h3><div className="grid gap-3 md:grid-cols-3"><label>조회 날짜<input aria-label="요금 날짜" type="date" className={control} value={filters.date} onChange={e => setFilters({ ...filters, date: e.target.value })}/></label>{[['season', '시즌', ['', 'OFF', 'PEAK']], ['currency', '통화', ['', 'MNT', 'USD']], ['level', '등급', ['', 'LV2', 'LV3', 'LV4', 'LV5']], ['rateKind', '요금 종류', ['', 'PURCHASE', 'SALE']]].map(([key, label, options]) => <label key={key as string}>{label as string}<select aria-label={label as string} className={control} value={filters[key as string]} onChange={e => setFilters({ ...filters, [key as string]: e.target.value })}>{(options as string[]).map(value => <option key={value} value={value}>{value || '선택 안 함'}</option>)}</select></label>)}<label>객실<select aria-label="객실" className={control} value={filters.roomId} onChange={e => setFilters({ ...filters, roomId: e.target.value })}><option value="">전체</option>{evidence?.source.options.map((row: any) => <option key={row.id} value={row.id}>{row.roomType} · {row.level}</option>)}</select></label></div>
 {state.loading ? <p role="status">숙소 원본 조회 중</p> : state.error ? <p role="alert">숙소 조회 오류: {state.error.message}<DatasetButton onClick={() => void read({ variables: { id: c.accommodationId, filters } }).catch(()=>undefined)}>숙소 다시 조회</DatasetButton></p> : evidence ? <><p>숙소 ID {evidence.source.id} · {evidence.source.name} · 영업일 원본 {evidence.source.openingDate ?? '없음'}~{evidence.source.closingDate ?? '없음'}</p>{evidence.unsupported.map((message: string) => <p key={message}>연결 불가: {message}</p>)}<p>날짜별 적용기간 근거 없음 · 금액 없음은 0원이 아닙니다. 기존 이용 요금은 이 조회로 갱신하지 않습니다.</p>{evidence.rows.length ? <table className="text-sm"><thead><tr>{['객실/등급', '선택 요금', '통화/단위', '원본 비수기/성수기', '근거 버전'].map(t => <th key={t}>{t}</th>)}</tr></thead><tbody>{evidence.rows.map((row: any) => <tr key={row.id}><td>{row.roomType} · {row.level}</td><td>{row.priceState==='UNSUPPORTED_FILTER'?'조건 연결 불가':row.priceState==='SEASON_NOT_SELECTED'?'시즌 선택 전':row.price==null?'값 없음':row.price}</td><td>{row.currency} · {row.unit ?? '단위 미지정'}</td><td>{row.offSeason ?? '값 없음'} / {row.peakSeason ?? '값 없음'}</td><td>{row.sourceVersion}</td></tr>)}</tbody></table> : <p>조건에 맞는 객실·요금 자료가 없습니다.</p>}<Link to={`/accommodations/${c.accommodationId}?${new URLSearchParams({ ...filters, returnTo })}`}>조회 조건을 유지하고 숙소 관리로</Link><p>이용기록: {usageLabels[evidence.usage.state]??'상태 확인 필요'} · {evidence.usage.message}</p><p>이용 기록 {evidence.usage.total??0}건{evidence.usage.hasMore?' · 최근100건 표시':''}</p>{evidence.usage.rows?.map((row:any)=><p key={row.id}>{row.lodgingNameSnapshot} · {row.checkInDate}~{row.checkOutDate} · {row.nights}박 · {row.roomCount}객실 · 당시 1박 저장값 {row.pricePerNightKrw??'값 없음'} KRW · 당시 합계 {row.totalPriceKrw??'값 없음'} KRW</p>)}<p>리뷰: {evidence.reviews.state==='UNINTEGRATED'?'미연동':evidence.reviews.state} · {evidence.reviews.message}</p></> : null}</> : <p>연결된 숙소 없음 · 이용기록/리뷰 원천은 미연동입니다.</p>}
 </DatasetCard>;
}
