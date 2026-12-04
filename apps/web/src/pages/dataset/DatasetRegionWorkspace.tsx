import {EditActionLabel} from '../../components/EditActionLabel';
import { AppSelect } from '../../components/AppSelect';
import {DatasetSearchSection, DatasetSearchInput} from '../../features/dataset/DatasetSearchSection';
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { BulkLink } from '../../features/dataset/BulkLink';
import { UsageLink } from '../../features/dataset/UsageLink';
import type { CatalogPlaceRow } from '../../features/dataset/hooks';
import type { PlaceWorkspace } from '../../features/dataset/place-workspace-hooks';
import { placeCoordinateState } from '../../features/dataset/place-workspace';
import { DatasetPagination, DatasetButton, DatasetCard, datasetControlClass } from '../../features/dataset/ui';
import { DatasetPlaceMap } from './DatasetPlaceMap';

interface Props {
  data: PlaceWorkspace;
  regionId: string;
  filters: { search: string; country: string; parentId: string };
  onFilters: (filters: { search: string; country: string; parentId: string }) => void;
  placeId: string | null;
  wideTable: boolean;
  onSelectRegion: (id: string) => void;
  onSelectPlace: (id: string) => void;
  onEditRegion: (id: string) => void;
  placeEditorUrl: (id: string) => string;
}

const fieldClass = 'grid min-w-0 gap-2 text-sm font-medium text-slate-600';
const controlClass = datasetControlClass + ' !h-11 !w-full !min-w-0';

function PagedList<T>({ rows, label, children }: { rows: T[]; label: string; children: (row: T) => ReactNode }) {
  const [page, setPage] = useState(1);
  const pages = Math.ceil(rows.length / 5);
  const current = Math.min(page, Math.max(1, pages));
  return <>
    <ul className="mt-2 divide-y divide-slate-100">{rows.slice((current - 1) * 5, current * 5).map(children)}</ul>
    {pages > 1 && <DatasetPagination label={label + ' 목록'} page={current} total={rows.length} pageSize={5} onPageChange={setPage}/>}
  </>;
}

