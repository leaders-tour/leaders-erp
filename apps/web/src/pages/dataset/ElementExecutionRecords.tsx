import {DatasetListHeading} from '../../features/dataset/DatasetListHeading';
import {BulkIcon} from './BulkWorkspaceUi';

import {useState} from 'react';
import {Link} from 'react-router-dom';
import {performanceStatusLabels,type CatalogExecutionPerformance,type CatalogExecutionRow,type CatalogPerformanceInput,type CatalogPerformanceReport} from '@tour/validation';
import { DatasetTable, DatasetPagination} from '../../features/dataset/ui';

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
const rowKey=(row:CatalogExecutionRow)=>JSON.stringify([row.useId,row.revision,row.executionId]);
const number=new Intl.NumberFormat('ko-KR',{maximumFractionDigits:1});
const duration=(value:number|null|undefined)=>value==null?'미확인':number.format(value)+'분';
const participants=(value:number|null|undefined)=>value==null?'미확인':value+'명';
const resultLabel=(row:CatalogExecutionRow)=>(row.durationDelta??0)>0?'수행 · 소요시간 초과':executionStatuses[row.status];

export function ElementExecutionRecords({execution,field,zone,filter,onFilter}:{
 execution:CatalogExecutionPerformance;field:FieldEvidence;zone:string;filter:ListFilter;onFilter:(filter:ListFilter,page?:number)=>void;
}){
 const [selectedKey,setSelectedKey]=useState<string|null>(null);
 const {rows,total,page}=execution.records;
 const selected=rows.find(row=>rowKey(row)===selectedKey)??rows[0];
 const day=new Intl.DateTimeFormat('ko-KR',{timeZone:zone,month:'2-digit',day:'2-digit'});
 const sourceAvailable=execution.sourceState!=='UNINTEGRATED';
 const {statuses}=execution;
 const counts:Partial<Record<ListFilter,number>>={ALL:execution.planned,
  ...(sourceAvailable?{COMPLETED:statuses.COMPLETED,UNABLE:statuses.UNABLE}:{}),
  UNCONFIRMED:statuses.MISSING+statuses.AWAITING_SOURCE+statuses.PLAN_END_UNKNOWN+statuses.REVIEW};
 const tabs:ListFilter[]=['ALL','COMPLETED','UNABLE','UNCONFIRMED'];
 if(!tabs.includes(filter))tabs.push(filter);
 return <div id="execution-records" tabIndex={-1} className={'performance-records'+(selected?' has-detail':'')}>
  <section className="performance-panel performance-record-list" aria-labelledby="execution-records-title">
   <DatasetListHeading titleId="execution-records-title" title="실행 기록" count={execution.planState==='VALUE'?total+'건':performanceStatusLabels[execution.planState]}
     mode="filter" groupLabel="실행 목록 상태 필터" value={filter} onChange={value=>onFilter(value)}
     choices={tabs.map(value=>({value,label:filters[value]+(execution.planState==='VALUE'&&counts[value]!==undefined?' '+counts[value]:'')}))}/>
   <p className="performance-muted performance-list-note">목록만 필터링 · 상단 지표는 전체 조회 기준</p>
   {rows.length===0&&<p className="performance-empty">
    {!sourceAvailable&&['COMPLETED','UNABLE','TIME','DELAY','OUTCOMES'].includes(filter)?'실행 결과가 연결되면 이 목록에서 근거를 확인할 수 있습니다.'
     :execution.planState==='VALUE'?'목록 조건에 해당하는 실행이 없습니다.':performanceStatusLabels[execution.planState]}
   </p>}
   {rows.length>0&&<div className="performance-table-scroll dataset-list-scroll">
    <DatasetTable scroll="parent" className="performance-record-table"><caption className="sr-only">실행별 당시 예정·실제 시간과 진행 결과</caption>
     <thead className="bg-slate-50 text-slate-600"><tr>{['예정일 · 실행','계획 참여','예정','실제','진행 결과','자료 상태'].map(label=>
      <th key={label} scope="col" className="px-2 py-2 font-medium">{label}</th>)}</tr></thead>
     <tbody className="divide-y divide-slate-100">{rows.map(row=><tr key={rowKey(row)} data-selected={row===selected}>
      <th scope="row" className="px-2">
       <button type="button" className="performance-record-open dataset-row-title" onClick={()=>setSelectedKey(rowKey(row))} aria-pressed={row===selected}
        aria-label={`${row.useName} 실행 ${row.executionId} 근거 보기`}>
        {day.format(new Date(row.plannedStart))}<small className="block">{row.executionId.slice(0,12)}</small>
       </button>
      </th>
      <td className="p-2">{participants(row.plannedParticipants)}</td><td className="p-2">{duration(row.plannedMinutes)}</td>
      <td className="p-2">{duration(row.actual?.minutes)}</td><td className="p-2">{resultLabel(row)}</td>
      <td className="p-2">{row.actual?'실행 결과 연결':'저장 계획'}</td>
     </tr>)}</tbody>
    </DatasetTable>
   </div>}
   {total > 0 && <DatasetPagination label="실행 목록" page={page} total={total} pageSize={6} unit="건" onPageChange={page => onFilter(filter, page)}/>}
  </section>
  {selected&&<section className="performance-panel performance-record-detail" aria-labelledby="execution-detail-title" aria-live="polite">
   <h2 id="execution-detail-title" className="text-lg font-semibold">선택 기록의 근거</h2>
   <ExecutionDetail row={selected} field={field} zone={zone} sourceAvailable={sourceAvailable}/>
  </section>}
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
   <h3>{row.useName}</h3><span className="performance-result" data-status={row.status}>{resultLabel(row)}</span>
   <p className="performance-muted">원본 {row.elementVersion===null?'미확인':'v'+row.elementVersion} · 저장 사용본 개정 {row.revision}</p>
  </div>
  <dl className="performance-time-compare">
   <div><dt className="font-semibold">당시 예정</dt><dd>{format(row.plannedStart)} → {format(row.plannedEnd)} · {duration(row.plannedMinutes)}</dd></div>
   <div><dt className="font-semibold">실제</dt><dd>{row.actual?`${format(row.actual.start)} → ${format(row.actual.end)} · ${duration(row.actual.minutes)}`:sourceAvailable?'자료 없음':'미연동'}</dd></div>
   <div className="performance-time-delta"><dt>차이</dt><dd>소요시간 {delta(row.durationDelta)}{relative}<small>시작 시각 {delta(row.startDelta)}</small></dd></div>
  </dl>
  <dl className="performance-facts">
   <div><dt className="font-semibold">참여 범위</dt><dd>계획 {participants(row.plannedParticipants)} · 실제 {participants(row.actual?.participants)}
    {row.plannedNonParticipants>0?` · 계획 미참여 ${row.plannedNonParticipants}명`:''}</dd></div>
   <div><dt className="font-semibold">장소 근거</dt><dd>{row.places.length?row.places.map(place=>`${place.name} v${place.version}`).join(' · '):'저장 계획의 장소 근거 없음'}</dd></div>
   <div><dt className="font-semibold">결과와 출처</dt><dd>{row.actual?'연결된 실행 결과':sourceAvailable?'연결된 결과 없음':'실행 결과 미연동'}
    {row.actual?.reason?` · ${row.actual.reason}`:''}{row.visitEvidence?' · 연결된 방문 근거 있음':''}</dd></div>
   <div><dt className="font-semibold">집계 포함</dt><dd>계획 실행 · 시간 비교 {row.timeSample?'포함':'제외'} · 수행 결과 {row.outcomeSample?'포함':'제외'}</dd></div>
  </dl>
  <details className="performance-basis">
   <summary className="cursor-pointer font-semibold">현장 정차 근거 {fieldStops.length>0&&`${fieldStops.length}건`}</summary>
   {field.state==='FAILED'?<p className="mt-2">정차 근거 조회 실패</p>:fieldStops.length===0?<p className="mt-2">연결된 확인 정차가 없습니다.</p>:
    <ul className="mt-2 space-y-2">{fieldStops.map(stop=><li key={JSON.stringify([stop.segmentId,stop.stopId])} className="break-words">
     {stopReasons[stop.reason]??'정차'} · {format(stop.start)} → {format(stop.end)}
     <span className="block break-all text-slate-600">관측 구간 {stop.segmentId} · 개정 {stop.revision}</span>
    </li>)}</ul>}
  </details>
  <details className="performance-basis"><summary>실행·사용본 ID</summary><p className="performance-id">실행 {row.executionId}</p><p className="performance-id">사용본 {row.useId}</p></details>
  <Link className="performance-header-link"
   to={'/dataset/versions?'+new URLSearchParams({useId:row.useId,revision:String(row.revision),focus:JSON.stringify(row.placementPath)})}>당시 저장 계획 보기 <BulkIcon name="right"/></Link>
 </>;
}
