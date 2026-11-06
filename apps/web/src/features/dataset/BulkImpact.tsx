import {useState} from 'react';
import {gql,useQuery} from '@apollo/client';
import {Link} from 'react-router-dom';
import {bulkSourceKind,type BulkKind,type CatalogUsageReport} from '@tour/validation';
import {DatasetButton} from './ui';
const QUERY=gql`query BulkImpact($input:JSON!){catalogUsageReport(input:$input)}`;
/** A retained-version usage read, never a proposed adoption or customer-text regeneration. */
export function BulkImpact({kind,id,version}:{kind:BulkKind;id:string;version:number}){
 const [open,setOpen]=useState(false),q=useQuery<{catalogUsageReport:CatalogUsageReport}>(QUERY,{variables:{input:{kind:bulkSourceKind(kind),entityId:id,targetVersion:version}},skip:!open,fetchPolicy:'network-only'}),r=q.data?.catalogUsageReport;
 return <div className="grid min-w-0 gap-2 rounded-lg bg-slate-50 p-3"><DatasetButton onClick={()=>setOpen(v=>!v)} aria-expanded={open}>{open?'관련 사용처 접기':'관련 사용처 영향 확인'}</DatasetButton>{open&&<>{q.loading&&<p role="status">고정 버전의 사용 경로를 조회 중입니다…</p>}{q.error&&<p role="alert">사용처 확인 실패 · {q.error.message} · 0건으로 처리하지 않습니다.</p>}{r&&<><p>관련 부모·사용본 {r.counts.owners}곳 · 반복 배치 {r.counts.placements}건 · 개별값 보유 {r.counts.overrides}곳</p><p className="text-xs text-slate-600">직접·간접 사용 경로 조회입니다. 이번 원본 저장으로 이 사용처의 값·시간·비용·고객 문구를 바꾸지 않습니다. 선택 반영 시 계산·충돌·문구를 다시 비교합니다.</p>{!r.complete&&<p role="alert" className="text-amber-800">일부 사용 경로 확인 필요 · 완전한 영향 목록이 아닙니다. {r.issues.slice(0,3).map(i=>`${i.owner}: ${i.message}`).join(" / ")}</p>}{r.owners.filter(o=>o.scope!=='DOCUMENT').map(o=><p className="break-words" key={o.key}>{o.name} · {o.scope==='SOURCE'?'부모 원본':'별도 사용본'} v{o.version} · 직접 {o.occurrences.filter(x=>x.direct).length} / 간접 {o.occurrences.filter(x=>!x.direct).length} · 기존 값 유지</p>)}<p className="text-xs text-slate-600">{r.documents.scope} {r.documents.contracts?.scope}</p><Link className="inline-flex min-h-11 items-center text-violet-700 underline" to={`/dataset/usage?kind=${bulkSourceKind(kind)}&id=${id}&version=${version}`}>고정 사용 경로·개별값 상세</Link></>}</>}</div>;
}
