import {useState} from 'react';
import {Link} from 'react-router-dom';
import {performanceStatusLabels,type CatalogExecutionPerformance,type CatalogExecutionRow,type CatalogPerformanceInput,type CatalogPerformanceReport} from '@tour/validation';
import {DatasetButton} from '../../features/dataset/ui';

type FieldEvidence=CatalogPerformanceReport['linkedEvidence']['field'];
type ListFilter=NonNullable<CatalogPerformanceInput['executionList']>;
export const executionStatuses={
 COMPLETED:'수행 완료',UNABLE:'실행 불가',PLANNED_NON_PARTICIPATION:'계획 미참여',MISSING:'기록 누락',
 PARTIAL:'일부 수행',IN_PROGRESS:'진행 중',REMOVED:'계획 제외',SUBSTITUTED:'대체 일정',
 UPCOMING:'예정',AWAITING_SOURCE:'결과 미연동',PLAN_END_UNKNOWN:'예정 종료 확인 필요',REVIEW:'결과 충돌',
} satisfies Record<CatalogExecutionRow['status'],string>;
const filters:Record<ListFilter,string>={
 ALL:'전체',COMPLETED:'수행',UNABLE:'불가',UNCONFIRMED:'미확인',TIME:'시간 비교',DELAY:'소요시간 초과',OUTCOMES:'결과 확인',
};
const stopReasons:Record<string,string>={MEAL:'식사',SIGHTSEEING:'관람',FUEL:'주유',TRAFFIC:'교통',UNCLASSIFIED:'미분류',OTHER:'기타'};
const card='grid min-w-0 content-start gap-3 rounded-xl border border-slate-200 bg-white p-4';
const rowKey=(row:CatalogExecutionRow)=>JSON.stringify([row.useId,row.revision,row.executionId]);
const number=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:1});
const duration=(value:number|null|undefined)=>value==null?'미확인':number.format(value)+'분';
const participants=(value:number|null|undefined)=>value==null?'미확인':value+'명';
const resultLabel=(row:CatalogExecutionRow)=>(row.durationDelta??0)>0?'수행 · 소요시간 초과':executionStatuses[row.status];

export function ElementExecutionRecords({execution,field,zone,filter,onFilter}:{
 execution:CatalogExecutionPerformance;field:FieldEvidence;zone:string;filter:ListFilter;onFilter:(filter:ListFilter,page?:number)=>void;
}){
 const [selectedKey,setSelectedKey]=useState<string|null>(null);
 const {rows,total,page,pages}=execution.records;
 const selected=rows.find(row=>rowKey(row)===selectedKey)??rows[0];
 const day=new Intl.DateTimeFormat('ko-KR',{timeZone:zone,month:'2-digit',day:'2-digit'});
 const sourceAvailable=execution.sourceState!=='UNINTEGRATED';
 const {statuses}=execution;
 const counts:Partial<Record<ListFilter,number>>={ALL:execution.planned,
  ...(sourceAvailable?{COMPLETED:statuses.COMPLETED,UNABLE:statuses.UNABLE}:{}),
  UNCONFIRMED:statuses.MISSING+statuses.AWAITING_SOURCE+statuses.PLAN_END_UNKNOWN+statuses.REVIEW};
 const tabs:ListFilter[]=['ALL','COMPLETED','UNABLE','UNCONFIRMED'];
 if(!tabs.includes(filter))tabs.push(filter);
 return <div id="execution-records" tabIndex={-1} className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
  <section className={card} aria-labelledby="execution-records-title">
   <div className="flex flex-wrap items-baseline justify-between gap-2">
    <h2 id="execution-records-title" className="text-lg font-semibold">실행 기록</h2>
    <p className="text-sm text-slate-600">{execution.planState==='VALUE'?`집계 대상 ${execution.planned}건`:performanceStatusLabels[execution.planState]}</p>
   </div>
   <div className="flex flex-wrap gap-2" aria-label="실행 목록 상태 필터">
    {tabs.map(value=><DatasetButton key={value} variant={filter===value?'primary':'outline'} aria-pressed={filter===value}
     onClick={()=>onFilter(value)}>{filters[value]}{execution.planState==='VALUE'&&counts[value]!==undefined?' '+counts[value]:''}</DatasetButton>)}
   </div>
   <p className="text-sm text-slate-600">목록 조건 · {filters[filter]} · 상단 지표는 조회 범위 전체 기준</p>
   {rows.length===0&&<p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-700">
    {!sourceAvailable&&['COMPLETED','UNABLE','TIME','DELAY','OUTCOMES'].includes(filter)?'실행 결과가 연결되면 이 목록에서 근거를 확인할 수 있습니다.'
     :execution.planState==='VALUE'?'목록 조건에 해당하는 실행이 없습니다.':performanceStatusLabels[execution.planState]}
   </p>}
   {rows.length>0&&<div className="overflow-x-auto">
    <table className="w-full min-w-[31rem] text-left text-sm">
     <thead className="bg-slate-50 text-slate-600"><tr>{['예정일 · 실행','계획 참여','예정','실제','진행 결과','자료 상태'].map(label=>
      <th key={label} scope="col" className="px-2 py-2 font-medium">{label}</th>)}</tr></thead>
     <tbody className="divide-y divide-slate-100">{rows.map(row=><tr key={rowKey(row)} className={row===selected?'bg-violet-50':''}>
      <th scope="row" className="px-2">
       <button type="button" className="min-h-11 text-left text-violet-800 underline" onClick={()=>setSelectedKey(rowKey(row))} aria-pressed={row===selected}
        aria-label={`${row.useName} 실행 ${row.executionId} 근거 보기`}>
        {day.format(new Date(row.plannedStart))}<span className="block text-xs font-normal">{row.executionId.slice(0,12)}</span>
       </button>
      </th>
      <td className="p-2">{participants(row.plannedParticipants)}</td><td className="p-2">{duration(row.plannedMinutes)}</td>
      <td className="p-2">{duration(row.actual?.minutes)}</td><td className="p-2">{resultLabel(row)}</td>
      <td className="p-2">{row.actual?'실행 결과 연결':'저장 계획'}</td>
     </tr>)}</tbody>
    </table>
   </div>}
   {pages>1&&<div className="flex flex-wrap items-center justify-end gap-2">
    <DatasetButton disabled={page===1} onClick={()=>onFilter(filter,page-1)}>이전 실행</DatasetButton>
    <span className="text-sm">{page} / {pages} · 목록 {total}건</span>
    <DatasetButton disabled={page===pages} onClick={()=>onFilter(filter,page+1)}>다음 실행</DatasetButton>
   </div>}
  </section>
  <section className={card} aria-labelledby="execution-detail-title" aria-live="polite">
   <h2 id="execution-detail-title" className="text-lg font-semibold">선택 기록의 근거</h2>
   {selected?<ExecutionDetail row={selected} field={field} zone={zone} sourceAvailable={sourceAvailable}/>:<p className="text-sm text-slate-600">목록에 실행이 있으면 예정·실제와 자료 출처를 확인할 수 있습니다.</p>}
  </section>
 </div>;
}

