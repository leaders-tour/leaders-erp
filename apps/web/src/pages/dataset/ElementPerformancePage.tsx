import {gql,useQuery} from '@apollo/client';
import {useState,type FormEvent} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {
 catalogPerformanceInput,performanceStatusLabels,type CatalogPerformanceMetric,type CatalogPerformanceReport,
} from '@tour/validation';
import type {ElementWorkspaceRow} from '../../features/dataset/element-workspace';
import {DatasetButton,DatasetPageHeader,datasetControlClass} from '../../features/dataset/ui';

const query=gql`query ElementPerformance($input:JSON!){catalogPerformance(input:$input)}`;
const card='grid min-w-0 gap-3 rounded-xl border border-slate-200 bg-white p-4';
const control=datasetControlClass+' !w-full !min-w-0';
const link='inline-flex min-h-11 items-center font-medium text-violet-700 underline';
const zones={
 'Asia/Ulaanbaatar':'울란바토르', 'Asia/Hovd':'홉드', 'Asia/Seoul':'서울', UTC:'UTC',
} as const;
type Filters={version:string;from:string;to:string;zone:string};
const externalLabels={
 actualDuration:'실제 평균 소요시간',delay:'소요시간 지연율',unable:'불가율',satisfaction:'요소 만족도',
 estimate:'견적 사용',contract:'계약 연결',departure:'실제 출발',
} as const;

function date(value:string,zone:string){
 return new Intl.DateTimeFormat('ko-KR',{timeZone:zone,dateStyle:'medium'}).format(new Date(value));
}