export function DatasetRegionWorkspace({
  data, regionId, filters, onFilters, placeId, wideTable, onSelectRegion, onSelectPlace, onEditRegion, placeEditorUrl,
}: Props) {
  const { search, country, parentId } = filters;
  const [showPins, setShowPins] = useState(true);
  const [fitNonce, setFitNonce] = useState(0);
  const [selection, setSelection] = useState<{ regionId: string; ids: string[] }>({ regionId: '', ids: [] });
  const [connectId, setConnectId] = useState('');
  const keyword = search.trim().toLocaleLowerCase();
  const regions = data.regions.filter(row =>
    (!country || row.content.country === country) &&
    (!parentId || row.content.parentRegionId === parentId) &&
    (!keyword || [row.id, row.content.name, ...(row.content.aliases ?? [])].join(' ').toLocaleLowerCase().includes(keyword))
  );
  const region = data.regions.find(row => row.id === regionId);
  const parent = data.regions.find(row => row.id === region?.content.parentRegionId);
  const connected = useMemo(() => regionId ? data.places.filter(row =>
    (row.content.placeRegions ?? []).some((relation: { regionId: string }) => relation.regionId === regionId)
  ) : [], [data.places, regionId]);
  const pins = useMemo(() => connected.filter(row => placeCoordinateState(row.content) === 'PRESENT')
    .map(row => ({ ...row.content, id: row.id, code: row.content.code ?? '', status: row.usageStatus }) as CatalogPlaceRow), [connected]);
  const selectedIds = selection.regionId === regionId ? selection.ids.filter(id => connected.some(row => row.id === id)) : [];
  const connectOptions = region ? data.places.filter(row => row.content.country === region.content.country && !connected.includes(row)) : [];
  const connectPlace = connectOptions.find(row => row.id === connectId);

  return <>
    <DatasetSearchSection title="지역 검색" onReset={() => onFilters({ search: '', country: '', parentId: '' })} resetDisabled={!search && !country && !parentId}>
      <div className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr]">
        <label className={fieldClass}>지역 이름·별칭·ID<DatasetSearchInput className={controlClass} placeholder="지역 이름 · 별칭 · ID로 검색" value={search} onChange={e => onFilters({ ...filters, search: e.target.value })}/></label>
        <label className={fieldClass}>국가<AppSelect className={controlClass} value={country} onChange={e => onFilters({ ...filters, country: e.target.value, parentId: '' })}><option value="">전체 국가</option>{[...new Set(data.regions.map(row => row.content.country))].filter(Boolean).sort().map(name => <option key={name}>{name}</option>)}</AppSelect></label>
        <label className={fieldClass}>상위 지역<AppSelect className={controlClass} value={parentId} onChange={e => onFilters({ ...filters, parentId: e.target.value })}><option value="">전체 상위 지역</option>{data.regions.filter(row => !country || row.content.country === country).map(row => <option key={row.id} value={row.id}>{row.content.name}</option>)}</AppSelect></label>
      </div>
    </DatasetSearchSection>
    <div className={'grid min-w-0 items-start gap-4 ' + (wideTable ? '' : 'xl:grid-cols-[minmax(200px,0.8fr)_minmax(0,1.8fr)_minmax(290px,1.1fr)]')}>
      <DatasetCard className="min-w-0">
        <section aria-label="지역 목록" className="p-4">
          <h2 className="font-semibold text-slate-900">지역 목록 <span className="text-sm font-normal text-slate-500">{regions.length}개</span></h2>
          <PagedList key={JSON.stringify(filters)} rows={regions} label="지역">{row => <li key={row.id}><button type="button" data-region-id={row.id} aria-pressed={row.id === regionId} className={'flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm focus-visible:outline-violet-500 ' + (row.id === regionId ? 'bg-violet-100 font-semibold text-violet-800' : 'hover:bg-slate-50')} onClick={() => onSelectRegion(row.id)}>
              <span>{row.content.name}</span><span className="text-xs text-slate-600">{row.content.country}</span>
            </button></li>}</PagedList>
          {!regions.length && <p className="mt-3 text-sm text-slate-500">조건에 맞는 지역이 없습니다.</p>}
        </section>

      </DatasetCard>
      {!wideTable && <DatasetCard className="min-w-0 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2">
          <label className="flex min-h-11 items-center gap-2 text-sm font-medium"><input type="checkbox" checked={showPins} onChange={e => setShowPins(e.target.checked)}/>장소 핀 {pins.length}개</label>
          <DatasetButton variant="ghost" disabled={!pins.length || !showPins} onClick={() => setFitNonce(n => n + 1)}>전체 범위</DatasetButton>
        </div>
        <div aria-label="선택 지역 지도" className={pins.length ? "h-[280px] lg:h-[360px]" : "min-h-16"}>
          {pins.length > 0
            ? <DatasetPlaceMap places={pins} selectedId={placeId} onSelect={onSelectPlace} showPlaceMarkers={showPins} fitToCollection fitNonce={fitNonce}/>
            : <p className="grid h-full place-items-center bg-slate-50 p-5 text-center text-sm text-slate-600">{region ? '지도에 표시할 장소 좌표가 없습니다.' : '지역을 선택해주세요.'}</p>}
        </div>
      </DatasetCard>}
      <div className="grid min-w-0 gap-3">
        {region && <DatasetCard className="min-w-0">
          <section aria-label="선택 지역 상세" className="region-profile">
            <header>
              <div><p>선택 지역</p><h2>{region.content.name}</h2></div>
              <DatasetButton variant="primary" aria-label={region.content.name + ' 지역 정보 편집'} onClick={() => onEditRegion(region.id)}><EditActionLabel>편집</EditActionLabel></DatasetButton>
            </header>
            <dl>
              <div><dt>국가</dt><dd>{region.content.country || '미등록'}</dd></div>
              <div><dt>상위 지역</dt><dd>{parent?.content.name ?? (region.content.parentRegionId ? '확인 필요' : '없음')}</dd></div>
              <div><dt>검색 별칭</dt><dd>{(region.content.aliases ?? []).join(', ') || '없음'}</dd></div>
              <div><dt>운영 경계</dt><dd>미등록</dd></div>
              <div className="region-id"><dt>지역 ID</dt><dd>{region.id}</dd></div>
            </dl>
            <nav aria-label="지역 원본 조회"><UsageLink kind="REGION" id={region.id}/></nav>
          </section>
        </DatasetCard>}
        {region && <DatasetCard className="min-w-0">
        <section aria-label="연결 장소 목록" className="p-4">
          <h2 className="font-semibold text-slate-900">연결 장소</h2>
          <p role="status" className="mt-1 text-sm text-slate-500">장소 {connected.length}개 · 좌표 등록 {pins.length}개 · 미등록/검토 {connected.length - pins.length}개</p>
          <PagedList key={regionId} rows={connected} label="장소">{row => <li key={row.id} data-region-place-id={row.id} className="flex min-w-0 items-center gap-3 py-1">
              <input type="checkbox" aria-label={`${row.content.name} 분류 작업 선택`} checked={selectedIds.includes(row.id)} onChange={e => setSelection({ regionId, ids: e.target.checked ? [...selectedIds, row.id] : selectedIds.filter(id => id !== row.id) })}/>
              <button type="button" aria-pressed={row.id === placeId} className="min-h-11 min-w-0 break-words text-left text-sm font-medium text-violet-700 hover:underline" onClick={() => onSelectPlace(row.id)}>{row.content.name}</button>
              {placeCoordinateState(row.content) !== 'PRESENT' && <span className="ml-auto shrink-0 text-xs text-slate-500">좌표 없음/검토</span>}
            </li>}</PagedList>
          {connected.length > 0 && <div className="mt-3 flex flex-wrap gap-2"><BulkLink kind="PLACE" ids={selectedIds}/></div>}
          {region && <details className="mt-2 text-sm">
            <summary className="min-h-11 cursor-pointer py-3 font-medium text-violet-700">기존 장소 연결</summary>
            <label className={fieldClass}>연결할 장소<AppSelect className={controlClass} value={connectPlace?.id ?? ''} onChange={e => setConnectId(e.target.value)}><option value="">장소 선택</option>{connectOptions.map(row => <option key={row.id} value={row.id}>{row.content.name}</option>)}</AppSelect></label>
            {connectPlace && <Link className="mt-2 inline-flex min-h-11 items-center text-violet-700 underline" to={placeEditorUrl(connectPlace.id)}><EditActionLabel>장소 편집에서 지역 분류 연결</EditActionLabel></Link>}
          </details>}
        </section>
      </DatasetCard>}


      </div>
    </div>
  </>;
}
