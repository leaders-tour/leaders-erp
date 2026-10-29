import { TelemetryGeometry, TelemetryReplay } from './TelemetryGeometry';
import { placeValues, type WorkspaceSource } from '../../features/dataset/place-workspace';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../features/auth/context';
import { usePlaceWorkspace } from '../../features/dataset/place-workspace-hooks';
import { useCatalogSourceIndex, useCatalogWorkspaceCommands } from '../../features/dataset/catalog-workspace-hooks';
import { useTelemetryWorkspace, useTelemetryPreview, useTelemetryImportPreview, useTelemetryHistory, useTelemetryEstimate, telemetryInstant, telemetryOptionalNumber } from '../../features/dataset/catalog-telemetry-hooks';
import { DatasetButton as Button, DatasetCard as Card, DatasetPageHeader, DatasetPageShell, DatasetTabs, datasetControlClass as baseControl } from '../../features/dataset/ui';
const control=baseControl+' w-full';
type Row = Record<string, any>;
const pretty = (v: unknown) => JSON.stringify(v, null, 2);
const target = (v: Row) => ({ id: v.id, expectedEvidence: v.latestEvidence, expectedDecision: v.latestDecision });
const minutes = (v: Row | null) => v ? `${v.min}–${v.max}분` : '미확인';
const tabs = [{ id: 'visits', label: '방문 판정' }, { id: 'segments', label: '이동·정차' }, { id: 'routes', label: '예상값' }, { id: 'import', label: '원천 가져오기' }, { id: 'policy', label: '판정 기준' }];
export function DatasetTelemetryWorkspacePage():JSX.Element{const{employee}=useAuth();return <TelemetryWorkspaceContent key={employee?.id??'unknown'}/>;}
function TelemetryWorkspaceContent(): JSX.Element {
    const { employee } = useAuth(), commands = useCatalogWorkspaceCommands(), places = usePlaceWorkspace(), routes = useCatalogSourceIndex('ROUTE');
    const [tab, setTab] = useState('visits'), [project, setProject] = useState(''), [from, setFrom] = useState(''), [to, setTo] = useState(''), [filters, setFilters] = useState<Row>({}), [zone, setZone] = useState('Asia/Ulaanbaatar');
    const workspace = useTelemetryWorkspace(filters), data = workspace.data?.catalogTelemetryWorkspace;
    const [selected, setSelected] = useState<string[]>([]), [detailId, setDetailId] = useState(''), [mapIds, setMapIds] = useState<string[]>([]), [policyVersion, setPolicyVersion] = useState(''), [comparison, setComparison] = useState<Row | null>(null), [retain, setRetain] = useState(false), [reason, setReason] = useState(''), [error, setError] = useState(''), [taskIds, setTaskIds] = useState<string[]>([]);
    const [readPreview, { loading: comparing }] = useTelemetryPreview(), [readImport] = useTelemetryImportPreview(), [readHistory] = useTelemetryHistory(), [readEstimate] = useTelemetryEstimate();
    const [history, setHistory] = useState<unknown>(null), [importText, setImportText] = useState(''), [importPreview, setImportPreview] = useState<Row | null>(null), [policyText, setPolicyText] = useState<Row | null>(null), [approved, setApproved] = useState(false), [inheritManual, setInheritManual] = useState(''), [estimate, setEstimate] = useState<Row | null>(null);
    const rows: Row[] = data?.occurrences ?? [], segments: Row[] = data?.segments ?? [], policies: Row[] = data?.policies ?? [], placeRows = places.data?.catalogPlaceWorkspace.places ?? [], routeRows = routes.data?.catalogSourceIndex ?? [];
    const detail = rows.find(r => r.id === detailId), version = Number(policyVersion || policies[0]?.version || 0), admin = employee?.role === 'ADMIN';
    const time = (n: number | null | undefined) => n == null ? '미확인' : new Intl.DateTimeFormat('ko-KR', { timeZone: zone, dateStyle: 'short', timeStyle: 'medium' }).format(n);
    async function act(fn: () => Promise<unknown>) { setError(''); try {
        await fn();
    }
    catch (e) {
        setError((e as Error).message);
    } }
    async function plan(op: string, payload: Row) { if (!reason.trim()) {
        setError('변경 사유를 입력해주세요.');
        return;
    } await commands.plan(op, { ...payload, reason }); }
    async function apply() { const receipt = await commands.apply(); if (receipt && ['SUCCEEDED', 'UNCHANGED', 'CONDITION_SKIPPED'].includes(receipt.status)) {
        const followup = (receipt.result as any)?.followupId;
        if (followup)
            setTaskIds(ids => [...new Set([...ids, followup])]);
        setComparison(null);
        setImportPreview(null);
        await workspace.refetch();
        await routes.refetch();
    } }
    const busy = commands.loading || comparing;
    return <DatasetPageShell><DatasetPageHeader breadcrumb="자료 / GPS 근거" title="방문·이동 검토" description="원시 기록과 판정, 확인한 정차를 나누어 검토합니다. 새 근거는 기존 수동값을 자동으로 덮어쓰지 않습니다." actions={<Link to="/dataset/places">장소 관리</Link>}/>
 <Card className="my-4 p-4"><p>원천 기기 ID·수신시각: 현재 지원 없음 · 실제 원천 API와 지도 길찾기: 미검증/미연동</p><p>기존 숫자는 검토용 초안입니다. 승인 전에는 변경 비교만 할 수 있습니다.</p></Card>
 <DatasetTabs items={tabs} activeId={tab} onChange={setTab}/>
 <Card className="my-4 grid gap-3 p-4 md:grid-cols-3"><label>프로젝트 ID<input className={control} value={project} onChange={e => setProject(e.target.value)}/></label><label>시작 시각 (시간대 포함)<input className={control} value={from} onChange={e => setFrom(e.target.value)} placeholder="2026-10-29T00:00:00+09:00"/></label><label>종료 시각 (시간대 포함)<input className={control} value={to} onChange={e => setTo(e.target.value)}/></label><Button onClick={() => void act(async () => { telemetryInstant(from); telemetryInstant(to); setFilters({ ...project ? { projectId: project } : {}, ...from ? { from } : {}, ...to ? { to } : {} }); setSelected([]); setComparison(null); })}>조회</Button><label>표시 시간대<select className={control} value={zone} onChange={e => setZone(e.target.value)}>{['Asia/Ulaanbaatar', 'Asia/Seoul', 'UTC'].map(v => <option key={v}>{v}</option>)}</select></label><Button onClick={() => void act(() => workspace.refetch())} disabled={workspace.loading}>새로고침</Button></Card>
 {workspace.loading && <p role="status">근거를 불러오는 중…</p>}{workspace.error && <p role="alert">{workspace.error.message} · 새로고침으로 재시도해주세요.</p>}{data?.hasMore && <p role="alert">500개를 넘었습니다. 프로젝트와 기간을 좁혀 조회해주세요.</p>}
 <Card className="my-4 p-4"><label>변경 사유<input aria-label="변경 사유" className={control} value={reason} onChange={e => setReason(e.target.value)}/></label>{(error || commands.message) && <p role={error ? 'alert' : 'status'}>{error || commands.message}</p>}{commands.preview && <div aria-busy={commands.loading}><p>검토한 작업: {commands.preview.operation}. 저장 직전에 근거와 버전을 다시 확인합니다.</p><details><summary>저장 범위와 값 보기</summary><pre className="max-h-60 overflow-auto">{pretty(commands.preview.payload)}</pre></details><Button disabled={busy} onClick={() => void act(apply)}>검토한 변경 저장</Button></div>}</Card>
 {tab === 'visits' && <>
 <Card className="my-4 flex flex-wrap items-end gap-3 p-4"><label>판정 기준<select className={control} value={version || ''} onChange={e => { setPolicyVersion(e.target.value); setComparison(null); }}><option value="">저장된 기준 없음</option>{policies.map(p => <option key={p.version} value={p.version}>v{p.version} · {p.status === 'APPROVED' ? '승인' : '검토용'}</option>)}</select></label><label><input type="checkbox" checked={retain} onChange={e => { setRetain(e.target.checked); setComparison(null); }}/>수동값을 유지하며 재분석</label><Button disabled={busy || !selected.length || !version} onClick={() => void act(async () => { const r = await readPreview({ variables: { input: { targets: rows.filter(r => selected.includes(r.id)).map(target), policyVersion: version, retainProtected: retain, ...(policyText ? { draftPolicy: policyText } : {}) } } }); if (r.error)
            throw r.error; setComparison(r.data.catalogTelemetryPreview); })}>선택 {selected.length}개 변경 비교</Button>{policyText && <p>현재 편집 초안을 비교합니다. 저장은 승인 기준 비교에서만 가능합니다.</p>}{admin && selected.length >= 2 && <div><label>병합 시 유지할 수동값<select className={control} value={inheritManual} onChange={e => setInheritManual(e.target.value)}><option value="">수동값 없음</option>{rows.filter(r => selected.includes(r.id) && Object.keys(r.decision?.manual ?? {}).length).map(r => <option key={r.id} value={r.id}>{r.id}</option>)}</select></label><p>대표 원천을 직접 선택하면 동일 물리적 방문으로 묶습니다. 이전 근거·판정은 보존됩니다.</p>{rows.filter(r => selected.includes(r.id)).flatMap(r => (r.evidence?.events ?? []).map((e: Row) => <Button key={`${r.id}:${e.source}:${e.eventId}`} onClick={() => void plan('GPS_MERGE', { ids: selected, expected: rows.filter(v => selected.includes(v.id)).map(target), groupKey: crypto.randomUUID(), inheritManualFrom: inheritManual || null, primary: { source: e.source, eventId: e.eventId } })}>대표 {e.eventId}로 병합 준비</Button>))}</div>}</Card>
 <Card className="my-4 overflow-x-auto p-4"><table className="w-full text-left text-sm"><thead><tr>{['분석 선택', '지도 표시', '방문 / 근거', '판정 / 상태', '시각', '상세'].map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead><tbody>{rows.map(r => <tr key={r.id} className="border-t"><td className="p-2"><input aria-label={`분석 선택 ${r.id}`} type="checkbox" checked={selected.includes(r.id)} onChange={e => { setSelected(v => e.target.checked ? [...v, r.id] : v.filter(id => id !== r.id)); setComparison(null); }}/></td><td><input aria-label={`지도 표시 ${r.id}`} type="checkbox" checked={mapIds.includes(r.id)} onChange={e => setMapIds(v => e.target.checked ? [...v, r.id] : v.filter(id => id !== r.id))}/></td><td>{r.projectId}<br />{r.id}<br />근거 {r.latestEvidence} · 판정 {r.latestDecision}</td><td>{r.decision?.place?.name ?? '장소 미확인'} · {r.decision?.status ?? '미판정'}<br />{r.needsReview ? '최신 근거 검토 필요' : '현재 근거 채택'}</td><td>{time(r.evidence?.events?.[0]?.startedAt)}<br />{time(r.evidence?.events?.[0]?.endedAt)}</td><td><Button onClick={() => { setDetailId(r.id); setHistory(null); }}>상세 열기</Button></td></tr>)}</tbody></table>{!rows.length && <p>조회 범위에 수집된 방문이 없습니다.</p>}</Card>
 <TelemetryGeometry rows={rows.filter(r => mapIds.includes(r.id))}/>
 {comparison && <Card className="my-4 p-4"><h2>변경 전후 비교</h2>{comparison.rows.map((r: Row) => <div key={r.id} className="border-b py-2"><p>{r.id} · {r.status} · 영향 구간 {r.impact?.length ?? 0}개</p><p>{r.before?.place?.name ?? '미연결'} → {r.after?.place?.name ?? '미연결'} · {r.before?.status ?? '미판정'} → {r.after?.status ?? r.message}</p><p>자동 판정 근거: {(r.after?.auto?.reasons ?? []).join(', ') || '개별 후보 확인'}</p></div>)}<p>{comparison.canApply ? '저장 후 파생 구간 처리는 별도로 실행합니다.' : '검토용 기준입니다. 저장할 수 없습니다.'}</p><Button disabled={!comparison.canApply || busy} onClick={() => void plan('GPS_APPLY', comparison.request)}>이 비교로 저장 준비</Button></Card>}
 {detail && <VisitEditor key={`${detail.id}:${detail.latestEvidence}:${detail.latestDecision}`} row={detail} version={version} placeRows={placeRows} plan={plan} time={time} admin={admin} history={history} readHistory={() => void act(async () => { const r = await readHistory({ variables: { input: { id: detail.id } } }); if (r.error)
            throw r.error; setHistory(r.data.catalogTelemetryHistory); })}/>}
 </>}
 {tab === 'segments' && <><TelemetryGeometry rows={segments.filter(s=>mapIds.includes(s.id)).map(s=>({id:s.id,evidence:{events:[{points:s.content.rawPath}]}}))}/>{segments.map(s=><div key={s.id}><label><input aria-label={`구간 지도 표시 ${s.id}`} type="checkbox" checked={mapIds.includes(s.id)} onChange={e=>setMapIds(ids=>e.target.checked?[...ids,s.id]:ids.filter(id=>id!==s.id))}/>이 구간 좌표 표시</label><SegmentEditor key={`${s.id}:${s.latestRevision}`} row={s} routeRows={routeRows} plan={plan}/></div>)}</>}
 {tab === 'segments' && !segments.length && <p>채택된 방문 사이에 생성된 구간이 없습니다. 방문 저장 후 파생 처리를 실행해주세요.</p>}
 {tab === 'routes' && <Card className="my-4 p-4"><h2>경로별 예상값</h2>{routeRows.map(r => <RouteProfile key={`${r.entityId}:${r.currentVersionNumber}`} row={r} plan={plan} inspect={() => void act(async () => { const response = await readEstimate({ variables: { routeId: r.entityId, filters } }); if (response.error)
        throw response.error; setEstimate(response.data.catalogTelemetryEstimate); })}/>)}{estimate && <div role="status"><p>{estimate.state} · 시간 표본 {estimate.timeCount ?? 0}개 / 거리 표본 {estimate.distanceCount ?? 0}개 / 선형 {estimate.lineCount??0}개</p><p>시간 {minutes(estimate.timeRange)} · 여유 포함 {minutes(estimate.plannedRange)} · 거리 {estimate.distanceKm ?? '미확인'}km</p><p>출처 {estimate.timeSource ?? estimate.source ?? estimate.reason} · 대표값 {estimate.representativeMinutes ?? '선택 안 함'} · 지도 예상 미연동</p><details><summary>포함 표본과 근거</summary><pre>{pretty(estimate)}</pre></details></div>}</Card>}
 {tab === 'import' && <Card className="my-4 grid gap-3 p-4"><h2>보존된 원천 자료 가져오기</h2><p>원본의 visits와 logs 배열을 그대로 입력합니다. 기기 ID와 전용 수신시각은 만들지 않습니다. 실제 외부 수집은 연결 검증 전까지 꺼져 있습니다.</p><label>원천 JSON<textarea rows={10} className={control} value={importText} onChange={e => { setImportText(e.target.value); setImportPreview(null); }}/></label><Button disabled={!admin || busy} onClick={() => void act(async () => { const source = JSON.parse(importText); const response = await readImport({ variables: { input: { source, context: { rootUseId: null, rootRevision: null, memberScope: null, resourceScope: null, vehicle: null, variant: null, grouping: 'SOURCE_EVENT', primary: null } } } }); if (response.error)
        throw response.error; setImportPreview(response.data.catalogTelemetryImportPreview); })}>가져오기 비교</Button>{importPreview && <><pre className="max-h-64 overflow-auto">{pretty(importPreview.rows)}</pre><Button onClick={() => void plan('GPS_IMPORT', importPreview.request)}>원시 근거 저장 준비</Button></>}</Card>}
 {tab === 'policy' && <Card className="my-4 grid gap-3 p-4"><h2>판정 기준 검토</h2><p>저장은 검토용 버전을 만듭니다. 기존 운영 판정과 별개입니다.</p><Button onClick={() => { setPolicyText(policies[0]?.content?.values ?? data?.defaultReviewDraft ?? {}); setApproved(false); }}>최신 값 또는 검토 초안 불러오기</Button><Button onClick={() => setPolicyText(null)}>비교용 초안 해제</Button>{policyText && Object.entries(policyText).map(([key, value]) => <label key={key}>{policyLabels[key] ?? key}{typeof value === 'boolean' ? <input className="ml-2" type="checkbox" checked={value} onChange={e => setPolicyText(v => ({ ...v, [key]: e.target.checked }))}/> : typeof value === 'number' || value == null ? <input className={control} type="number" min="0" value={value ?? ''} onChange={e => setPolicyText(v => ({ ...v, [key]: e.target.value === '' ? null : Number(e.target.value) }))}/> : <select className={control} value={value as string} onChange={e => setPolicyText(v => ({ ...v, [key]: e.target.value }))}>{(key === 'representative' ? ['NONE', 'MIDPOINT'] : ['REVIEW', 'PREFER_CHILD']).map(o => <option key={o}>{o}</option>)}</select>}</label>)}<Button disabled={!admin || !policyText || busy} onClick={() => void plan('GPS_POLICY_SAVE', { expectedVersion: policies[0]?.version ?? 0, values: policyText })}>검토용 기준 저장 준비</Button>{admin && policies[0]?.status === 'DRAFT' && <><label><input type="checkbox" checked={approved} onChange={e => setApproved(e.target.checked)}/>v{policies[0]!.version}의 수치와 누락값을 검토했고 승인하겠습니다.</label><Button disabled={!approved || busy} onClick={() => void plan('GPS_POLICY_APPROVE', { expectedVersion: policies[0]!.version, draftVersion: policies[0]!.version })}>승인 준비</Button></>}{policies.map(p => <p key={p.version}>v{p.version} · {p.status} · {p.createdAt}</p>)}</Card>}
 <Card className="my-4 p-4"><h2>파생 구간 처리</h2><p>방문 저장과 별도 단계입니다. 오류가 나도 채택한 방문과 수동값은 보존됩니다.</p>{taskIds.map(id => <p key={id}>요청 {id}</p>)}{(data?.followups ?? []).map((task: Row) => <div key={task.id}><p>{task.kind==='REBUILD_TELEMETRY'?'방문 간 구간 재계산':'장소·경로 변경 영향 확인'} · {task.status==='PENDING'?'대기':'현재 근거 재검토 필요'} · {task.id}</p><Button disabled={busy} onClick={() => void plan('GPS_FOLLOWUP', { taskId: task.id })}>이 작업 처리 준비</Button></div>)}{admin && !(data?.followups ?? []).length && <p>현재 대기 작업이 없습니다.</p>}</Card>
 </DatasetPageShell>;
}
const policyLabels: Record<string, string> = { requireDeviceIdentity: '기기 식별 필수', defaultRadiusM: '기본 반경(m)', maxGapMinutes: '기록 간격 한도(분)', maxSpeedKmh: '속도 한도(km/h)', maxAccuracyM: '정확도 오차 한도(m)', minSamples: '최소 GPS 개수', boundaryToleranceMinutes: '경계 근거 시간 여유(분)', maxRangeWidthMinutes: '시간 범위 폭 한도(분)', representative: '대표 시간 선택', allowMissingAccuracy: '정확도 없는 기록 허용', overlap: '장소 중첩 처리', recentWeight: '최근 기록 가중치', recentDays: '최근 기간(일)', stopRadiusM: '정차 후보 반경(m)', stopMinMinutes: '정차 후보 최소 시간(분)' };
type Plan = (op: string, payload: Row) => Promise<void>;
function VisitEditor({ row, version, placeRows, plan, time, admin, history, readHistory }: {
    row: Row;
    version: number;
    placeRows: Row[];
    plan: Plan;
    time: (n: number | null) => string;
    admin: boolean;
    history: unknown;
    readHistory: () => void;
}) {
    const [place, setPlace] = useState(row.decision?.placeId ?? ''), [arrival, setArrival] = useState(''), [departure, setDeparture] = useState(''), [timeError, setTimeError] = useState('');
    function decide(fields: Row, reset: string[] = []) { return plan('GPS_DECIDE', { ...target(row), policyVersion: version, fields, reset }); }
    return <Card className="my-4 grid gap-3 p-4"><h2>방문 상세 · {row.id}</h2><p>자동 후보 {(row.decision?.auto?.candidates ?? []).map((v: Row) => v.place?.name).join(', ') || '판정 후 확인'} · 원천 {(row.evidence?.events ?? []).length}개</p><label>확인한 장소<select className={control} value={place} onChange={e => setPlace(e.target.value)}><option value="">미연결</option>{placeRows.map(p => <option key={p.id} value={p.id}>{p.content.name}</option>)}</select></label><div className="flex flex-wrap gap-2"><Button disabled={!version} onClick={() => void decide({ placeId: place || null })}>장소 연결·해제 준비</Button><Button disabled={!version} onClick={() => void decide({ hold: true })}>보류 준비</Button><Button disabled={!version} onClick={() => void decide({}, ['placeId', 'arrival', 'departure', 'hold'])}>개별값 해제 준비</Button></div><label>확인 도착 시각 (시간대 포함)<input className={control} value={arrival} onChange={e => setArrival(e.target.value)}/></label><label>확인 출발 시각 (시간대 포함)<input className={control} value={departure} onChange={e => setDeparture(e.target.value)}/></label><Button disabled={!version || !arrival || !departure} onClick={() => { try {
        setTimeError('');
        const a = telemetryInstant(arrival)!, d = telemetryInstant(departure)!;
        if (a > d)
            throw Error('도착은 출발보다 늦을 수 없습니다.');
        void decide({ arrival: { min: a, max: a }, departure: { min: d, max: d } });
    }
    catch (e) {
        setTimeError((e as Error).message);
    } }}>확인 시각 저장 준비</Button>{timeError && <p role="alert">{timeError}</p>}<details><summary>수동값의 담당자·사유·근거 세대</summary><pre>{pretty(row.decision?.manual ?? {})}</pre></details>{(row.evidence?.events ?? []).map((e: Row) => <details key={`${e.source}:${e.eventId}`}><summary>{e.source} · {e.eventId} · {time(e.startedAt)} ~ {time(e.endedAt)}</summary><Button disabled={!admin} onClick={() => void plan('GPS_PRIMARY', { id: row.id, expectedEvidence: row.latestEvidence, source: e.source, eventId: e.eventId })}>이 원천을 대표로 선택 준비</Button><p>원천 생성 {e.sourceCreatedAt ?? '미확인'} / 원천 수신 {e.sourceReceivedAt ?? '미지원'} / 기기 {e.deviceId ?? '미지원'}</p><pre className="max-h-64 overflow-auto">{pretty(e)}</pre></details>)}<SamplePlaceEditor row={row} placeRows={placeRows} plan={plan}/><Button onClick={readHistory}>보존 이력 조회</Button>{history != null && <pre className="max-h-64 overflow-auto">{pretty(history)}</pre>}</Card>;
}
function SegmentEditor({ row, routeRows, plan }: {
    row: Row;
    routeRows: Row[];
    plan: Plan;
}) {
    const v = row.content, [route, setRoute] = useState(v.routeBinding?.routeId ?? ''), [error, setError] = useState(''), [movingMin, setMovingMin] = useState(''), [movingMax, setMovingMax] = useState(''), [distance, setDistance] = useState('');
    const edit = (fields: Row, reset: string[] = []) => plan('GPS_SEGMENT_EDIT', { segmentId: row.id, expectedRevision: row.latestRevision, fields, reset });
    return <Card className="my-4 grid gap-3 p-4"><h2>{v.from.placeId} → {v.to.placeId}</h2><p>실제 경과 {minutes(v.elapsed)} / 정차 분리 후 {minutes(v.moving)} / 거리 {v.distanceKm ?? '미확인'}km</p><p>{row.effectiveValid ? '현재 근거 유효' : '최신 근거 검토 필요'} · {row.classificationNeedsReview ? '경로 재분류 필요' : ''} · {v.stopReviewRequired ? '정차 검토 필요' : ''}</p><div className="flex flex-wrap gap-2"><Button onClick={() => void edit({ timeExcluded: !v.manual?.timeExcluded?.value })}>시간 표본 {v.manual?.timeExcluded?.value ? '포함' : '제외'} 준비</Button><Button onClick={() => void edit({ distanceExcluded: !v.manual?.distanceExcluded?.value })}>거리 표본 {v.manual?.distanceExcluded?.value ? '포함' : '제외'} 준비</Button><Button onClick={() => void edit({}, ['timeExcluded', 'distanceExcluded', 'lineExcluded', 'moving', 'elapsed', 'distanceKm'])}>관측 개별값 해제 준비</Button></div><label>확인 이동시간 최솟값(분)<input className={control} value={movingMin} onChange={e => setMovingMin(e.target.value)}/></label><label>확인 이동시간 최댓값(분)<input className={control} value={movingMax} onChange={e => setMovingMax(e.target.value)}/></label><Button onClick={() => { try {
        const min = telemetryOptionalNumber(movingMin), max = telemetryOptionalNumber(movingMax);
        if (min == null || max == null || min > max)
            throw Error('유효한 이동시간 범위를 입력해주세요.');
        setError('');
        void edit({ moving: { min, max } });
    }
    catch (e) {
        setError((e as Error).message);
    } }}>이동시간 수동 보완 준비</Button><label>확인 거리(km)<input className={control} value={distance} onChange={e => setDistance(e.target.value)}/></label><Button onClick={() => { try {
        const value = telemetryOptionalNumber(distance);
        if (value == null)
            throw Error('확인 거리를 입력해주세요.');
        setError('');
        void edit({ distanceKm: value });
    }
    catch (e) {
        setError((e as Error).message);
    } }}>거리 수동 보완 준비</Button><Button onClick={() => void edit({ lineExcluded: !v.manual?.lineExcluded?.value })}>선형 표본 {v.manual?.lineExcluded?.value ? '포함' : '제외'} 준비</Button>{error && <p role="alert">{error}</p>}<label>고정 경로<select className={control} value={route} onChange={e => setRoute(e.target.value)}><option value="">선택</option>{routeRows.map(r => <option key={r.entityId} value={r.entityId}>{r.content.name}</option>)}</select></label><Button disabled={!route} onClick={() => void plan('GPS_ROUTE_BIND', { segmentId: row.id, expectedRevision: row.latestRevision, routeId: route, expectedRouteVersion: routeRows.find(r => r.entityId === route)?.currentVersionNumber })}>조건·방향 확인 후 경로 분류 준비</Button><StopEditor row={row} plan={plan}/><TelemetryReplay chunks={v.replay??[]}/><details><summary>원시 경로·표시 경로·재생 구간</summary><p>표시 단순화 {v.displaySimplified ? '있음' : '없음'} · GPS 누락과 정차 후보는 확정 이동으로 바꾸지 않습니다.</p><pre className="max-h-64 overflow-auto">{pretty({ quality: v.quality, rawPath: v.rawPath, displayPath: v.displayPath, replay: v.replay, manual: v.manual })}</pre></details></Card>;
}
function RouteProfile({ row, plan, inspect }: {
    row: Row;
    plan: Plan;
    inspect: () => void;
}) {
    const p = row.content.telemetryProfile, [vehicle, setVehicle] = useState(p?.vehicle ?? ''), [variant, setVariant] = useState(p?.variant ?? ''), [basis, setBasis] = useState(p?.timeBasis ?? 'ELAPSED'), [mode, setMode] = useState(p?.mode ?? 'AUTO'), [manualTime, setTime] = useState(p?.manualTime == null ? '' : String(p.manualTime)), [manualDistance, setDistance] = useState(p?.manualDistance == null ? '' : String(p.manualDistance)), [buffer, setBuffer] = useState(String(p?.bufferMinutes ?? 0)), [reverse, setReverse] = useState(!!p?.allowReverse), [error, setError] = useState('');
    return <details className="my-3 border-b p-3"><summary>{row.content.name} · {row.content.fromPlaceId} → {row.content.toPlaceId}</summary><div className="grid gap-3 md:grid-cols-2"><label>차종<input className={control} value={vehicle} onChange={e => setVehicle(e.target.value)}/></label><label>경로 조건<input className={control} value={variant} onChange={e => setVariant(e.target.value)}/></label><label>시간 기준<select className={control} value={basis} onChange={e => setBasis(e.target.value)}><option value="ELAPSED">정차 포함 경과</option><option value="MOVING">확인 정차 분리 후 이동</option></select></label><label>계산 방식<select className={control} value={mode} onChange={e => setMode(e.target.value)}><option value="AUTO">자동 표본</option><option value="MANUAL">수동값</option></select></label>{[['수동 시간(분)', manualTime, setTime], ['수동 거리(km)', manualDistance, setDistance], ['여유(분)', buffer, setBuffer]].map(([label, value, setter]) => <label key={label as string}>{label as string}<input className={control} type="number" min="0" value={value as string} onChange={e => (setter as (s: string) => void)(e.target.value)}/></label>)}<label><input type="checkbox" checked={reverse} onChange={e => setReverse(e.target.checked)}/>정방향 표본이 없을 때 역방향 참고 허용</label><Button onClick={() => { try {
        setError('');
        void plan('GPS_ROUTE_PROFILE', { routeId: row.entityId, expectedVersion: row.currentVersionNumber, values: { vehicle: vehicle || null, variant: variant || null, timeBasis: basis, allowReverse: reverse, mode, manualTime: telemetryOptionalNumber(manualTime), manualDistance: telemetryOptionalNumber(manualDistance), bufferMinutes: telemetryOptionalNumber(buffer) ?? 0 } });
    }
    catch (e) {
        setError((e as Error).message);
    } }}>조건 저장 준비</Button><Button onClick={inspect}>현재 조건 예상값 조회</Button>{error && <p role="alert">{error}</p>}</div></details>;
}
function SamplePlaceEditor({ row, placeRows, plan }: {
    row: Row;
    placeRows: Row[];
    plan: Plan;
}) {
    const [place, setPlace] = useState(''), [name, setName] = useState(''), [pointId, setPoint] = useState(''), [mode, setMode] = useState('STAY'), [radius, setRadius] = useState(''), [stay, setStay] = useState(''), [error, setError] = useState('');
    const points: Row[] = (row.evidence?.events ?? []).flatMap((e: Row) => e.points ?? []).filter((p: Row) => p.lat != null && p.lng != null), current = placeRows.find(p => p.id === place), point = points.find(p => p.eventId === pointId);
    const safe = (fn: () => void) => { try {
        setError('');
        fn();
    }
    catch (e) {
        setError((e as Error).message);
    } };
    return <details><summary>실제 표본으로 장소 생성·좌표 보정 / 반경 기준</summary><p>근접 장소는 자동 병합하지 않습니다. 기존 장소를 선택하면 해당 장소만 보정하며, 빈 선택은 별도 장소를 만듭니다.</p><label>보정할 기존 장소<select className={control} value={place} onChange={e => setPlace(e.target.value)}><option value="">새 장소</option>{placeRows.map(p => <option key={p.id} value={p.id}>{p.content.name} · {p.content.latitude ?? '미확인'}, {p.content.longitude ?? '미확인'}</option>)}</select></label><label>새 장소명<input className={control} value={name} onChange={e => setName(e.target.value)}/></label><label>보존된 원시 좌표<select className={control} value={pointId} onChange={e => setPoint(e.target.value)}><option value="">표본 선택</option>{points.map((p, i) => <option key={`${p.eventId}:${i}`} value={p.eventId}>{p.eventId} · {p.lat}, {p.lng} · 오차 {p.accuracyM ?? '미확인'}m</option>)}</select></label>{point && <p>기존 {current?.content.latitude ?? '미확인'}, {current?.content.longitude ?? '미확인'} → 표본 {point.lat}, {point.lng}. 인접 관측은 재검토 대상이 됩니다.</p>}<Button disabled={!point || !current && !name.trim()} onClick={() => safe(() => { const values = { ...placeValues((current ?? null) as WorkspaceSource | null), ...(current ? {} : { name }), latitude: point!.lat, longitude: point!.lng }; void plan('GPS_SAMPLE_PLACE', { occurrenceId: row.id, expectedEvidence: row.latestEvidence, pointId, placeId: current?.id ?? null, expectedPlaceVersion: current?.version ?? null, values }); })}>표본 장소 저장 준비</Button><label>판정 방식<select className={control} value={mode} onChange={e => setMode(e.target.value)}><option value="STAY">체류</option><option value="PASS">통과</option></select></label><label>반경(m)<input className={control} value={radius} onChange={e => setRadius(e.target.value)}/></label><label>최소 체류(분)<input className={control} value={stay} onChange={e => setStay(e.target.value)} disabled={mode === 'PASS'}/></label><p>현재 반경 {current?.content.visitRadiusM ?? '미설정'}m → 초안 {radius || '미설정'}m. 저장 후 관련 방문의 재비교가 필요합니다.</p><Button disabled={!current} onClick={() => safe(() => { const radiusM = telemetryOptionalNumber(radius), minStayMinutes = mode === 'PASS' ? null : telemetryOptionalNumber(stay); if (radiusM == null || radiusM <= 0 || mode === 'STAY' && minStayMinutes == null)
        throw Error('반경과 최소 체류 기준을 확인해주세요.'); void plan('GPS_RULE_SAVE', { placeId: current!.id, expectedVersion: current!.version, mode, radiusM, minStayMinutes }); })}>장소 판정 기준 저장 준비</Button>{error && <p role="alert">{error}</p>}</details>;
}
function StopEditor({row,plan}:{row:Row;plan:Plan}){
 const [stops,setStops]=useState<Row[]>((row.content.stops??[]).map((s:Row)=>({...s,start:new Date(s.start).toISOString(),end:new Date(s.end).toISOString()}))),[error,setError]=useState('');
 const update=(index:number,field:string,value:unknown)=>setStops(rows=>rows.map((r,i)=>i===index?{...r,[field]:value}:r));
 return <details><summary>정차 근거와 분리 검토</summary><p>원래 경과시간은 유지합니다. 확인된 분리 대상의 합집합만 차감합니다. 미분류 정차는 차감하지 않습니다.</p>{(row.content.replay??[]).filter((c:Row)=>c.kind==='STOP_CANDIDATE').map((c:Row,i:number)=><Button key={i} onClick={()=>setStops(rows=>[...rows,{id:crypto.randomUUID(),start:new Date(c.start).toISOString(),end:new Date(c.end).toISOString(),reason:'UNCLASSIFIED',confirmed:false,separate:false,executionId:null}])}>정차 후보 {i+1} 검토에 추가</Button>)}{stops.map((s,index)=><fieldset key={s.id} className="my-3 grid gap-2 rounded-xl border p-3 md:grid-cols-2"><legend>정차 {index+1}</legend><label>시작(시간대 포함)<input className={control} value={s.start} onChange={e=>update(index,'start',e.target.value)}/></label><label>종료(시간대 포함)<input className={control} value={s.end} onChange={e=>update(index,'end',e.target.value)}/></label><label>사유<select className={control} value={s.reason} onChange={e=>update(index,'reason',e.target.value)}>{Object.entries({UNCLASSIFIED:'미분류',MEAL:'식사',SIGHTSEEING:'관광',FUEL:'주유',TRAFFIC:'교통 정체',OTHER:'기타'}).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><label>연결된 실제 일정 실행 ID(선택)<input className={control} value={s.executionId??''} onChange={e=>update(index,'executionId',e.target.value||null)}/></label><label><input type="checkbox" checked={s.confirmed} onChange={e=>update(index,'confirmed',e.target.checked)}/>사유와 구간을 확인함</label><label><input type="checkbox" checked={s.separate} onChange={e=>update(index,'separate',e.target.checked)}/>별도 일정으로 분리해 이동시간에서 차감</label><Button onClick={()=>setStops(rows=>rows.filter((_,i)=>i!==index))}>이 정차 제거</Button></fieldset>)}<Button onClick={()=>{try{setError('');const values=stops.map(s=>{const start=telemetryInstant(s.start),end=telemetryInstant(s.end);if(start==null||end==null||end<=start)throw Error('정차 시작·종료 시각을 확인해주세요.');if(s.separate&&(!s.confirmed||s.reason==='UNCLASSIFIED'))throw Error('사유와 구간이 확인된 정차만 분리해주세요.');return{...s,start,end};});void plan('GPS_STOPS_SAVE',{segmentId:row.id,expectedRevision:row.latestRevision,stops:values});}catch(e){setError((e as Error).message);}}}>정차 확인 저장 준비</Button>{error&&<p role="alert">{error}</p>}</details>;
}