export function ElementPerformancePage({source,onBack}:{source:ElementWorkspaceRow;onBack:()=>void}){
 const [params,setParams]=useSearchParams();
 const filters:Filters={
  version:params.get('metricVersion')??String(source.currentVersionNumber??''),
  from:params.get('metricFrom')??'',
  to:params.get('metricTo')??'',
  zone:params.get('metricZone')??'Asia/Ulaanbaatar',
 };
 const raw={entityId:source.id,version:filters.version?Number(filters.version):undefined,from:filters.from||undefined,
  to:filters.to||undefined,zone:filters.zone,page:Number(params.get('metricPage')??1)};
 const parsed=catalogPerformanceInput.safeParse(raw);
 const result=useQuery<{catalogPerformance:CatalogPerformanceReport}>(query,{
  variables:{input:parsed.success?parsed.data:null},skip:!parsed.success,fetchPolicy:'network-only',notifyOnNetworkStatusChange:true,
 });
 const data=result.loading||result.error?undefined:result.data?.catalogPerformance;
 function changePage(page:number){
  const next=new URLSearchParams(params);
  next.set('metricPage',String(page));
  setParams(next);
 }
 function apply(nextFilters:Filters){
  const next=new URLSearchParams(params);
  next.set('metricVersion',nextFilters.version);
  next.set('metricZone',nextFilters.zone);
  for(const [key,value] of [['metricFrom',nextFilters.from],['metricTo',nextFilters.to]] as const){
   if(value)next.set(key,value);else next.delete(key);
  }
  next.delete('metricPage');
  if(next.toString()===params.toString())void result.refetch().catch(()=>undefined);
  else setParams(next);
 }
 const history='/dataset/history?'+new URLSearchParams({kind:'ELEMENT',id:source.id});
 return <div className="grid min-w-0 gap-4 text-slate-800">
  <DatasetPageHeader breadcrumb="일정 데이터 관리 / 일정요소 / 실측·지표" title={source.name}
   description="이 요소의 저장 사용본과 지표별 자료 연결 상태를 확인합니다."
   actions={<><Link className={link} to={history}>직원 작업 이력</Link><DatasetButton onClick={onBack}>원본 상세로</DatasetButton></>}/>
  <nav aria-label="일정요소 상세" className="flex flex-wrap items-center gap-3">
   <DatasetButton variant="outline" onClick={onBack}>원본 설정</DatasetButton>
   <Link className={link} to={'/dataset/usage?'+new URLSearchParams({kind:'ELEMENT',id:source.id,...(parsed.data?.version?{version:String(parsed.data.version)}:{})})}>사용처·변경 영향</Link>
   <span aria-current="page" className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white">실측·지표</span>
  </nav>
  <section className={card} aria-label="비교 기준">
   <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
    <strong>{source.code} · 현재 원본 {source.currentVersionNumber?('v'+source.currentVersionNumber):'버전 미기록'}</strong>
    <span className="break-all text-xs text-slate-600">원본 ID {source.id}</span>
    <span className="text-sm text-slate-600">당시 사용본에 저장된 요소 버전 기준</span>
   </div>
  </section>
  <PerformanceFilters key={JSON.stringify(filters)} filters={filters} versions={result.data?.catalogPerformance.target.versions??(source.currentVersionNumber?[source.currentVersionNumber]:[])}
   disabled={result.loading} onApply={apply} entityId={source.id}/>
  {!parsed.success&&<p className={card} role="alert">조회 조건을 확인하고 다시 조회해주세요.</p>}
  {result.loading&&<p className={card} role="status">사용본과 자료 연결 상태를 조회하고 있습니다…</p>}
  {result.error&&<section className={card} aria-label="조회 실패"><p role="alert">조회 실패 · 실측·지표를 불러오지 못했습니다.</p>
   <DatasetButton className="w-fit" onClick={()=>void result.refetch().catch(()=>undefined)}>다시 조회</DatasetButton></section>}
  {data&&<div className="grid min-w-0 gap-4" aria-live="polite">
   <section aria-label="실측 지표" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
    {(['actualDuration','delay','unable','satisfaction'] as const).map(key=><Metric key={key} label={externalLabels[key]} metric={data.external[key]}/>)}
   </section>
   <section className={card} aria-labelledby="performance-usage-title">
    <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 id="performance-usage-title" className="text-lg font-semibold">사용·성과</h2>
     <p className="text-sm text-slate-600">{filters.version?'v'+filters.version:'모든 원본 버전'} · {filters.from||'시작일 전체'} ~ {filters.to||'종료일 전체'} · {zones[raw.zone as keyof typeof zones]} 기준</p></div>
    <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
     <Metric label="저장 사용본" metric={data.usage.metric}/>
     {(['estimate','contract','departure'] as const).map(key=><Metric key={key} label={externalLabels[key]} metric={data.external[key]}/>)}
    </div>
    {(data.usage.metric.state==='FAILED'||data.documents.metric.state==='FAILED')&&
     <DatasetButton className="w-fit" onClick={()=>void result.refetch().catch(()=>undefined)}>자료 다시 조회</DatasetButton>}
   </section>
   <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
    <section className={card} aria-labelledby="performance-use-evidence">
     <h2 id="performance-use-evidence" className="text-lg font-semibold">저장 사용본 근거</h2>
     {data.usage.rows.length===0&&<p className="text-sm text-slate-600">{data.usage.metric.message}</p>}
     <ul className="divide-y divide-slate-100">{data.usage.rows.map(row=><li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
      <div className="min-w-0"><p className="break-words font-semibold">{row.name}</p>
       <p className="mt-1 text-sm text-slate-600">{date(row.createdAt,raw.zone)} 생성 · 확인 개정 {row.revision} · 이 개정에서 {row.placements}배치 · 조건에 맞는 개정 {row.matchingRevisions}건</p></div>
      <Link className={link} to={'/dataset/versions?'+new URLSearchParams({useId:row.id,revision:String(row.revision)})}>저장 개정 확인</Link>
     </li>)}</ul>
     {data.usage.pages>1&&<div className="flex flex-wrap items-center gap-2">
      <DatasetButton disabled={data.usage.page===1} onClick={()=>changePage(data.usage.page-1)}>이전</DatasetButton>
      <span className="text-sm">{data.usage.page} / {data.usage.pages}</span>
      <DatasetButton disabled={data.usage.page===data.usage.pages} onClick={()=>changePage(data.usage.page+1)}>다음</DatasetButton>
     </div>}
    </section>
    <section className={card} aria-labelledby="performance-document-evidence">
     <h2 id="performance-document-evidence" className="text-lg font-semibold">확정서 연결 근거</h2>
     <Metric label="발행·보관 확정서" metric={data.documents.metric}/>
     {data.documents.unlinked>0&&<p className="text-sm text-slate-600">확인 범위의 추적키 없는 문서 {data.documents.unlinked}건</p>}
     {data.documents.unchecked>0&&<p className="text-sm text-amber-800">연결 또는 날짜 확인 필요 {data.documents.unchecked}건</p>}
     <ul className="divide-y divide-slate-100">{data.documents.rows.map(row=><li key={row.id} className="break-words py-2 text-sm">
      {row.number??'번호 미기록'} · 문서 v{row.version} · {row.publishedAt?date(row.publishedAt,raw.zone):'발행일 미기록'}
     </li>)}</ul>
     {(data.documents.metric.count??0)>data.documents.rows.length&&<p className="text-sm text-slate-600">최근 연결 근거 {data.documents.rows.length}건을 표시합니다.</p>}
    </section>
   </div>
  </div>}
 </div>;
}

