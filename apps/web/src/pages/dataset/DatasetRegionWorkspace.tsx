import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { BulkLink } from '../../features/dataset/BulkLink';
import { UsageLink } from '../../features/dataset/UsageLink';
import type { CatalogPlaceRow } from '../../features/dataset/hooks';
import type { PlaceWorkspace } from '../../features/dataset/place-workspace-hooks';
import { placeCoordinateState } from '../../features/dataset/place-workspace';
import { DatasetButton, DatasetCard, datasetControlClass } from '../../features/dataset/ui';
import { DatasetPlaceMap } from './DatasetPlaceMap';
import { TelemetryRecordLinks } from './TelemetryRecordLinks';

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
  editor: ReactNode;
}

const fieldClass = 'grid min-w-0 gap-2 text-sm font-medium text-slate-600';
const controlClass = datasetControlClass + ' !h-11 !w-full !min-w-0';

export function DatasetRegionWorkspace({
  data, regionId, filters, onFilters, placeId, wideTable, onSelectRegion, onSelectPlace, onEditRegion, placeEditorUrl, editor,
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
    <DatasetCard className="p-4"><h2 className="place-section-heading">검색 조건</h2>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr]">
        <label className={fieldClass}>지역 검색<input className={controlClass} placeholder="지역 이름 · 별칭 · ID로 검색" value={search} onChange={e => onFilters({ ...filters, search: e.target.value })}/></label>
        <label className={fieldClass}>국가<select className={controlClass} value={country} onChange={e => onFilters({ ...filters, country: e.target.value, parentId: '' })}><option value="">전체 국가</option>{[...new Set(data.regions.map(row => row.content.country))].filter(Boolean).sort().map(name => <option key={name}>{name}</option>)}</select></label>
        <label className={fieldClass}>상위 지역<select className={controlClass} value={parentId} onChange={e => onFilters({ ...filters, parentId: e.target.value })}><option value="">전체 상위 지역</option>{data.regions.filter(row => !country || row.content.country === country).map(row => <option key={row.id} value={row.id}>{row.content.name}</option>)}</select></label>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">지도와 목록은 같은 장소를 보여줍니다. 좌표가 없는 장소도 목록에 남습니다.</p>
        <DatasetButton variant="ghost" onClick={() => { onFilters({ search: '', country: '', parentId: '' }); }}>필터 초기화</DatasetButton>
      </div>
    </DatasetCard>

    <div className={wideTable ? 'grid gap-5' : 'grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]'}>
      {!wideTable && <DatasetCard className="min-w-0 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2">
          <label className="flex min-h-11 items-center gap-2 text-sm font-medium"><input type="checkbox" checked={showPins} onChange={e => setShowPins(e.target.checked)}/>장소 핀</label>
          <DatasetButton variant="ghost" disabled={!pins.length} onClick={() => setFitNonce(n => n + 1)}>전체 범위</DatasetButton>
        </div>
        <p role="status" className="bg-violet-50 px-4 py-3 text-sm text-violet-800">
          {region ? <><strong>{region.content.name}</strong> · 지도 핀 {showPins ? pins.length : 0}개 · 경계 미등록</> : '오른쪽에서 지역을 선택하면 연결 장소가 지도에 표시됩니다.'}
        </p>
        <div aria-label="선택 지역 지도" className="h-[320px] lg:h-[480px]">
          {pins.length > 0
            ? <DatasetPlaceMap places={pins} selectedId={placeId} onSelect={onSelectPlace} showPlaceMarkers={showPins} fitToCollection fitNonce={fitNonce} mapTypeId="roadmap"/>
            : <p className="grid h-full place-items-center bg-slate-50 p-5 text-center text-sm text-slate-600">{region ? '이 지역에 지도에 표시할 좌표가 없습니다.' : '지역을 선택해주세요.'}</p>}
        </div>
        <TelemetryRecordLinks/>
      </DatasetCard>}

      <DatasetCard className="min-w-0 divide-y divide-slate-100">
        <section aria-label="지역 목록" className="p-4">
          <h2 className="text-lg font-semibold text-slate-900">지역 목록</h2>
          <p className="mt-1 text-sm text-slate-500">{regions.length}개 지역</p>
          <ul className="mt-3 max-h-56 space-y-1 overflow-y-auto">
            {regions.map(row => <li key={row.id}><button type="button" data-region-id={row.id} aria-pressed={row.id === regionId} className={'grid min-h-11 w-full gap-0.5 rounded-lg px-3 py-2 text-left text-sm focus-visible:outline-violet-500 ' + (row.id === regionId ? 'bg-violet-100 font-semibold text-violet-800' : 'hover:bg-slate-50')} onClick={() => onSelectRegion(row.id)}>
              <span>{row.content.name}</span><span className="text-xs text-slate-600">{row.content.country}</span>
            </button></li>)}
          </ul>
          {!regions.length && <p className="mt-3 text-sm text-slate-500">조건에 맞는 지역이 없습니다.</p>}
        </section>

        <section aria-label="연결 장소 목록" className="p-4">
          <h2 className="font-semibold text-slate-900">{region ? `${region.content.name}에 연결된 장소` : '연결 장소'}</h2>
          <p role="status" className="mt-1 text-sm text-slate-500">장소 {connected.length}개 · 좌표 등록 {pins.length}개 · 미등록/검토 {connected.length - pins.length}개</p>
          <ul className="mt-3 max-h-52 divide-y divide-slate-100 overflow-y-auto">
            {connected.map(row => <li key={row.id} data-region-place-id={row.id} className="flex min-w-0 items-center gap-3 py-1">
              <input type="checkbox" aria-label={`${row.content.name} 분류 작업 선택`} checked={selectedIds.includes(row.id)} onChange={e => setSelection({ regionId, ids: e.target.checked ? [...selectedIds, row.id] : selectedIds.filter(id => id !== row.id) })}/>
              <button type="button" aria-pressed={row.id === placeId} className="min-h-11 min-w-0 break-words text-left text-sm font-medium text-violet-700 hover:underline" onClick={() => onSelectPlace(row.id)}>{row.content.name}</button>
              {placeCoordinateState(row.content) !== 'PRESENT' && <span className="ml-auto shrink-0 text-xs text-slate-500">좌표 없음/검토</span>}
            </li>)}
          </ul>
          {region && !connected.length && <p className="mt-2 text-sm text-slate-500">아직 연결된 장소가 없습니다.</p>}
          {region && <div className="mt-3 flex flex-wrap gap-2"><BulkLink kind="PLACE" ids={selectedIds}/></div>}
          {region && <details className="mt-2 text-sm">
            <summary className="min-h-11 cursor-pointer py-3 font-medium text-violet-700">기존 장소 연결</summary>
            <label className={fieldClass}>연결할 장소<select className={controlClass} value={connectPlace?.id ?? ''} onChange={e => setConnectId(e.target.value)}><option value="">장소 선택</option>{connectOptions.map(row => <option key={row.id} value={row.id}>{row.content.name}</option>)}</select></label>
            {connectPlace && <Link className="mt-2 inline-flex min-h-11 items-center text-violet-700 underline" to={placeEditorUrl(connectPlace.id)}>장소 편집에서 지역 분류 연결</Link>}
          </details>}
        </section>
      </DatasetCard>
    </div>

    {region && <DatasetCard className="p-5">
      <section aria-label="선택 지역 상세">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><p className="text-xs font-semibold text-violet-700">선택 지역</p><h2 className="mt-1 text-xl font-semibold text-slate-900">{region.content.name}</h2><p className="mt-1 break-all text-xs text-slate-500">{region.id}</p></div>
          <div className="flex flex-wrap gap-2"><UsageLink kind="REGION" id={region.id} version={region.version}/><DatasetButton onClick={() => onEditRegion(region.id)}>지역 정보 편집</DatasetButton></div>
        </div>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 xl:grid-cols-4">
          <div><dt className="text-slate-500">국가</dt><dd>{region.content.country || '미등록'}</dd></div>
          <div><dt className="text-slate-500">상위 지역</dt><dd>{parent?.content.name ?? (region.content.parentRegionId ? '확인 필요' : '없음')}</dd></div>
          <div><dt className="text-slate-500">검색 별칭</dt><dd className="break-words">{(region.content.aliases ?? []).join(', ') || '없음'}</dd></div>
          <div><dt className="text-slate-500">운영 경계</dt><dd>미등록</dd></div>
        </dl>
        <p className="mt-4 rounded-lg bg-violet-50 p-3 text-sm text-violet-900">지역은 장소를 분류하는 기준입니다. 등록된 경계가 없는 지역은 연결된 장소의 위치로 표시합니다.</p>
      </section>
    </DatasetCard>}
    {editor}
  </>;
}
