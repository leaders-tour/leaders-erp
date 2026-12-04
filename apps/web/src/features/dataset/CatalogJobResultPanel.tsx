import {gql,useLazyQuery,useQuery} from '@apollo/client';
import {useRef,useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {bulkEditorHref,bulkKinds,csvFieldLabels} from '@tour/validation';
import {useCatalogWorkspaceCommands} from './catalog-workspace-hooks';
import {DatasetHeaderActions,DatasetButton,datasetControlClass} from './ui';

const RESULT=gql`query ManagedJob($id:ID!){catalogManagedJob(id:$id)}`;
const CSV=gql`query ManagedJobCsv($id:ID!,$reviewOnly:Boolean!){catalogManagedJobCsv(id:$id,reviewOnly:$reviewOnly)}`;
const OPTIONS=gql`query ManagedRetryOptions($id:ID!){catalogManagedRetryOptions(id:$id)}`;
const PLAN=gql`query ManagedRetryPlan($input:JSON!){catalogManagedRetryPlan(input:$input)}`;
const labels:Record<string,string>={SUCCEEDED:'성공',UNCHANGED:'동일',CONDITION_SKIPPED:'제외',FAILED:'실패',DEPENDENCY_BLOCKED:'선행 실패로 미처리',PENDING:'미처리',RUNNING:'처리 중',RESULT_UNKNOWN:'결과 확인 중',PARTIAL:'일부 완료',COMPLETED_WITH_SKIPS:'제외 포함 완료',CHANGE:'변경 예정',NEW:'신규',UPDATE:'수정'};
const links='inline-flex min-h-11 items-center break-words text-sm font-medium text-violet-700 underline';
const control=datasetControlClass+' !w-full !min-w-0';
type Value=string|number|null;
type Field={key:string;label:string;value:Value;type:string};
type Option={rowKey:string;label:string;name:string;fields:Field[];dependsOn:string[]};
type ResultRow={rowKey:string;name:string;label:string;status:string;inherited:boolean;message:string|null;note:string|null;inputId:string|null;id:string|null;version:number|null;kind:string|null;line:number|null;newKey:string|null;commandId:string|null;requestId:string};
type Result={id:string;status:string;counts:Record<string,number>;retainedCount:number;rows:ResultRow[];previousId:string|null;nextId:string|null;canResume:boolean;canRetry:boolean};
type Preview={planHash:string;preview:Array<{rowKey:string;name:string;label:string;comparison:unknown}>};
const status=(v:string)=>labels[v]??v;
const captions:Record<string,string>={beforeBasis:'이전 기준',currentBasis:'현재 기준',before:'이전 값',after:'적용 예정 값',previousVersion:'이전 버전',current:'현재 기준과 변경안',version:'내용 버전',revision:'관리 버전',status:'처리 예정',parents:'부모',operations:'배치 작업',previousGeneration:'이전 근거 세대',currentGeneration:'현재 근거 세대',same:'같은 근거',id:'ID',name:'이름',latitude:'위도',longitude:'경도',from:'이전 위치',to:'적용 예정 위치',radius:'반경(m)'};
function Comparison({value}:{value:unknown}){
 if(Array.isArray(value))return <div className="grid gap-2">{value.map((v,i)=><div className="rounded-md bg-white/60 p-2" key={i}><Comparison value={v}/></div>)}</div>;
 if(value&&typeof value==='object')return <dl className="grid gap-1">{Object.entries(value).filter(([,v])=>v!==undefined).map(([k,v])=><div key={k} className="grid gap-1 sm:grid-cols-[9rem_minmax(0,1fr)]"><dt className="font-medium">{captions[k]??csvFieldLabels[k]??k}</dt><dd className="min-w-0 break-words"><Comparison value={v}/></dd></div>)}</dl>;
 return <>{value==null?'—':typeof value==='boolean'?(value?'예':'아니오'):status(String(value))}</>;
}
export function CatalogJobResultPanel(props:{id:string;title?:string;onSaved?:()=>void;standalone?:boolean}){const [params]=useSearchParams(),id=params.get('jobId')??props.id;return <ResultContent key={id} {...props} id={id}/>;}
function ResultContent({id,title='작업 결과',onSaved,standalone}:{id:string;title?:string;onSaved?:()=>void;standalone?:boolean}){
 const [params,setParams]=useSearchParams();
 const q=useQuery<{catalogManagedJob:Result}>(RESULT,{variables:{id},fetchPolicy:'network-only'});
 const [readCsv]=useLazyQuery<{catalogManagedJobCsv:{filename:string;text:string}}>(CSV,{fetchPolicy:'no-cache'});
 const [readOptions]=useLazyQuery<{catalogManagedRetryOptions:Option[]}>(OPTIONS,{fetchPolicy:'no-cache'});
 const [readPlan]=useLazyQuery<{catalogManagedRetryPlan:Preview}>(PLAN,{fetchPolicy:'no-cache'});
 const commands=useCatalogWorkspaceCommands(),job=q.data?.catalogManagedJob;
 const [options,setOptions]=useState<Option[]|null>(null),[selected,setSelected]=useState<string[]>([]),[edits,setEdits]=useState<Record<string,Record<string,Value>>>({}),[reason,setReason]=useState('실패 항목 재처리'),[preview,setPreview]=useState<Preview|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[reviewOnly,setReviewOnly]=useState(false);
 const lock=useRef(false);
 async function act(fn:()=>Promise<unknown>){if(lock.current)return;lock.current=true;setBusy(true);setMessage('');try{await fn();}catch(e){setMessage((e as Error).message);}finally{lock.current=false;setBusy(false);}}
 function invalidate(){setPreview(null);commands.discardPreview();}
 function navigate(jobId:string){const next=new URLSearchParams(params);next.set('jobId',jobId);setParams(next);}
 async function download(reviewOnly:boolean){const r=await readCsv({variables:{id,reviewOnly}}),file=r.data?.catalogManagedJobCsv;if(r.error||!file)throw r.error??Error('다운로드를 준비하지 못했습니다.');const url=URL.createObjectURL(new Blob([file.text],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=file.filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 async function openRetry(){const r=await readOptions({variables:{id}});if(r.error)throw r.error;const list=r.data?.catalogManagedRetryOptions??[];invalidate();setOptions(list);setSelected(list.map(x=>x.rowKey));setEdits({});if(!list.length)setMessage('재처리할 실패 행이 없습니다. 작업 상태를 다시 확인해주세요.');}
 async function compare(){invalidate();const input={jobId:id,edits:selected.map(rowKey=>({rowKey,values:edits[rowKey]??{}})),reason:reason.trim()};const r=await readPlan({variables:{input}});if(r.error||!r.data)throw r.error??Error('재처리 검증에 실패했습니다.');const p=r.data.catalogManagedRetryPlan;await commands.plan('JOB_RESULT_RETRY',{input,planHash:p.planHash,reason:input.reason});setPreview(p);}
 async function apply(){const receipt=await commands.apply();if(!receipt||receipt.status==='FAILED')return;const next=String(receipt.result.id);await commands.runJob(next);navigate(next);onSaved?.();}
 const disabled=busy||commands.loading;
 const visible=job?.rows.filter(r=>!reviewOnly||!['SUCCEEDED','UNCHANGED','CONDITION_SKIPPED'].includes(r.status))??[];
 const actions = job && <DatasetHeaderActions>
    <DatasetButton disabled={disabled} onClick={()=>void act(()=>q.refetch())}>저장 상태 다시 조회</DatasetButton>
    <DatasetButton disabled={disabled} onClick={()=>void act(()=>download(false))}>전체 결과 CSV</DatasetButton>
    <DatasetButton disabled={disabled} onClick={()=>void act(()=>download(true))}>검토 항목 CSV</DatasetButton>
    {job.canResume&&<DatasetButton disabled={disabled} onClick={()=>void act(async()=>{await commands.runJob(id);await q.refetch();onSaved?.();})}>같은 작업 이어서 확인·실행</DatasetButton>}
    {job.canRetry&&<DatasetButton variant="primary" disabled={disabled} onClick={()=>void act(openRetry)}>실패 항목 정정</DatasetButton>}
   </DatasetHeaderActions>;
 const Heading = standalone ? 'h1' : 'h2';
 return <section aria-label={title} className="grid min-w-0 gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
  <header className="flex flex-wrap items-start justify-between gap-4">
   <div><Heading className="text-lg font-semibold">{title}{job?` · ${job.status==='SUCCEEDED'?'완료':status(job.status)}`:''}</Heading><p className="break-all text-sm text-slate-600">작업 ID {id}</p></div>
    {standalone && actions}
  </header>
  {q.loading&&!job&&<p role="status">작업 결과를 불러오는 중…</p>}
  {(q.error||message||commands.message)&&<p className="break-words rounded-md bg-amber-50 p-3 text-sm text-amber-950" role={q.error||message?'alert':'status'}>{q.error?.message??(message||commands.message)}</p>}
  {job&&<><div className="flex flex-wrap gap-2" aria-label="결과 건수">{Object.entries(job.counts).filter(([,v])=>v>0).map(([k,v])=><span className="rounded-full bg-slate-100 px-3 py-1 text-sm text-slate-800" key={k}>{status(k)} {v}건</span>)}</div>
   {job.retainedCount>0&&<p className="text-sm text-slate-700">이번 작업 {job.rows.length-job.retainedCount}건 · 기존 기록 유지 {job.retainedCount}건</p>}
   {!standalone && actions}
   {job.previousId&&<button type="button" className={links+' justify-self-start'} onClick={()=>navigate(job.previousId!)}>이전 작업 결과</button>}
   {job.nextId&&<button type="button" className={links+' justify-self-start'} onClick={()=>navigate(job.nextId!)}>재처리 작업 결과</button>}
   {(job.counts.RESULT_UNKNOWN??0)>0&&<p role="status" className="text-sm text-amber-900">저장 기록을 먼저 조회합니다. 결과가 확정되기 전에는 새 재처리 작업을 만들 수 없습니다.</p>}
   <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={reviewOnly} onChange={e=>setReviewOnly(e.target.checked)}/> 검토 항목만 보기</label>
   <div className="grid gap-2">{visible.map(r=><article className="grid min-w-0 gap-1 rounded-lg border border-slate-200 p-3 text-sm" key={r.rowKey}>
    <div className="flex flex-wrap justify-between gap-2"><strong className="break-all">{r.name}</strong><span className={r.status==='FAILED'?'font-semibold text-rose-800':'font-medium text-slate-700'}>{status(r.status)}</span></div>
    <p className="break-all text-slate-600">{r.label}{r.inherited?' · 기존 기록 유지':''} · {r.rowKey}{r.line!=null?` · 파일 줄 ${r.line}`:''}{r.newKey?` · 임시 키 ${r.newKey}`:''}</p>
    {r.message&&<p className="break-words">{r.message}</p>}
    {r.inputId&&r.inputId!==r.id&&<p className="break-all">입력 ID {r.inputId}</p>}
    {r.id&&<p className="break-all">실제 ID {r.id}{r.version!=null?` · ${r.kind?`v${r.version}`:`근거 세대 ${r.version}`}`:''}</p>}
    <div className="flex flex-wrap gap-x-4">{r.id&&bulkKinds.safeParse(r.kind).success&&<Link className={links} to={bulkEditorHref(bulkKinds.parse(r.kind),r.id)}>저장된 자료 확인</Link>}{r.commandId&&<Link className={links} to={`/dataset/history?work=${r.commandId}`}>직원 작업 이력</Link>}</div>
    <details><summary className="cursor-pointer text-slate-600">요청 기록</summary><p className="break-all">요청 ID {r.requestId}</p>{r.note&&<p className="break-words">변경 메모: {r.note}</p>}</details>
   </article>)}</div>{visible.length===0&&<p className="text-sm">표시할 항목이 없습니다.</p>}
  </>}
  {options&&job?.canRetry&&<fieldset className="grid min-w-0 gap-4 rounded-lg border border-violet-200 p-4" disabled={disabled}>
   <legend className="px-2 font-semibold">실패 항목 정정과 재처리</legend><p className="text-sm text-slate-700">선택한 실패 행만 다시 실행합니다. 성공·동일·제외 결과는 기존 기록을 유지합니다.</p>
   {options.map(r=><div className="grid gap-2 rounded-md bg-slate-50 p-3" key={r.rowKey}>
    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={selected.includes(r.rowKey)} onChange={e=>{invalidate();setSelected(v=>e.target.checked?[...v,r.rowKey]:v.filter(k=>k!==r.rowKey));}}/>{r.name} · {r.label}</label>
    {selected.includes(r.rowKey)&&r.fields.map(f=>{const v=Object.hasOwn(edits[r.rowKey]??{},f.key)?edits[r.rowKey]![f.key]:f.value;const change=(value:Value)=>{invalidate();setEdits(e=>({...e,[r.rowKey]:{...e[r.rowKey],[f.key]:value}}));};return <label key={f.key} className="grid gap-1 text-sm">{f.label}{f.type==='multiline'?<textarea rows={6} className={control} value={v??''} onChange={e=>change(e.target.value)}/>:<input className={control} type={f.type==='number'?'number':'text'} step="any" value={v??''} onChange={e=>change(f.type==='number'?(e.target.value===''?null:Number(e.target.value)):e.target.value)}/>}</label>;})}
   </div>)}
   <label className="grid gap-1 text-sm">재처리 사유<input className={control} maxLength={500} value={reason} onChange={e=>{invalidate();setReason(e.target.value);}}/></label>
   <DatasetButton disabled={!selected.length||!reason.trim()||disabled} onClick={()=>void act(compare)}>정정 내용 다시 검증</DatasetButton>
   {preview&&<div className="grid gap-3 rounded-lg bg-violet-50 p-3 text-sm" aria-label="재처리 미리보기"><strong>{preview.preview.length}건 · 최신 기준과 비교 완료</strong>{preview.preview.map(r=><article key={r.rowKey} className="grid gap-2"><strong>{r.name}</strong><Comparison value={r.comparison}/></article>)}<DatasetButton variant="primary" disabled={!commands.preview||disabled} onClick={()=>void act(apply)}>검증한 실패 항목 재처리</DatasetButton></div>}
  </fieldset>}
 </section>;
}

export function CatalogJobResultRoute(){const [params]=useSearchParams(),id=params.get('jobId');return id?<CatalogJobResultPanel id={id} standalone/>:<p role="status">작업 이력에서 조회할 작업을 선택해주세요.</p>;}
