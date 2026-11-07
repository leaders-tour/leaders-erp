import {ElementPerformancePage} from './ElementPerformancePage';
import {LegacyElementReview} from './LegacyElementReview';
import {elementTrail,parentElementPath,elementBlockReturn} from '../../features/dataset/element-navigation';
import {PhraseRulesEditor} from './PhraseRulesEditor';
import {Link} from 'react-router-dom';
import { useState } from 'react';
import { useNavigate, useParams,useSearchParams } from 'react-router-dom';
import { ElementListView } from './ElementListView';
import { useElementWorkspace } from '../../features/dataset/element-workspace';
import { DatasetButton, DatasetPageShell } from '../../features/dataset/ui';
import { CustomerDisplayEditor } from './CustomerDisplayEditor';
import { ElementSetEditor } from './ElementSetEditor';
import { ElementWorkspaceEditor } from './ElementWorkspaceEditor';
export function DatasetElementsPage() {
  const query = useElementWorkspace(), navigate = useNavigate(), { elementId:pathElementId } = useParams();
  const [params]=useSearchParams(),elementId=pathElementId??params.get('editor')??undefined;
  const [nonce, setNonce] = useState(0);
  const [notice,setNotice]=useState('');
  const newForm = elementId === 'new'||elementId==='new-set', rows = query.data?.catalogElementWorkspace ?? [], source = rows.find(row => row.id === elementId) ?? null;
  if (elementId) {
    if (!newForm && !source) return <DatasetPageShell>
      <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-6">
        <h1 className="text-xl font-semibold">일정요소 조회</h1>
        <p role={query.error ? 'alert' : 'status'}>{query.loading ? '원본을 불러오는 중…' : query.error ? '원본을 불러오지 못했습니다.' : '선택한 원본을 찾을 수 없습니다.'}</p>
        <DatasetButton onClick={() => void query.refetch()}>다시 조회</DatasetButton>
        <DatasetButton onClick={() => navigate('/dataset/elements')}>목록으로</DatasetButton>
      </div>
    </DatasetPageShell>;
    const back=()=>{setNotice('');navigate(parentElementPath(params));};
    const metricsParams=new URLSearchParams(params);
    metricsParams.set('view','performance');
    const metricsHref=`/dataset/elements/${elementId}?${metricsParams}`;
    const metricsLink=source&&<Link className="mb-3 inline-flex min-h-11 items-center rounded-lg border border-violet-200 bg-white px-4 text-sm font-semibold text-violet-700 hover:bg-violet-50" to={metricsHref}>실측·지표</Link>;
    if(source&&params.get('view')==='performance')return <DatasetPageShell>
      <ElementPerformancePage key={source.id} source={source} onBack={()=>{
        const next=new URLSearchParams(params);next.delete('view');
        navigate(`/dataset/elements/${elementId}?${next}`);
      }}/>
    </DatasetPageShell>;
    if(source?.composition==='SET'&&!source.editable)return <DatasetPageShell>{metricsLink}<LegacyElementReview source={source} rows={rows} onBack={back}/></DatasetPageShell>;
    const saved=async(id:string)=>{await query.refetch();setNotice(params.get('view')==='rules'?'문구 조건을 저장했습니다. 기존 고객 표시는 유지됩니다.':params.get('view')==='display'?'고객 표시를 저장했습니다. 내부 구성은 유지됩니다.':'원본 초안을 저장했습니다. 기존 일정과 고객 문구는 유지됩니다.');setNonce(n=>n+1);const q=new URLSearchParams(params);q.delete('seed');navigate(`/dataset/elements/${id}${q.toString()?'?'+q:''}`);};
    const view=(display:boolean)=>{const q=new URLSearchParams(params);if(display)q.set('view','display');else q.delete('view');navigate(`/dataset/elements/${elementId}${q.toString()?'?'+q:''}`);};
    if(source?.currentVersionNumber&&source.editable&&params.get('view')==='rules')return <DatasetPageShell><PhraseRulesEditor key={`${elementId}:${nonce}:rules`} source={source} onBack={()=>view(false)} onSaved={saved}/></DatasetPageShell>;
    if(source?.composition==='SET'&&source.currentVersionNumber&&source.editable&&params.get('view')==='display')return <DatasetPageShell><CustomerDisplayEditor key={`${elementId}:${nonce}:display`} source={source} onBack={()=>view(false)} onSaved={saved}/></DatasetPageShell>;
    if(elementId==='new-set'||source?.composition==='SET')return <DatasetPageShell>{metricsLink}<ElementSetEditor key={`${elementId}:${nonce}`} source={source} rows={rows} onDisplay={source?.currentVersionNumber&&source.editable?()=>view(true):undefined} onBack={back} onSaved={saved} backLabel={elementTrail(params).length?'상위 세트로 · 초안 유지':elementBlockReturn(params)?'블록으로 · 초안 유지':undefined}/></DatasetPageShell>;
    return <DatasetPageShell>
      {metricsLink}
      {source?.temporary&&<Link className="mb-4 inline-flex min-h-11 items-center text-violet-700 underline" to={`/dataset/temporary-elements?id=${source.id}`}>임시 요청·제출 이력으로 · 수정 후 재제출</Link>}
      {notice&&<p role="status" className="mb-4 rounded-lg bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</p>}
      <ElementWorkspaceEditor key={`${elementId}:${nonce}`} source={source} onRules={source?.currentVersionNumber&&source.editable?()=>{const q=new URLSearchParams(params);q.set('view','rules');navigate(`/dataset/elements/${elementId}?${q}`);}:undefined} onStatusChanged={()=>query.refetch()} onBack={back} onSaved={saved} backLabel={elementTrail(params).length?'세트로 · 초안 유지':elementBlockReturn(params)?'블록으로 · 초안 유지':undefined} />
    </DatasetPageShell>;
  }
  return <DatasetPageShell><ElementListView rows={rows.filter(r=>!r.temporary||r.temporary.status==='APPROVED')} loading={query.loading} error={!!query.error} refetch={()=>query.refetch()}/></DatasetPageShell>;
}
