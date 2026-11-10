import {BlockListView} from './BlockListView';
import {BlockLegacyConversion} from './BlockLegacyConversion';
import {useState} from 'react';
import {useNavigate,useSearchParams} from 'react-router-dom';
import {useAuth} from '../../features/auth/context';
import {useCatalogBlocks} from '../../features/dataset/hooks';
import {useCatalogSourceIndex} from '../../features/dataset/catalog-workspace-hooks';
import {DatasetButton,DatasetPageShell} from '../../features/dataset/ui';
import {BlockTimeEditor} from './BlockTimeEditor';
export function DatasetBlocksPage(){
 const navigate=useNavigate(),[params]=useSearchParams(),{employee}=useAuth(),query=useCatalogSourceIndex('BLOCK'),native=useCatalogBlocks(),id=params.get('editor'),[nonce,setNonce]=useState(0);
 const sources=query.data?.catalogSourceIndex??[],source=sources.find(s=>s.entityId===id)??null;
 const back=()=>navigate('/dataset/blocks');
 if(id){
  if(id!=='new'&&!source)return <DatasetPageShell><div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-6"><h1 className="text-xl font-semibold">블록 기준 조회</h1><p>{query.loading?'기준 버전 조회 중…':query.error?'조회하지 못했습니다.':'기존 자료의 기준 버전을 먼저 검토해주세요.'}</p><DatasetButton onClick={()=>void query.refetch()}>다시 조회</DatasetButton><DatasetButton onClick={back}>목록으로</DatasetButton><DatasetButton onClick={()=>navigate(`/dataset/workspace?kind=BLOCK&entityId=${encodeURIComponent(id)}`)}>기존 버전 작업공간</DatasetButton></div></DatasetPageShell>;
  if(source&&(source.content.shape==='SET'||Array.isArray(source.content.placements)&&source.content.placements.length&&source.content.blockTime===undefined))return <DatasetPageShell><BlockLegacyConversion key={source.entityId+':'+source.currentVersionNumber} source={source} onBack={back} onSaved={async saved=>{await Promise.all([query.refetch(),native.refetch()]);navigate(`/dataset/blocks?editor=${encodeURIComponent(saved)}`);}}/></DatasetPageShell>;
  return <DatasetPageShell><BlockTimeEditor key={`${id}:${nonce}`} source={source} onBack={back} onSaved={async saved=>{await Promise.all([query.refetch(),native.refetch()]);setNonce(n=>n+1);navigate(`/dataset/blocks?editor=${encodeURIComponent(saved)}`);}}/></DatasetPageShell>;
 }
 return <DatasetPageShell><BlockListView key={employee?.id??'unknown'} employeeId={employee?.id??'unknown'} native={native.data?.catalogBlocks??[]} sources={sources} loading={query.loading||native.loading} error={!!query.error||!!native.error} refresh={()=>Promise.all([query.refetch(),native.refetch()])}/></DatasetPageShell>;
}
