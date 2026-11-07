import {FieldJobReview,useFieldJob} from '../../features/dataset/FieldJobReview';
import {usePlaceWorkspace} from '../../features/dataset/place-workspace-hooks';
import {useAuth} from '../../features/auth/context';
import { Input, Table, Td, Th } from '@tour/ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAccommodations } from '../../features/accommodation/hooks';
import {
  useCatalogPlaces,
  useCatalogRegions,
  type CatalogPlaceRow,
} from '../../features/dataset/hooks';
import {
  DatasetPageFooter,
  CATALOG_PLACE_TYPES,
  PLACE_TYPE_LABEL,
  VISIT_JUDGMENT_TYPE_LABEL,
  canLinkAccommodation,
  nearbyPlaceKind,
  type CatalogPlaceType,
} from '../../features/dataset/labels';
import { looksLikeAdminName, nearbyGooglePlaceNames } from '../../features/dataset/google-place-name';
import {
  blockedImportRows,
  buildPlaceCreateInput,
  findNearbyLodgingAccommodation,
  haversineMeters,
  pickNameFromGeocodeResults,
  suggestImportRow,
  toImportRow,
  type ProjectVisitImportRow,
} from '../../features/dataset/project-visit-import';
import { datasetTheme } from '../../features/dataset/theme';
import {
  DatasetButton,
  DatasetCard,
  DatasetField,
  DatasetFilterBar,
  DatasetPageHeader,
  DatasetPageShell,
  datasetControlClass,
} from '../../features/dataset/ui';
import { formatUlaanbaatarProjectDate } from '../../features/guide/guide-location-map-utils';
import {
  useGuideLiveLocations,
  useGuidePlaceVisits,
  useLeaderstepsActiveProjects,
  type GuideLiveLocationRow,
} from '../../features/guide/hooks';
import {
  DatasetProjectVisitImportMap,
  type ImportMapCatalogPin,
  type ImportMapVisitPin,
} from './DatasetProjectVisitImportMap';

const PLACE_TYPES = CATALOG_PLACE_TYPES;
const EMPTY_LIVE_LOCATIONS: GuideLiveLocationRow[] = [];
const EMPTY_CATALOG_PLACES: CatalogPlaceRow[] = [];

const VISIT_TIME_FORMATTER = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Ulaanbaatar',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function formatVisitTime(iso: string): string {
  return VISIT_TIME_FORMATTER.format(new Date(iso));
}

