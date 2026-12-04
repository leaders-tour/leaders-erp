import { AppSelect } from '../../components/AppSelect';
import {DatasetSearchSection} from '../../features/dataset/DatasetSearchSection';
import {UsageLink} from '../../features/dataset/UsageLink';
import {BulkIcon} from './BulkWorkspaceUi';
import {gql,useQuery} from '@apollo/client';
import {useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {
 catalogPerformanceInput,ELEMENT_ACTION_TYPES,performanceStatusLabels,type CatalogPerformanceInput,type CatalogExecutionPerformance,type CatalogPerformanceMetric,type CatalogPerformanceReport,
} from '@tour/validation';
import {ElementExecutionRecords,executionStatuses} from './ElementExecutionRecords';
import type {ElementWorkspaceRow} from '../../features/dataset/element-workspace';
import { DatasetPagination, DatasetHeaderActions,DatasetButton,DatasetPageHeader,datasetControlClass} from '../../features/dataset/ui';

const query=gql`query ElementPerformance($input:JSON!){catalogPerformance(input:$input)}`;
const card='performance-panel';
const control=datasetControlClass+' !w-full !min-w-0';
const link='performance-link';
const zones={
 'Asia/Ulaanbaatar':'울란바토르', 'Asia/Hovd':'홉드', 'Asia/Seoul':'서울', UTC:'UTC',
} as const;
type Filters={version:string;from:string;to:string;zone:string;executionType:string;placeId:string;participation:string;evidenceSource:string};
const executionParams={executionType:'metricType',placeId:'metricPlace',participation:'metricParticipation',evidenceSource:'metricSource'} as const;
const typeLabel=(type:string)=>type==='SET'?'세트':ELEMENT_ACTION_TYPES[type as keyof typeof ELEMENT_ACTION_TYPES]?.label??type;
type ListFilter=NonNullable<CatalogPerformanceInput['executionList']>;
const externalLabels={
 actualDuration:'실제 평균 소요시간',delay:'소요시간 초과율',unable:'불가율',satisfaction:'요소 만족도',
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
  executionType:params.get(executionParams.executionType)??'',placeId:params.get(executionParams.placeId)??'',
  participation:params.get(executionParams.participation)??'ALL',evidenceSource:params.get(executionParams.evidenceSource)??'ALL',
 };
 const raw={entityId:source.id,version:filters.version?Number(filters.version):undefined,from:filters.from||undefined,
  to:filters.to||undefined,zone:filters.zone,page:Number(params.get('metricPage')??1),
  executionType:filters.executionType||undefined,placeId:filters.placeId||undefined,
  participation:filters.participation,evidenceSource:filters.evidenceSource,
  executionList:params.get('metricList')??'ALL',executionPage:Number(params.get('metricExecutionPage')??1)};
 const parsed=catalogPerformanceInput.safeParse(raw);
 const result=useQuery<{catalogPerformance:CatalogPerformanceReport}>(query,{
  variables:{input:parsed.success?parsed.data:null},skip:!parsed.success,fetchPolicy:'network-only',notifyOnNetworkStatusChange:true,
 });
 const data=result.loading||result.error?undefined:result.data?.catalogPerformance;
 const jumpToRecords=useRef(false);
 const [evidenceOpen,setEvidenceOpen]=useState(false);
 function focusRecords(){
  document.getElementById('execution-records')?.focus();
 }
 useEffect(()=>{
  if(data&&jumpToRecords.current){jumpToRecords.current=false;focusRecords();}
 },[data]);
 function showEvidence(filter:ListFilter){
  if(filter===raw.executionList&&raw.executionPage===1){focusRecords();return;}
  jumpToRecords.current=true;
  changeExecutionList(filter);
 }
 function changePage(page:number){
  const next=new URLSearchParams(params);
  next.set('metricPage',String(page));
  setParams(next);
 }
 function changeExecutionList(filter:ListFilter,page=1){
  const next=new URLSearchParams(params);
  if(filter==='ALL')next.delete('metricList');else next.set('metricList',filter);
  if(page===1)next.delete('metricExecutionPage');else next.set('metricExecutionPage',String(page));
  setParams(next,{preventScrollReset:true});
 }
 function apply(nextFilters:Filters){
  const next=new URLSearchParams(params);
  next.set('metricVersion',nextFilters.version);
  next.set('metricZone',nextFilters.zone);
  for(const [key,value] of [['metricFrom',nextFilters.from],['metricTo',nextFilters.to]] as const){
   if(value)next.set(key,value);else next.delete(key);
  }
  for(const [field,param] of Object.entries(executionParams)){
   const value=nextFilters[field as keyof typeof executionParams];
   if(value&&value!=='ALL')next.set(param,value);else next.delete(param);
  }
  next.delete('metricPage');
  next.delete('metricList');
  next.delete('metricExecutionPage');
  if(next.toString()===params.toString())void result.refetch().catch(()=>undefined);
  else setParams(next);
 }

 return <div className="performance-workspace">
  <div className="source-toolbar">
   <button data-page-back type="button" onClick={onBack}>← 원본 설정으로</button>
   <DatasetHeaderActions label="활동 원본 조회"><UsageLink kind="ELEMENT" id={source.id}/></DatasetHeaderActions>
  </div>
  <DatasetPageHeader breadcrumb="일정 데이터 관리 / 일정요소 / 실측·지표" title={source.name}
   description="당시 계획과 실제 결과를 비교하고, 기록의 근거를 확인하세요."/>
  <div className="performance-context">
   <span className="performance-source">{source.code} · 현재 원본 {source.currentVersionNumber?('v'+source.currentVersionNumber):'버전 미기록'}</span>
   <details className="performance-source-id"><summary>비교 기준</summary><p>활동을 진행할 당시의 계획과 실제 기록을 비교합니다.</p><p>원본 ID {source.id}</p></details>
  </div>
  <PerformanceFilters key={JSON.stringify(filters)} filters={filters} versions={result.data?.catalogPerformance.target.versions??(source.currentVersionNumber?[source.currentVersionNumber]:[])}
   options={result.data?.catalogPerformance.execution.options} disabled={result.loading} onApply={apply} entityId={source.id}/>
  {!parsed.success&&<p className={card} role="alert">조회 조건을 확인하고 다시 조회해주세요.</p>}
  {result.loading&&<p className={card} role="status">사용본과 자료 연결 상태를 조회하고 있습니다…</p>}
  {result.error&&<section className={card} aria-label="조회 실패"><p role="alert">조회 실패 · 실측·지표를 불러오지 못했습니다.</p>
   <DatasetButton className="w-fit" onClick={()=>void result.refetch().catch(()=>undefined)}>다시 조회</DatasetButton></section>}
  {data&&<div className="performance-content" aria-live="polite">
   <section aria-label="실측 지표" className="performance-kpis">
    <article className={card}>
     <h3 className="text-sm font-semibold">계획된 실행</h3>
     <p className="text-xl font-semibold">{data.execution.planState==='VALUE'?data.execution.planned+'건':performanceStatusLabels[data.execution.planState]}</p>
     <p className="performance-muted">예정일이 확인된 실행</p>
     <button type="button" className={link} onClick={()=>showEvidence('ALL')}>실행 기록 보기 <BulkIcon name="right"/></button>
    </article>
    <ExecutionMetric label={externalLabels.actualDuration} state={data.execution.sourceState} value={data.execution.actualAverage} unit="분" onEvidence={()=>showEvidence('TIME')}
     basis={data.execution.plannedAverage===null?'당시 예정·실제 시간 필요':'당시 예정 '+formatValue(data.execution.plannedAverage)+'분 · 비교 '+data.execution.timeSamples+'건'}/>
    <ExecutionMetric label={externalLabels.delay} state={data.execution.sourceState} value={percentage(data.execution.overruns,data.execution.timeSamples)} unit="%" onEvidence={()=>showEvidence('DELAY')}
     basis={data.execution.overruns===null?'초과 건 ÷ 시간 비교 건':`${data.execution.overruns}건 ÷ ${data.execution.timeSamples}건`}/>
    <ExecutionMetric label={externalLabels.unable} state={data.execution.sourceState} value={percentage(data.execution.unable,data.execution.outcomeSamples)} unit="%" onEvidence={()=>showEvidence('OUTCOMES')}
     basis={data.execution.unable===null?'불가 건 ÷ 결과 확인 건':`${data.execution.unable}건 ÷ ${data.execution.outcomeSamples}건`}/>
    <Metric label={externalLabels.satisfaction} metric={data.external.satisfaction}/>
   </section>
   <ExecutionBasis execution={data.execution}/>
   <ElementExecutionRecords key={JSON.stringify([filters,raw.executionList,raw.executionPage])} execution={data.execution} field={data.linkedEvidence.field} zone={raw.zone}
    filter={parsed.data?.executionList??'ALL'} onFilter={changeExecutionList}/>
   <section className="performance-panel performance-usage" aria-labelledby="performance-usage-title">
    <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 id="performance-usage-title">사용·성과</h2>
     <p className="text-sm text-slate-600">{filters.version?'v'+filters.version:'모든 원본 버전'} · {filters.from||'시작일 전체'} ~ {filters.to||'종료일 전체'} · {zones[raw.zone as keyof typeof zones]} 기준</p></div>
    <div className="performance-usage-metrics">
     <Metric label="저장 사용본" metric={data.usage.metric}/>
     <Metric label={externalLabels.estimate} metric={data.external.estimate}>
      {data.linkedEvidence.estimates.length>0&&<details><summary className="cursor-pointer text-sm font-medium">견적 연결 근거</summary>
       <ul className="mt-2 space-y-1 text-sm">{data.linkedEvidence.estimates.map(row=><li className="break-all" key={row.id}>
        견적 v{row.version} · 확정서 v{row.documentVersion}<br/>견적 ID {row.id}<br/>확정서 ID {row.documentId}
       </li>)}</ul>
      </details>}
     </Metric>
     <Metric label={externalLabels.contract} metric={data.external.contract}>
      {data.linkedEvidence.contracts.length>0&&<details><summary className="cursor-pointer text-sm font-medium">계약 연결 근거</summary>
       <ul className="mt-2 space-y-1 text-sm">{data.linkedEvidence.contracts.map(row=><li className="break-all" key={row.id}>
        계약 문서 {row.documentNumber}<br/>연결 견적 ID {row.estimateId}
       </li>)}</ul>
      </details>}
     </Metric>
     <Metric label={externalLabels.departure} metric={data.external.departure}/>
    </div>
    {(data.usage.metric.state==='FAILED'||data.documents.metric.state==='FAILED'||data.external.contract.state==='FAILED'||data.linkedEvidence.field.state==='FAILED')&&
     <DatasetButton className="w-fit" onClick={()=>void result.refetch().catch(()=>undefined)}>자료 다시 조회</DatasetButton>}
   </section>
   <section className="performance-panel performance-next" aria-label="원본 예상과 실측 비교"><div>
    <h2>다음 계획의 시간 검토</h2>
    <p className="text-sm text-slate-700">원본 예상 {data.baseline?`v${data.baseline.version} · ${formatValue(data.baseline.minutes)}분`:'버전·설정 확인 필요'}
     {' · '}이번 조회 실제 평균 {data.execution.actualAverage===null?'자료 '+(data.execution.sourceState==='UNINTEGRATED'?'미연동':'없음'):`${formatValue(data.execution.actualAverage)}분 / ${data.execution.timeSamples}건`}</p>
    <p className="text-sm text-slate-600">조회 기준 시각 {new Date(data.asOf).toLocaleString('ko-KR',{timeZone:raw.zone})} · {zones[raw.zone as keyof typeof zones]}</p></div><DatasetButton data-page-back onClick={onBack}>원본 설정 열기 <BulkIcon name="right"/></DatasetButton><span className="performance-next-note">실제 평균을 원본에 자동 저장하지 않습니다.</span>
   </section>
   <details className="performance-evidence" open={evidenceOpen} onToggle={event=>setEvidenceOpen(event.currentTarget.open)}><summary>저장 사용본·확정서 근거 <span>사용본 {data.usage.metric.count??performanceStatusLabels[data.usage.metric.state]} · 확정서 {data.documents.metric.count??performanceStatusLabels[data.documents.metric.state]}</span></summary><div className="performance-evidence-grid">
    <section className={card} aria-labelledby="performance-use-evidence">
     <h2 id="performance-use-evidence" className="text-lg font-semibold">저장 사용본 근거</h2>
     {data.usage.rows.length===0&&<p className="text-sm text-slate-600">{data.usage.metric.message}</p>}
     <ul className="divide-y divide-slate-100">{data.usage.rows.map(row=><li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
      <div className="min-w-0"><p className="break-words font-semibold">{row.name}</p>
       <p className="mt-1 text-sm text-slate-600">{date(row.createdAt,raw.zone)} 생성 · 확인 개정 {row.revision} · 이 개정에서 {row.placements}배치 · 조건에 맞는 개정 {row.matchingRevisions}건</p></div>
      <Link className={link} to={'/dataset/versions?'+new URLSearchParams({useId:row.id,revision:String(row.revision)})}>저장 개정 확인</Link>
     </li>)}</ul>
     {data.usage.rows.length > 0 && <DatasetPagination label="저장 사용본 목록" page={data.usage.page} total={data.usage.metric.count ?? 0} pageSize={10} unit="건" onPageChange={changePage}/>}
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
   </div></details>
  </div>}
 </div>;
}

