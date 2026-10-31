import { useState } from 'react';
import { useNavigate, useParams,useSearchParams } from 'react-router-dom';
import { ELEMENT_ACTION_TYPES } from '@tour/validation';
import { elementDefinition, useElementWorkspace } from '../../features/dataset/element-workspace';
import { DatasetButton, DatasetPageHeader, DatasetPageShell, datasetControlClass } from '../../features/dataset/ui';
import { DatasetElementDetailPanel } from './DatasetElementDetailPanel';
import { useCatalogElements } from '../../features/dataset/hooks';
import { ElementWorkspaceEditor } from './ElementWorkspaceEditor';
export function DatasetElementsPage() {
  const query = useElementWorkspace(), navigate = useNavigate(), { elementId:pathElementId } = useParams();
  const [params]=useSearchParams(),elementId=pathElementId??params.get('editor')??undefined;
  const [search, setSearch] = useState(''), [type, setType] = useState(''), [status, setStatus] = useState(''), [review, setReview] = useState(''), [nonce, setNonce] = useState(0);
  const [notice,setNotice]=useState('');
  const newForm = elementId === 'new', rows = query.data?.catalogElementWorkspace ?? [], source = rows.find(row => row.id === elementId) ?? null;
  if (elementId) {
    if (!newForm && !source) return <DatasetPageShell>
      <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-6">
        <h1 className="text-xl font-semibold">일정요소 조회</h1>
        <p role={query.error ? 'alert' : 'status'}>{query.loading ? '원본을 불러오는 중…' : query.error ? '원본을 불러오지 못했습니다.' : '선택한 원본을 찾을 수 없습니다.'}</p>
        <DatasetButton onClick={() => void query.refetch()}>다시 조회</DatasetButton>
        <DatasetButton onClick={() => navigate('/dataset/elements')}>목록으로</DatasetButton>
      </div>
    </DatasetPageShell>;
    if (source?.composition === 'SET') return <ExistingSet id={source.id} onBack={() => navigate('/dataset/elements')} />;
    return <DatasetPageShell>
      {notice&&<p role="status" className="mb-4 rounded-lg bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</p>}
      <ElementWorkspaceEditor key={`${elementId}:${nonce}`} source={source} onStatusChanged={()=>query.refetch()} onBack={() => {setNotice('');navigate('/dataset/elements');}} onSaved={async id => { await query.refetch(); setNotice('원본 초안을 저장했습니다. 기존 일정과 고객 문구는 유지됩니다.'); setNonce(n => n + 1); navigate(`/dataset/elements/${id}`); }} />
    </DatasetPageShell>;
  }
  const filtered = rows.filter(row => { const def = elementDefinition(row); return (!search.trim() || [row.content.name, row.code, row.id, row.content.customerText].join(' ').toLowerCase().includes(search.trim().toLowerCase())) && (!type || def?.type === type) && (!status || row.usageStatus === status) && (!review || row.classification === review); });
  return <DatasetPageShell>
    <div className="grid gap-5">
      <DatasetPageHeader breadcrumb="일정 데이터 관리 / 일정요소" title="일정요소" description="최소 행동의 기본값을 관리합니다. 원본을 바꿔도 기존 일정은 자동 변경하지 않습니다." actions={<DatasetButton variant="primary" onClick={() => navigate('/dataset/elements/new')}>+ 일정요소 등록</DatasetButton>} />
      <div className="flex flex-wrap items-center gap-3">
        <span className="rounded-lg bg-slate-900 px-5 py-3 text-sm text-white">원본 관리</span>
        <span className="text-sm text-slate-500">최신 원본 버전 · 이전 자료의 분류는 검토 후 저장</span>
      </div>
      <section aria-label="일정요소 검색" className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-2 xl:grid-cols-4">
        <label className="grid gap-2 text-sm text-slate-600">검색<input aria-label="일정요소 검색" className={datasetControlClass + ' !h-11 !w-full'} value={search} onChange={e => setSearch(e.target.value)} placeholder="요소명 · ID · 기본문구" />
        </label>
        <label className="grid gap-2 text-sm text-slate-600">요소 유형<select className={datasetControlClass + ' !h-11 !w-full'} value={type} onChange={e => setType(e.target.value)}>
          <option value="">전체 유형</option>{Object.entries(ELEMENT_ACTION_TYPES).map(([key, value]) =>
            <option key={key} value={key}>{value.label}</option>)}</select>
        </label>
        <label className="grid gap-2 text-sm text-slate-600">사용 상태<select className={datasetControlClass + ' !h-11 !w-full'} value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">전체 상태</option>
          <option value="ACTIVE">사용 중</option>
          <option value="INACTIVE">사용 안 함</option>
        </select>
        </label>
        <label className="grid gap-2 text-sm text-slate-600">분류 확인<select className={datasetControlClass + ' !h-11 !w-full'} value={review} onChange={e => setReview(e.target.value)}>
          <option value="">전체</option>
          <option value="REVIEW_REQUIRED">기존 분류 검토 필요</option>
          <option value="CONFIRMED">10유형 지정됨</option>
        </select>
        </label>
      </section>
      <section className="min-w-0 rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
          <h2 className="font-semibold">원본 목록 <span className="ml-2 text-sm font-normal text-slate-500">{filtered.length}건</span>
          </h2>
          <DatasetButton onClick={() => void query.refetch()}>새로고침</DatasetButton>
        </div>{query.loading && <p role="status" className="p-5 text-sm">원본을 불러오는 중…</p>}{query.error && <p role="alert" className="p-5 text-sm text-rose-700">목록을 불러오지 못했습니다. 다시 조회해주세요.</p>}<div className="overflow-x-auto">
          <table className="w-full min-w-[740px] text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>{['이름 / 버전', '구분', '유형 · 세부 행동', '고객 기본문구', '사용 상태', '설정 상태'].map(label =>
                <th className="px-5 py-4 font-medium" key={label}>{label}</th>)}</tr>
            </thead>
            <tbody>{filtered.map(row => {
const def = elementDefinition(row); return <tr key={row.id} className="border-t border-slate-100 align-top">
                <td className="px-5 py-4">
                  <button className="min-h-11 text-left font-semibold text-violet-700 hover:underline" onClick={() => navigate(`/dataset/elements/${row.id}`)}>{row.content.name}</button>
                  <p className="mt-1 text-xs text-slate-500">{row.code} · {row.currentVersionNumber ? `v${row.currentVersionNumber}` : '기준 버전 미기록'}</p>
                </td>
                <td className="px-5 py-5">{row.composition === 'SET' ? '세트' : '단일'}</td>
                <td className="px-5 py-5">{def ? <>
                  <p>{ELEMENT_ACTION_TYPES[def.type].label}</p>
                  <p className="mt-1 text-xs text-slate-500">{Object.entries(ELEMENT_ACTION_TYPES[def.type].actions).find(([key]) => key === def.action)?.[1]}</p>
                </> : <span className="text-amber-800">분류 검토 필요</span>}</td>
                <td className="max-w-xs break-words px-5 py-5">{row.content.customerText || '문구 없음'}</td>
                <td className="whitespace-nowrap px-5 py-5">{row.usageStatus === 'ACTIVE' ? '사용 중' : '사용 안 함'}</td>
                <td className="px-5 py-5 text-xs text-slate-500">{row.editable ? (row.draftCompleteness==='READY'?'사용 준비 완료':'초안 설정 중') : '기준 이관 필요'}</td>
              </tr>;
})}</tbody>
          </table>
        </div>{!query.loading && !query.error && !filtered.length && <p className="p-8 text-center text-sm text-slate-500">조건에 맞는 원본이 없습니다.</p>}</section>
    </div>
  </DatasetPageShell>;
}

function ExistingSet({ id, onBack }: { id: string; onBack: () => void }) {
  const query = useCatalogElements(), row = query.data?.catalogElements.find(element => element.id === id);
  return <DatasetPageShell>
    <DatasetButton onClick={onBack}>목록으로</DatasetButton>{row ? <DatasetElementDetailPanel element={row} elements={query.data!.catalogElements} onClose={onBack} /> : <p role="status">{query.error ? '세트 조회에 실패했습니다.' : '세트 구성 조회 중…'}</p>}</DatasetPageShell>;
}