function ExecutionDetail({row,field,zone,sourceAvailable}:{row:CatalogExecutionRow;field:FieldEvidence;zone:string;sourceAvailable:boolean}){
 const fieldStops=field.stops[rowKey(row)]??[];
 const clock=new Intl.DateTimeFormat('ko-KR',{timeZone:zone,month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const format=(value:string|null|undefined)=>value?clock.format(new Date(value)):'미확인';
 const signed=(value:number)=>(value>0?'+':'')+number.format(value);
 const delta=(value:number|null)=>value===null?'비교 자료 없음':signed(value)+'분';
 const relative=row.durationDelta!==null&&row.plannedMinutes? ` (${signed(100*row.durationDelta/row.plannedMinutes)}%)`:'';

 return <>
  <div>
   <p className="font-semibold">{row.useName} · {resultLabel(row)}</p>
   <p className="mt-1 break-all text-xs text-slate-600">실행 {row.executionId} · 원본 {row.elementVersion===null?'미확인':'v'+row.elementVersion} · 사용본 개정 {row.revision}</p>
  </div>
  <dl className="grid gap-2 rounded-lg bg-slate-50 p-3 text-sm">
   <div><dt className="font-semibold">당시 예정</dt><dd>{format(row.plannedStart)} → {format(row.plannedEnd)} · {duration(row.plannedMinutes)}</dd></div>
   <div><dt className="font-semibold">실제</dt><dd>{row.actual?`${format(row.actual.start)} → ${format(row.actual.end)} · ${duration(row.actual.minutes)}`:sourceAvailable?'자료 없음':'미연동'}</dd></div>
   <div><dt className="font-semibold">예정 대비 차이</dt><dd>소요시간 {delta(row.durationDelta)}{relative} · 시작 시각 {delta(row.startDelta)}</dd></div>
  </dl>
  <dl className="grid gap-2 text-sm">
   <div><dt className="font-semibold">참여 범위</dt><dd>계획 {participants(row.plannedParticipants)} · 실제 {participants(row.actual?.participants)}
    {row.plannedNonParticipants>0?` · 계획 미참여 ${row.plannedNonParticipants}명`:''}</dd></div>
   <div><dt className="font-semibold">장소 근거</dt><dd>{row.places.length?row.places.map(place=>`${place.name} v${place.version}`).join(' · '):'저장 계획의 장소 근거 없음'}</dd></div>
   <div><dt className="font-semibold">결과와 출처</dt><dd>{row.actual?'연결된 실행 결과':sourceAvailable?'연결된 결과 없음':'실행 결과 미연동'}
    {row.actual?.reason?` · ${row.actual.reason}`:''}{row.visitEvidence?' · 연결된 방문 근거 있음':''}</dd></div>
   <div><dt className="font-semibold">집계 포함</dt><dd>계획 실행 · 시간 비교 {row.timeSample?'포함':'제외'} · 수행 결과 {row.outcomeSample?'포함':'제외'}</dd></div>
  </dl>
  <details className="rounded-lg bg-slate-50 p-3 text-sm">
   <summary className="cursor-pointer font-semibold">현장 정차 근거 {fieldStops.length>0&&`${fieldStops.length}건`}</summary>
   {field.state==='FAILED'?<p className="mt-2">정차 근거 조회 실패</p>:fieldStops.length===0?<p className="mt-2">연결된 확인 정차가 없습니다.</p>:
    <ul className="mt-2 space-y-2">{fieldStops.map(stop=><li key={JSON.stringify([stop.segmentId,stop.stopId])} className="break-words">
     {stopReasons[stop.reason]??'정차'} · {format(stop.start)} → {format(stop.end)}
     <span className="block break-all text-slate-600">관측 구간 {stop.segmentId} · 개정 {stop.revision}</span>
    </li>)}</ul>}
  </details>
  <Link className="inline-flex min-h-11 items-center font-medium text-violet-700 underline"
   to={'/dataset/versions?'+new URLSearchParams({useId:row.useId,revision:String(row.revision),focus:JSON.stringify(row.placementPath)})}>저장 개정 확인</Link>
 </>;
}