const executionExclusions={
 unconfirmedPlan:'예정일·실행 기준 확인 필요',reviewOrDraft:'검토용·초안 배치',
 duplicateRecords:'같은 실행의 중복 기록',invalidLink:'실행·개정 또는 결과 근거 불일치',
 visitOnlyRecords:'방문 근거만 있는 기록',invalidParticipantScope:'참여 범위 미확인·불일치',
 conflictingOutcome:'결과가 서로 다른 실행',missingTime:'비교할 예정·실제 시간 없음',
} satisfies Record<keyof CatalogExecutionPerformance['exclusions'],string>;

const formatValue=(value:number)=>new Intl.NumberFormat('ko-KR',{maximumFractionDigits:1}).format(value);
const percentage=(count:number|null,total:number)=>count===null||!total?null:100*count/total;

function ExecutionMetric({label,state,value,unit,basis,onEvidence}:{
 label:string;state:CatalogExecutionPerformance['sourceState'];value:number|null;unit:string;basis:string;onEvidence:()=>void;
}){
 return <article className={card} data-value={value!==null}>
  <h3 className="text-sm font-semibold">{label}</h3>
  <p className="text-xl font-semibold">{value===null?(state==='UNINTEGRATED'?'미연동':'자료 없음'):formatValue(value)+unit}</p>
  <p className="text-sm text-slate-600">{basis}</p>
  <button type="button" className={link} aria-label={`${label} 근거 보기`} onClick={onEvidence}>근거 보기 <BulkIcon name="right"/></button>
 </article>;
}