function formatDistance(meters: number | null): string {
  if (meters == null) return '';
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)}km`;
  return `${meters}m`;
}

function compactSelectClass() {
  return `${datasetControlClass} h-8 min-w-[8rem] px-2 text-xs`;
}

export function DatasetProjectVisitImportPage(): JSX.Element {
  const [searchParams, setSearchParams] = useSearchParams();
  const projectIdFromUrl = searchParams.get('projectId') ?? '';
  const [projectQuery, setProjectQuery] = useState('');
  const [projectId, setProjectId] = useState(projectIdFromUrl);
  const [rows, setRows] = useState<ProjectVisitImportRow[]>([]);
  const [tableOpen, setTableOpen] = useState(true);
  const [selectedVisitId, setSelectedVisitId] = useState<string | null>(null);
  const [mapFocusNonce, setMapFocusNonce] = useState(0);
  const [geocodedIds, setGeocodedIds] = useState<Set<string>>(new Set());
  const fieldJob=useFieldJob(),placeHeads=usePlaceWorkspace(),admin=useAuth().employee?.role==='ADMIN';
  const applying=fieldJob.busy;

  const projectsQuery = useLeaderstepsActiveProjects(undefined, { all: true });
  const placesQuery = useCatalogPlaces();
  const regionsQuery = useCatalogRegions();
  const { accommodations } = useAccommodations({});
  const visitsQuery = useGuidePlaceVisits({ projectId: projectId || undefined });
  const locationsQuery = useGuideLiveLocations({
    projectId: projectId || undefined,
    skip: !projectId,
    pollInterval: 0,
  });

  const places = placesQuery.data?.catalogPlaces ?? EMPTY_CATALOG_PLACES;
  const visits = visitsQuery.placeVisits;
  const projects = projectsQuery.projects;
  const liveLocations = locationsQuery.locations.length > 0 ? locationsQuery.locations : EMPTY_LIVE_LOCATIONS;
  const pathPointCount = liveLocations.reduce((sum, location) => sum + location.path.length, 0);
  const visitPinKey = rows
    .map((row) => `${row.visitId}:${row.latitude}:${row.longitude}:${Number(row.enabled)}`)
    .join('|');
  const visitPinsCache = useRef<{ key: string; pins: ImportMapVisitPin[] }>({ key: '', pins: [] });
  if (visitPinsCache.current.key !== visitPinKey) {
    visitPinsCache.current = {
      key: visitPinKey,
      pins: rows.map((row) => ({
        visitId: row.visitId,
        latitude: row.latitude,
        longitude: row.longitude,
        enabled: row.enabled,
        position: { lat: row.latitude, lng: row.longitude },
      })),
    };
  }
  const visitPins = visitPinsCache.current.pins;
  const catalogPins = useMemo<ImportMapCatalogPin[]>(
    () =>
      places
        .filter((place) => place.latitude != null && place.longitude != null)
        .map((place) => ({
          id: place.id,
          name: place.name,
          code: place.code,
          latitude: place.latitude as number,
          longitude: place.longitude as number,
          position: { lat: place.latitude as number, lng: place.longitude as number },
        })),
    [places],
  );

  const filteredProjects = useMemo(() => {
    const keyword = projectQuery.trim().toLowerCase();
    const list = [...projects].sort((left, right) => left.name.localeCompare(right.name, 'ko'));
    if (!keyword) return list;
    return list.filter((project) => project.name.toLowerCase().includes(keyword));
  }, [projectQuery, projects]);

  const selectedProject = projects.find((project) => project.id === projectId) ?? null;
  const visitKey = visits.map((visit) => visit.id).join('|');
  const catalogRegions = regionsQuery.data?.catalogRegions;
  const catalogRef = useRef({ visits, places, catalogRegions: catalogRegions ?? [] });
  catalogRef.current = { visits, places, catalogRegions: catalogRegions ?? [] };

  const areaPlaces = useMemo(
    () => places.filter((place) => place.placeType === 'AREA'),
    [places],
  );

  useEffect(() => {
    const next = searchParams.get('projectId') ?? '';
    setProjectId((current) => (current === next ? current : next));
  }, [searchParams]);

  useEffect(() => {
    setRows([]);
    setSelectedVisitId(null);
    setMapFocusNonce(0);
    setGeocodedIds(new Set());
  }, [projectId]);

  useEffect(() => {
    if (!projectId || visitsQuery.loading || placesQuery.loading) return;
    const { visits: currentVisits, places: currentPlaces, catalogRegions: currentRegions } = catalogRef.current;
    const nextRows = [...currentVisits]
      .sort((left, right) => left.startedAt.localeCompare(right.startedAt))
      .map((visit) => toImportRow(suggestImportRow(visit, currentPlaces, currentRegions)));
    setRows(nextRows);
    setSelectedVisitId((current) => current ?? nextRows[0]?.visitId ?? null);
    setGeocodedIds(new Set());
  }, [catalogRegions, placesQuery.loading, projectId, visitKey, visitsQuery.loading]);

  useEffect(() => {
    if (typeof google === 'undefined') return;
    const targets = rows.filter((row) => {
      if (geocodedIds.has(row.visitId)) return false;
      const name = row.name.trim();
      return !name || looksLikeAdminName(name);
    });
    if (targets.length === 0) return;
    let cancelled = false;
    const geocoder = typeof google.maps?.Geocoder === 'function' ? new google.maps.Geocoder() : null;

    void (async () => {
      for (const row of targets) {
        if (cancelled) return;
        const nearby = await nearbyGooglePlaceNames({
          lat: row.latitude,
          lng: row.longitude,
          kind: nearbyPlaceKind(row.placeType),
        });
        const placeName = nearby.ok ? nearby.places[0]?.name ?? null : null;
        let country: string | null = null;
        if (!row.country && geocoder) {
          country = await new Promise((resolve) => {
            geocoder.geocode({ location: { lat: row.latitude, lng: row.longitude } }, (results, status) => {
              if (status !== 'OK' || !results?.length) {
                resolve(null);
                return;
              }
              resolve(pickNameFromGeocodeResults(results).country);
            });
          });
        }
        if (cancelled) return;
        setGeocodedIds((current) => {
          const next = new Set(current);
          next.add(row.visitId);
          return next;
        });
        if (!placeName && !country) continue;
        setRows((current) =>
          current.map((item) => {
            if (item.visitId !== row.visitId) return item;
            const currentName = item.name.trim();
            const replaceName = !currentName || looksLikeAdminName(currentName);
            return {
              ...item,
              name: replaceName && placeName ? placeName : item.name,
              country: item.country || country,
            };
          }),
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [geocodedIds, rows]);

  const updateRow = (visitId: string, patch: Partial<ProjectVisitImportRow>) => {
    setRows((current) => current.map((row) => (row.visitId === visitId ? { ...row, ...patch } : row)));
  };

  const changePlaceType = (row: ProjectVisitImportRow, placeType: CatalogPlaceType) => {
    const lodging = canLinkAccommodation(placeType)
      ? findNearbyLodgingAccommodation(row.latitude, row.longitude, places)
      : null;
    updateRow(row.visitId, {
      placeType,
      otherTypeLabel: placeType === 'OTHER' ? row.otherTypeLabel : null,
      parentPlaceId: placeType === 'AREA' ? null : row.parentPlaceId,
      accommodationId: lodging?.place.accommodationId ?? null,
      accommodationDistanceM: lodging ? Math.round(lodging.distanceM) : null,
    });
  };

  const nearbyPlaceOptions = (row: ProjectVisitImportRow) =>
    places
      .filter(
        (place): place is CatalogPlaceRow & { latitude: number; longitude: number } =>
          place.placeType !== 'AREA' && place.latitude != null && place.longitude != null,
      )
      .map((place) => ({
        ...place,
        distanceM: Math.round(haversineMeters({ latitude: row.latitude, longitude: row.longitude }, place)),
      }))
      .sort((left, right) => left.distanceM - right.distanceM)
      .slice(0, 30);

  const parentOptions = (row: ProjectVisitImportRow) =>
    areaPlaces
      .filter(
        (place): place is CatalogPlaceRow & { latitude: number; longitude: number } =>
          place.latitude != null && place.longitude != null,
      )
      .map((place) => ({
        ...place,
        distanceM: Math.round(haversineMeters({ latitude: row.latitude, longitude: row.longitude }, place)),
      }))
      .sort((left, right) => left.distanceM - right.distanceM);

  const enabledCount = rows.filter((row) => row.enabled).length;
  const blocked = blockedImportRows(rows);
  const canApply = admin && !placeHeads.loading && Boolean(projectId) && enabledCount > 0 && blocked.length === 0 && !applying;

  const selectProject = (nextId: string) => {
    setProjectId(nextId);
    const next = new URLSearchParams(searchParams);
    if (nextId) next.set('projectId', nextId);
    else next.delete('projectId');
    setSearchParams(next, { replace: true });
  };

  const fieldInput={family:'VISIT',projectId:projectId||null,reason:'프로젝트 방문에서 선택한 장소·인접 경로 등록',rows:rows.filter(row=>row.enabled).map(row=>{
    const placeId=row.reuseEnabled?row.reusePlaceId||null:null,head=placeHeads.data?.catalogPlaceWorkspace.places.find(p=>p.id===placeId);
    return {sourceKey:row.visitId,name:head?.content.name??row.name.trim(),startedAt:Number.isFinite(Date.parse(row.startedAt))?new Date(row.startedAt).toISOString():row.startedAt,placeId,version:head?.version??null,reuse:!!placeId,values:placeId?{}:buildPlaceCreateInput(row)};
  })};
  const handleApply=()=>canApply?fieldJob.prepare(fieldInput):Promise.resolve();
  const refresh=()=>{void Promise.all([placesQuery.refetch(),placeHeads.refetch()]);};

  return (
    <DatasetPageShell>
      <section className="grid gap-5">
        <DatasetPageHeader
          breadcrumb="일정 데이터 관리 / 장소 · 지역 · 경로 / 프로젝트 일괄 등록"
          title="프로젝트 방문으로 장소·경로 등록"
          description="한 프로젝트의 방문 핀을 보고 넣을 것만 켠 뒤, 장소와 경로를 한 번에 등록합니다. 근처 기존 장소는 재사용하고 숙소·목적지는 새로 만들지 않습니다."
          actions={
            <>
              <Link className={`inline-flex h-10 items-center rounded-xl px-4 text-sm font-medium ${datasetTheme.outline}`} to="/dataset/places">
                목록으로
              </Link>
              <DatasetButton type="button" variant="primary" disabled={!canApply} onClick={() => void handleApply()}>
                {applying ? '처리 중…' : `선택 비교 · 장소 ${enabledCount}`}
              </DatasetButton>
            </>
          }
        />

        <DatasetFilterBar>
          <div className="grid gap-3 md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
            <DatasetField label="프로젝트 검색">
              <Input
                className={datasetControlClass}
                value={projectQuery}
                onChange={(event) => setProjectQuery(event.target.value)}
                placeholder="정여진, 젊몽 12기…"
              />
            </DatasetField>
            <DatasetField label="프로젝트">
              <select
                className={datasetControlClass}
                value={projectId}
                onChange={(event) => selectProject(event.target.value)}
              >
                <option value="">프로젝트를 선택하세요</option>
                {filteredProjects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name} · {formatUlaanbaatarProjectDate(project.startedAt)} ~{' '}
                    {formatUlaanbaatarProjectDate(project.endedAt ?? project.scheduledEndedAt)}
                  </option>
                ))}
              </select>
            </DatasetField>
          </div>
          {projectsQuery.errorMessage ? (
            <p className="text-xs text-rose-600">{projectsQuery.errorMessage}</p>
          ) : (
            <p className="text-xs text-[#8B83B8]">
              {selectedProject
                ? `${selectedProject.name} · 방문 ${visitsQuery.loading ? '불러오는 중' : `${visits.length}개`} · 켤 핀 ${enabledCount}개`
                : '프로젝트를 고르면 그 여정의 방문이 지도와 테이블에 나타납니다.'}
            </p>
          )}
        </DatasetFilterBar>

        {!admin&&<p className="text-sm text-slate-600">등록은 관리자 권한이 필요합니다.</p>}
        <FieldJobReview job={fieldJob} input={fieldInput} onSaved={refresh}/>

        <DatasetCard>
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <h2 className="text-sm font-semibold text-slate-900">지도</h2>
            <p className="text-xs text-[#8B83B8]">
              주황=포함 · 회색=제외 · 흰 점=기존 장소 · 선=이동 경로
              {locationsQuery.loading ? ' · 경로 불러오는 중' : ''}
              {locationsQuery.errorMessage ? ' · 경로를 불러오지 못했습니다' : ''}
              {!locationsQuery.loading && !locationsQuery.errorMessage && pathPointCount > 0
                ? ` · ${pathPointCount.toLocaleString('ko-KR')}포인트`
                : ''}
            </p>
          </div>
          <div className="h-[360px] xl:h-[480px]">
            <DatasetProjectVisitImportMap
              visitPins={visitPins}
              catalogPins={catalogPins}
              locations={liveLocations}
              selectedVisitId={selectedVisitId}
              focusNonce={mapFocusNonce}
              onSelectVisit={setSelectedVisitId}
            />
          </div>
        </DatasetCard>

        <DatasetCard>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">방문 목록</h2>
              <p className="mt-1 text-xs text-[#8B83B8]">
                {visitsQuery.loading
                  ? '방문을 불러오는 중…'
                  : visitsQuery.errorMessage
                    ? visitsQuery.errorMessage
                    : `방문 ${rows.length}개 · 포함 ${enabledCount}개 · 이름 필요 ${blocked.length}개`}
              </p>
            </div>
            <DatasetButton type="button" variant="outline" onClick={() => setTableOpen((value) => !value)}>
              {tableOpen ? '테이블 숨기기' : '테이블 보기'}
            </DatasetButton>
          </div>
          {tableOpen ? (
            <div className="overflow-auto">
              <Table>
                <thead>
                  <tr>
                    <Th>포함</Th>
                    <Th>시각</Th>
                    <Th>이름</Th>
                    <Th>유형</Th>
                    <Th>상위</Th>
                    <Th>숙소</Th>
                    <Th>판정</Th>
                    <Th>재사용</Th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr>
                      <Td colSpan={8}>
                        <p className="py-6 text-sm text-slate-500">
                          {!projectId
                            ? '프로젝트를 먼저 선택하세요.'
                            : visitsQuery.loading
                              ? '방문을 불러오는 중…'
                              : visitsQuery.errorMessage
                                ? visitsQuery.errorMessage
                                : '이 프로젝트에는 방문이 없습니다.'}
                        </p>
                      </Td>
                    </tr>
                  ) : (
                    rows.map((row) => {
                      const selected = row.visitId === selectedVisitId;
                      return (
                        <tr
                          key={row.visitId}
                          className={`cursor-pointer ${selected ? 'bg-[#F8F6FF]' : 'hover:bg-slate-50'}`}
                          onClick={() => {
                            setSelectedVisitId(row.visitId);
                            setMapFocusNonce((value) => value + 1);
                          }}
                        >
                          <Td>
                            <input
                              type="checkbox"
                              className={datasetTheme.checkbox}
                              checked={row.enabled}
                              onChange={(event) => updateRow(row.visitId, { enabled: event.target.checked })}
                              aria-label={`${formatVisitTime(row.startedAt)} 포함`}
                            />
                          </Td>
                          <Td>
                            <span className="whitespace-nowrap text-xs text-slate-600">{formatVisitTime(row.startedAt)}</span>
                          </Td>
                          <Td>
                            <Input
                              className={`${datasetControlClass} h-8 min-w-[9rem] px-2 text-xs`}
                              value={row.name}
                              onChange={(event) => updateRow(row.visitId, { name: event.target.value })}
                            />
                          </Td>
                          <Td>
                            <div className="grid gap-1">
                              <select
                                className={compactSelectClass()}
                                value={row.placeType}
                                onChange={(event) => changePlaceType(row, event.target.value as CatalogPlaceType)}
                              >
                                {PLACE_TYPES.filter((type) => type !== 'AREA').map((type) => (
                                  <option key={type} value={type}>
                                    {PLACE_TYPE_LABEL[type]}
                                  </option>
                                ))}
                              </select>
                              {row.placeType === 'OTHER' ? (
                                <Input
                                  className={`${datasetControlClass} h-8 min-w-[7rem] px-2 text-xs`}
                                  value={row.otherTypeLabel ?? ''}
                                  onChange={(event) => updateRow(row.visitId, { otherTypeLabel: event.target.value })}
                                  placeholder="유형 이름"
                                />
                              ) : null}
                            </div>
                          </Td>
                          <Td>
                            <select
                              className={compactSelectClass()}
                              value={row.parentPlaceId ?? ''}
                              onChange={(event) => {
                                const parent = areaPlaces.find((place) => place.id === event.target.value) ?? null;
                                updateRow(row.visitId, {
                                  parentPlaceId: event.target.value || null,
                                  parentDistanceM: parent?.latitude != null && parent.longitude != null
                                    ? Math.round(
                                        haversineMeters(
                                          { latitude: row.latitude, longitude: row.longitude },
                                          { latitude: parent.latitude, longitude: parent.longitude },
                                        ),
                                      )
                                    : null,
                                  country: parent?.country || row.country,
                                  regionId: parent?.regionId ?? row.regionId,
                                });
                              }}
                            >
                              <option value="">없음</option>
                              {parentOptions(row).map((place) => (
                                <option key={place.id} value={place.id}>
                                  {place.name} · {formatDistance(place.distanceM)}
                                </option>
                              ))}
                            </select>
                          </Td>
                          <Td>
                            {canLinkAccommodation(row.placeType) ? (
                              <select
                                className={compactSelectClass()}
                                value={row.accommodationId ?? ''}
                                onChange={(event) =>
                                  updateRow(row.visitId, { accommodationId: event.target.value || null })
                                }
                              >
                                <option value="">없음</option>
                                {accommodations.map((item) => (
                                  <option key={item.id} value={item.id}>
                                    {item.name}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </Td>
                          <Td>
                            <span className="whitespace-nowrap text-xs text-slate-500">
                              {VISIT_JUDGMENT_TYPE_LABEL[row.visitJudgmentType]} · {row.visitRadiusM}m
                              {row.visitMinStayMinutes != null ? ` · ${row.visitMinStayMinutes}분` : ''}
                            </span>
                          </Td>
                          <Td>
                            <select
                              className={compactSelectClass()}
                              value={row.reuseEnabled && row.reusePlaceId ? row.reusePlaceId : ''}
                              onChange={(event) => {
                                const nextId = event.target.value;
                                if (!nextId) {
                                  updateRow(row.visitId, {
                                    reuseEnabled: false,
                                    reusePlaceId: null,
                                    reusePlaceName: null,
                                    reuseDistanceM: null,
                                  });
                                  return;
                                }
                                const match = nearbyPlaceOptions(row).find((place) => place.id === nextId);
                                updateRow(row.visitId, {
                                  reuseEnabled: true,
                                  reusePlaceId: nextId,
                                  reusePlaceName: match?.name ?? null,
                                  reuseDistanceM: match?.distanceM ?? null,
                                  name: row.name.trim() || match?.name || row.name,
                                });
                              }}
                            >
                              <option value="">새로 등록</option>
                              {nearbyPlaceOptions(row).map((place) => (
                                <option key={place.id} value={place.id}>
                                  {place.name} · {formatDistance(place.distanceM)}
                                </option>
                              ))}
                            </select>
                          </Td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </Table>
            </div>
          ) : null}
        </DatasetCard>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <DatasetButton type="button" variant="primary" disabled={!canApply} onClick={() => void handleApply()}>
            {applying ? '처리 중…' : `선택 비교 · 장소 ${enabledCount}`}
          </DatasetButton>
        </div>

        <DatasetPageFooter screenId="T01-09 · 프로젝트 방문 일괄 등록" />
      </section>
    </DatasetPageShell>
  );
}
