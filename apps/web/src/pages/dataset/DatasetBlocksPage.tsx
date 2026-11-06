import {BulkLink} from '../../features/dataset/BulkLink';
import {BlockLegacyConversion} from './BlockLegacyConversion';
import {useState} from 'react';
import {useNavigate,useSearchParams} from 'react-router-dom';
import {z} from 'zod';
import {useAuth} from '../../features/auth/context';
import {useEditorSession} from '../../features/dataset/editor-session';
import {useCatalogBlocks} from '../../features/dataset/hooks';
import {useCatalogSourceIndex} from '../../features/dataset/catalog-workspace-hooks';
import {DatasetButton,DatasetPageHeader,DatasetPageShell,datasetControlClass} from '../../features/dataset/ui';
import {BlockTimeEditor} from './BlockTimeEditor';
export function DatasetBlocksPage(){
 const navigate=useNavigate(),[params]=useSearchParams(),{employee}=useAuth(),query=useCatalogSourceIndex('BLOCK'),native=useCatalogBlocks(),id=params.get('editor'),[nonce,setNonce]=useState(0);
 const [search,setSearch]=useEditorSession(`catalog.block.list:${employee?.id??'unknown'}`,z.string().max(500),'');
 const sources=query.data?.catalogSourceIndex??[],source=sources.find(s=>s.entityId===id)??null;
 const back=()=>navigate('/dataset/blocks');
 if(id){
  if(id!=='new'&&!source)return <DatasetPageShell><div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-6"><h1 className="text-xl font-semibold">블록 기준 조회</h1><p>{query.loading?'기준 버전 조회 중…':query.error?'조회하지 못했습니다.':'기존 자료의 기준 버전을 먼저 검토해주세요.'}</p><DatasetButton onClick={()=>void query.refetch()}>다시 조회</DatasetButton><DatasetButton onClick={back}>목록으로</DatasetButton><DatasetButton onClick={()=>navigate(`/dataset/workspace?kind=BLOCK&entityId=${encodeURIComponent(id)}`)}>기존 버전 작업공간</DatasetButton></div></DatasetPageShell>;
  if(source&&(source.content.shape==='SET'||Array.isArray(source.content.placements)&&source.content.placements.length&&source.content.blockTime===undefined))return <DatasetPageShell><BlockLegacyConversion key={source.entityId+':'+source.currentVersionNumber} source={source} onBack={back} onSaved={async saved=>{await Promise.all([query.refetch(),native.refetch()]);navigate(`/dataset/blocks?editor=${encodeURIComponent(saved)}`);}}/></DatasetPageShell>;
  return <DatasetPageShell><BlockTimeEditor key={`${id}:${nonce}`} source={source} onBack={back} onSaved={async saved=>{await Promise.all([query.refetch(),native.refetch()]);setNonce(n=>n+1);navigate(`/dataset/blocks?editor=${encodeURIComponent(saved)}`);}}/></DatasetPageShell>;
 }
 const rows=[...(native.data?.catalogBlocks??[]).map(r=>{const source=sources.find(s=>s.entityId===r.id);return {id:r.id,name:String(source?.content.name??r.name),code:r.code,source,days:Number(source?.content.dayCount??r.dayCount),shape:String(source?.content.shape??r.shape)};}),...sources.filter(s=>!native.data?.catalogBlocks.some(r=>r.id===s.entityId)).map(s=>({id:s.entityId,name:String(s.content.name),code:'기준 원본',source:s,days:Number(s.content.dayCount??1),shape:String(s.content.shape)}))].filter(r=>[r.name,r.code,r.id].join(' ').toLowerCase().includes(search.toLowerCase()));
 return <DatasetPageShell><div className="grid gap-5"><DatasetPageHeader breadcrumb="일정 데이터 관리 / 일정 블록" title="일정 블록" description="요소·요소 세트를 날짜와 시각에 연결하고, 여러 날에 이어지는 활동을 하나의 실행으로 관리합니다." actions={<><BulkLink kind="BLOCK"/><DatasetButton variant="primary" onClick={()=>navigate('/dataset/blocks?editor=new')}>+ 블록 등록</DatasetButton></>}/><section className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5"><label className="grid gap-2 text-sm">이름·ID 검색<input aria-label="블록 검색" maxLength={500} className={datasetControlClass+' !h-11 !w-full'} value={search} onChange={e=>setSearch(e.target.value)}/></label><p className="text-xs text-slate-500">기존 블록 세트도 목록에 표시합니다. 편집 가능한 단일 블록과 검토할 기존 구성을 구분합니다.</p></section>{query.error||native.error?<p role="alert">블록을 불러오지 못했습니다.<DatasetButton onClick={()=>void Promise.all([query.refetch(),native.refetch()])}>다시 조회</DatasetButton></p>:query.loading||native.loading?<p role="status">블록 조회 중…</p>:<div className="grid gap-3">{rows.map(r=><button key={r.id} type="button" onClick={()=>navigate(`/dataset/blocks?editor=${encodeURIComponent(r.id)}`)} className="grid min-h-24 gap-2 rounded-xl border border-slate-200 bg-white p-5 text-left hover:border-violet-300"><span className="break-words font-semibold text-violet-700">{r.name}</span><span className="text-sm text-slate-500">{r.code} · {r.days}일 · {r.shape==='SET'?'기존 블록 세트 · 검토 필요':r.source?.content.blockTime?'날짜·시간 편집':'기존 구성 · 검토'} · {r.source?`v${r.source.currentVersionNumber}`:'기준 미기록'}</span></button>)}{!rows.length&&<p className="rounded-xl bg-white p-6 text-slate-500">검색 결과가 없습니다.</p>}</div>}</div></DatasetPageShell>;
}