function ExecutionBasis({execution}:{execution:CatalogExecutionPerformance}){
 const available=execution.sourceState!=='UNINTEGRATED';
 const planKnown=execution.planState==='VALUE';
 const statusKeys=Object.keys(executionStatuses) as Array<keyof typeof executionStatuses>;
 const exclusionKeys=Object.keys(executionExclusions) as Array<keyof typeof executionExclusions>;
 return <section className="performance-panel performance-progress" aria-labelledby="execution-basis-title">
  <div className="flex flex-wrap items-baseline justify-between gap-2">
   <h2 id="execution-basis-title" className="text-lg font-semibold">실행 진행 상태</h2>
   <p className="performance-muted">{available?`결과 확인 ${execution.outcomeSamples}건`:'수행 결과 미연동'}{!planKnown&&' · 계획 '+performanceStatusLabels[execution.planState]}</p>
  </div>
  <dl className="performance-statuses">
   {available&&<div className="performance-status-item"><dt>소요시간 초과</dt><dd>{execution.overruns===null?'자료 없음':execution.overruns+'건'}</dd></div>}
   {statusKeys.filter(key=>available?['COMPLETED','UNABLE','PLANNED_NON_PARTICIPATION','MISSING'].includes(key)||execution.statuses[key]>0:execution.statuses[key]>0).map(key=><div key={key} className="performance-status-item">
    <dt className="text-sm text-slate-600">{executionStatuses[key]}</dt>
    <dd className="font-semibold">{available||['UPCOMING','AWAITING_SOURCE'].includes(key)||key==='PLANNED_NON_PARTICIPATION'&&execution.statuses[key]>0?execution.statuses[key]+'건':'미연동'}</dd>
   </div>)}
  </dl>
  <details className="performance-basis">
   <summary className="cursor-pointer font-semibold">집계 기준·제외 항목</summary>
   <div className="mt-3 grid gap-2 text-slate-700">
    <p>실제 참여가 확인된 구간의 실행을 한 건으로 셉니다. 여러 기기와 자정을 넘긴 기록은 같은 실행으로 묶고, 방문 기록만으로 수행 완료를 판정하지 않습니다.</p>
    <p>소요시간 초과는 당시 고정 계획보다 오래 수행한 경우입니다. 시작 지연은 별도로 집계합니다.</p>
    {execution.plansWithNonParticipants>0&&<p>계획 미참여 인원이 명시된 실행 {execution.plansWithNonParticipants}건</p>}
    <p>불가율에는 결과를 확인한 수행 완료와 실행 불가를 포함합니다. 일부 수행·계획 미참여·기록 누락은 따로 표시합니다.</p>
    <p>{available?`참여 확인 수행 ${execution.participantExecutions}건 (실행별 인원 합계 ${execution.participantSamples}명) · 결과 확인 ${execution.outcomeSamples}건 · 시간 비교 ${execution.timeSamples}건`:'실제 참여자와 수행 결과가 연결되면 확인 표본과 지표를 표시합니다.'}</p>
    {execution.lateStarts!==null&&<p>시작 지연 {execution.lateStarts}건 / 시작 시각 비교 {execution.startSamples}건</p>}
    {exclusionKeys.some(key=>execution.exclusions[key]>0)&&<ul className="grid gap-1">
     {exclusionKeys.filter(key=>execution.exclusions[key]>0).map(key=><li key={key}>{executionExclusions[key]} {execution.exclusions[key]}건</li>)}
    </ul>}
    <p>예정일을 확인할 수 없는 배치와 검토용·초안은 실행 분모에서 제외합니다. 계획·자료 점검 건수는 실행 세부 조건을 적용하기 전 범위에서 확인합니다.</p>
   </div>
  </details>
 </section>;
}

