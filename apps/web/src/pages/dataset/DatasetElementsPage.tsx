import { useState } from 'react';
import { useNavigate, useParams,useSearchParams } from 'react-router-dom';
import { ElementListView } from './ElementListView';
import { useElementWorkspace } from '../../features/dataset/element-workspace';
import { DatasetButton, DatasetPageShell } from '../../features/dataset/ui';
import { DatasetElementDetailPanel } from './DatasetElementDetailPanel';
import { useCatalogElements } from '../../features/dataset/hooks';
import { ElementWorkspaceEditor } from './ElementWorkspaceEditor';
export function DatasetElementsPage() {
  const query = useElementWorkspace(), navigate = useNavigate(), { elementId:pathElementId } = useParams();
  const [params]=useSearchParams(),elementId=pathElementId??params.get('editor')??undefined;
  const [nonce, setNonce] = useState(0);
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
  return <DatasetPageShell><ElementListView rows={rows} loading={query.loading} error={!!query.error} refetch={()=>query.refetch()}/></DatasetPageShell>;
}

function ExistingSet({ id, onBack }: { id: string; onBack: () => void }) {
  const query = useCatalogElements(), row = query.data?.catalogElements.find(element => element.id === id);
  return <DatasetPageShell>
    <DatasetButton onClick={onBack}>목록으로</DatasetButton>{row ? <DatasetElementDetailPanel element={row} elements={query.data!.catalogElements} onClose={onBack} /> : <p role="status">{query.error ? '세트 조회에 실패했습니다.' : '세트 구성 조회 중…'}</p>}</DatasetPageShell>;
}