function PerformanceFilters({filters,versions,disabled,onApply,entityId}:{
 filters:Filters;versions:number[];disabled:boolean;onApply:(filters:Filters)=>void;entityId:string;
}){
 const [draft,setDraft]=useState(filters),[error,setError]=useState('');
 function submit(event:FormEvent){
  event.preventDefault();
  const parsed=catalogPerformanceInput.safeParse({...draft,entityId,version:draft.version?Number(draft.version):undefined,from:draft.from||undefined,to:draft.to||undefined});
  if(!parsed.success){setError('시작일과 종료일, 조회 기준을 확인해주세요.');return;}
  setError('');onApply(draft);
 }
 return <form className={card} onSubmit={submit} aria-label="실측·지표 조회 조건">
  <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto]">
   <label className="grid gap-1 text-sm">시작일<input className={control} type="date" value={draft.from} onChange={e=>setDraft({...draft,from:e.target.value})}/></label>
   <label className="grid gap-1 text-sm">종료일<input className={control} type="date" value={draft.to} onChange={e=>setDraft({...draft,to:e.target.value})}/></label>
   <label className="grid gap-1 text-sm">원본 버전<select className={control} value={draft.version} onChange={e=>setDraft({...draft,version:e.target.value})}>
    <option value="">모든 버전</option>
    {draft.version&&!versions.includes(Number(draft.version))&&<option value={draft.version}>v{draft.version} · 선택 기준</option>}
    {versions.map(v=><option key={v} value={v}>v{v}</option>)}
   </select></label>
   <label className="grid gap-1 text-sm">조회 시간대<select className={control} value={draft.zone} onChange={e=>setDraft({...draft,zone:e.target.value})}>
    {Object.entries(zones).map(([value,label])=><option value={value} key={value}>{label}</option>)}
   </select></label>
   <DatasetButton type="submit" variant="primary" disabled={disabled}>조회</DatasetButton>
  </div>
  {error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}
  <details className="text-sm text-slate-700">
   <summary className="flex min-h-11 cursor-pointer items-center font-medium text-violet-700">집계 기준 보기</summary>
   <p>저장 사용본은 생성일, 확정서는 발행일을 사용합니다. 같은 사용본의 반복 배치·여러 개정은 사용본 한 건으로 집계합니다. 출발·수행·만족도는 해당 여행이나 실행에 연결된 자료가 필요합니다.</p>
  </details>
 </form>;
}

function Metric({label,metric}:{label:string;metric:CatalogPerformanceMetric}){
 const confirmed=metric.count!==null;
 return <div className="grid content-start gap-1.5 rounded-xl border border-slate-200 bg-white p-4">
  <h3 className="text-sm font-semibold text-slate-600">{label}</h3>
  <p className={'font-semibold '+(confirmed?'text-xl text-slate-900':metric.state==='FAILED'?'text-base text-rose-800':'text-base text-slate-600')}>
   {confirmed?`${metric.count}건`:performanceStatusLabels[metric.state]}
  </p>
  {metric.state==='ZERO'&&<span className="text-xs font-medium text-violet-700">실제 0</span>}
  <p className="text-sm leading-5 text-slate-600">{metric.message}</p>
 </div>;
}