function PerformanceFilters({filters,versions,options,disabled,onApply,entityId}:{
 filters:Filters;versions:number[];options?:CatalogExecutionPerformance['options'];disabled:boolean;onApply:(filters:Filters)=>void;entityId:string;
}){
 const [draft,setDraft]=useState(filters),[error,setError]=useState('');
 function submit(event:FormEvent){
  event.preventDefault();
  const parsed=catalogPerformanceInput.safeParse({...draft,executionType:draft.executionType||undefined,placeId:draft.placeId||undefined,entityId,version:draft.version?Number(draft.version):undefined,from:draft.from||undefined,to:draft.to||undefined});
  if(!parsed.success){setError('시작일과 종료일, 조회 기준을 확인해주세요.');return;}
  setError('');onApply(draft);
 }
 return <DatasetSearchSection className="performance-filters" onSubmit={submit} title="조회 조건" label="실측·지표 조회 조건">
  <div className="performance-filter-primary">
   <label className="grid gap-1 text-sm">시작일<input className={control} type="date" value={draft.from} onChange={e=>setDraft({...draft,from:e.target.value})}/></label>
   <label className="grid gap-1 text-sm">종료일<input className={control} type="date" value={draft.to} onChange={e=>setDraft({...draft,to:e.target.value})}/></label>
   <label className="grid gap-1 text-sm">원본 버전<AppSelect aria-label="원본 버전" className={control} value={draft.version} onChange={e=>setDraft({...draft,version:e.target.value})}>
    <option value="">모든 버전</option>
    {draft.version&&!versions.includes(Number(draft.version))&&<option value={draft.version}>v{draft.version} · 선택 기준</option>}
    {versions.map(v=><option key={v} value={v}>v{v}</option>)}
   </AppSelect></label>
   <label className="grid gap-1 text-sm">조회 시간대<AppSelect aria-label="조회 시간대" className={control} value={draft.zone} onChange={e=>setDraft({...draft,zone:e.target.value})}>
    {Object.entries(zones).map(([value,label])=><option value={value} key={value}>{label}</option>)}
   </AppSelect></label>
   <DatasetButton type="submit" variant="primary" disabled={disabled}>조회</DatasetButton>
  </div>
  <details className="performance-filter-extra" >
   <summary className="dataset-search-disclosure">실측 상세 조건{[draft.executionType,draft.placeId,draft.participation!=='ALL'?draft.participation:'',draft.evidenceSource!=='ALL'?draft.evidenceSource:''].filter(Boolean).length>0&&<span>조건 설정됨</span>}</summary>
   <p className="performance-muted">실행 지표에만 적용 · 저장 사용본·확정서는 기간과 버전 기준</p>
   <div className="performance-filter-grid">
   <label className="grid gap-1 text-sm">실행 유형<AppSelect aria-label="실행 유형" className={control} value={draft.executionType} onChange={e=>setDraft({...draft,executionType:e.target.value})}>
    <option value="">전체 유형</option>
    {draft.executionType&&!options?.types.includes(draft.executionType)&&<option value={draft.executionType}>{typeLabel(draft.executionType)} · 선택 조건</option>}
    {options?.types.map(type=><option key={type} value={type}>{typeLabel(type)}</option>)}
   </AppSelect></label>
   <label className="grid gap-1 text-sm">계획 장소<AppSelect aria-label="계획 장소" className={control} value={draft.placeId} onChange={e=>setDraft({...draft,placeId:e.target.value})}>
    <option value="">전체 장소</option>
    {draft.placeId&&!options?.places.some(place=>place.id===draft.placeId)&&<option value={draft.placeId}>선택한 장소 · 현재 범위에 없음</option>}
    {options?.places.map(place=><option key={place.id} value={place.id}>{place.name}</option>)}
   </AppSelect></label>
   <label className="grid gap-1 text-sm">계획 참여<AppSelect aria-label="계획 참여" className={control} value={draft.participation} onChange={e=>setDraft({...draft,participation:e.target.value})}>
    <option value="ALL">전체 참여 범위</option><option value="ASSIGNED">참여 인원 지정</option>
    <option value="NON_PARTICIPANTS">계획 미참여 있음</option><option value="UNKNOWN">참여 범위 미정</option>
   </AppSelect></label>
   <label className="grid gap-1 text-sm">자료 출처<AppSelect aria-label="자료 출처" className={control} value={draft.evidenceSource} onChange={e=>setDraft({...draft,evidenceSource:e.target.value})}>
    <option value="ALL">전체 자료</option><option value="PLAN">저장 계획만</option><option value="OUTCOME">실행 결과 연결</option>
   </AppSelect></label>
   </div><p className="performance-muted">사용본은 생성일, 확정서는 발행일 기준입니다. 같은 사용본의 여러 개정은 한 건으로 셉니다.</p><DatasetButton type="submit" disabled={disabled}>이 조건으로 조회</DatasetButton>
  </details>
  {error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}

 </DatasetSearchSection>;
}

function Metric({label,metric,children}:{label:string;metric:CatalogPerformanceMetric;children?:ReactNode}){
 const confirmed=metric.count!==null;
 return <div className="performance-metric" data-state={metric.state}>
  <h3 className="text-sm font-semibold text-slate-600">{label}</h3>
  <p className={'font-semibold '+(confirmed?'text-xl text-slate-900':metric.state==='FAILED'?'text-base text-rose-800':'text-base text-slate-600')}>
   {confirmed?`${metric.count}건`:performanceStatusLabels[metric.state]}
  </p>
  <details className="performance-metric-basis"><summary>연결 근거</summary><p>{metric.message}</p>{children}</details>
 </div>;
}
