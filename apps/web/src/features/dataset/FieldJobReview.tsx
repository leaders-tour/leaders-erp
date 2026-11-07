import {gql,useLazyQuery} from '@apollo/client';
import {useRef,useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {useCatalogWorkspaceCommands} from './catalog-workspace-hooks';
import {CatalogJobResultPanel} from './CatalogJobResultPanel';
import {DatasetButton} from './ui';

const PLAN=gql`query FieldJobPlan($input:JSON!){catalogFieldJobPlan(input:$input)}`;
type Point={latitude:number|null;longitude:number|null};
type Preview={planHash:string;routes:string[];comparisons:Array<{name:string;id:string|null;beforeVersion?:number;from?:Point;to?:Point;radius?:number;message?:string}>};
const point=(v:Point|undefined)=>v?.latitude!=null&&v.longitude!=null?`${v.latitude}, ${v.longitude}`:'미확인';
export function useFieldJob(){
 const [params,setParams]=useSearchParams(),commands=useCatalogWorkspaceCommands(),[read]=useLazyQuery<{catalogFieldJobPlan:Preview}>(PLAN,{fetchPolicy:'no-cache'});
 const [review,setReview]=useState<{key:string;plan:Preview}|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),lock=useRef(false);
 async function act(f:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await f();}catch(e){setError((e as Error).message);}finally{lock.current=false;setBusy(false);}}
 const prepare=(input:Record<string,unknown>)=>act(async()=>{
  setReview(null);commands.discardPreview();const r=await read({variables:{input}});
  if(r.error||!r.data)throw r.error??Error('선택 항목을 검증하지 못했습니다.');
  const plan=r.data.catalogFieldJobPlan;
  await commands.plan('FIELD_JOB_CREATE',{input,planHash:plan.planHash,reason:input.reason});
  setReview({key:JSON.stringify(input),plan});
 });
 const apply=(input:Record<string,unknown>,onSaved:()=>void)=>act(async()=>{
  if(!review||JSON.stringify(input)!==review.key)throw Error('선택이나 입력이 변경되었습니다. 다시 비교해주세요.');
  const receipt=await commands.apply();if(!receipt||receipt.status==='FAILED')return;
  const id=String(receipt.result.id);
  const next=new URLSearchParams(params);next.set('jobId',id);setParams(next);
  setReview(null);await commands.runJob(id);onSaved();
 });
 return {review,busy:busy||commands.loading,error:error||commands.message,prepare,apply,ready:!!commands.preview,jobId:params.get('jobId')};
}
export function FieldJobReview({job,input,onSaved}:{job:ReturnType<typeof useFieldJob>;input:Record<string,unknown>;onSaved:()=>void}){
 const same=job.review?.key===JSON.stringify(input);
 return <div className="grid min-w-0 gap-3">
  {job.error&&<p role="alert" className="break-words text-sm text-rose-800">{job.error}</p>}
  {job.review&&<section className="grid gap-3 rounded-xl border border-violet-200 bg-violet-50 p-4" aria-label="현장 자료 미리보기">
   <h2 className="font-semibold">적용 전 확인</h2>
   {same?<><p>장소 {job.review.plan.comparisons.length}건 · 인접 경로 검토 {job.review.plan.routes.length}건</p>
    <ul className="grid gap-2 text-sm">{job.review.plan.comparisons.map((r,i)=><li key={i} className="break-words">{r.name} · {r.message??`${r.beforeVersion?`v${r.beforeVersion} · `:''}${point(r.from)} → ${point(r.to)}`}{r.radius? ` · 반경 ${r.radius}m`:''}</li>)}</ul>
    {job.review.plan.routes.length>0&&<details><summary className="cursor-pointer">경로 후보 보기</summary><ul className="text-sm">{job.review.plan.routes.map((n,i)=><li key={i}>{n}</li>)}</ul></details>}
    <p className="text-sm">신규는 초안으로 저장합니다. 장소 저장이 실패하면 그 장소에 연결된 경로는 실행하지 않습니다.</p>
    <DatasetButton disabled={job.busy||!job.ready} variant="primary" onClick={()=>void job.apply(input,onSaved)}>검증한 선택 적용</DatasetButton></>:<p role="status">선택이나 입력이 바뀌었습니다. 다시 비교해주세요.</p>}
  </section>}
  {job.jobId&&<CatalogJobResultPanel key={job.jobId+String(job.busy)} id={job.jobId} title="현장 자료 작업 결과" onSaved={onSaved}/>}
 </div>;
}
