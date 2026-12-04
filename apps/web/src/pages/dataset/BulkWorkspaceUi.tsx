import { DatasetSelectAll, DatasetReviewTable } from '../../features/dataset/ui';
import {Fragment, useState, type ReactNode} from 'react';
import {Link} from 'react-router-dom';
import type {BulkKind} from '@tour/validation';

export function BulkWorkspaceNav({kind,active,onNavigate}:{kind:BulkKind;active:'bulk'|'csv'|'history';onNavigate?:(to:string)=>boolean}) {
  const historyHref = `/dataset/history?bulkKind=${kind}`;
  return <nav className="bulk-workspace-nav dataset-tabs" aria-label="대량 관리 작업">
    <Link aria-current={active==='bulk'?'page':undefined} to={`/dataset/bulk?kind=${kind}`} onClick={e=>{if(onNavigate?.(`/dataset/bulk?kind=${kind}`)===false)e.preventDefault();}}>일괄 수정</Link>
    <Link aria-current={active==='csv'?'page':undefined} to={`/dataset/import?kind=${kind}`}>CSV 가져오기</Link>
    <Link aria-current={active==='history'?'page':undefined} to={historyHref} onClick={e=>{if(onNavigate?.(historyHref)===false)e.preventDefault();}}>전체 변경 이력</Link>
  </nav>;
}
interface ReviewRow {
  key:string; name:string; status:string; statusLabel:string;
  before:Record<string,unknown>; after:Record<string,unknown>; version?:string; message?:string|null;
  selected?:boolean; onSelect?:(selected:boolean)=>void;
}
export function BulkReviewTable({fileOnly=false,rows,label,display,detail,onOpen,onSelectPage,empty='검토할 행이 없습니다.'}:{
  fileOnly?:boolean;rows:ReviewRow[];label:(key:string)=>string;display:(value:unknown)=>string;
  detail?:(key:string)=>ReactNode;onOpen?:(key:string)=>void;onSelectPage?:(selected:boolean)=>void;empty?:string;
}) {
  const [opened,setOpened]=useState<string|null>(null);
  const selectable=rows.some(r=>r.onSelect);
  const fieldKeys=[...new Set(rows.flatMap(row=>[...Object.keys(row.before),...Object.keys(row.after)]))];
  const singleField=fieldKeys.length===1?fieldKeys[0]:undefined;
  return <div className="bulk-table-scroll"><DatasetReviewTable className="bulk-table bulk-review-table"><caption className="sr-only">{fileOnly?'CSV 파일 내용':'항목별 변경 전후와 검토 결과'}</caption><thead><tr>{selectable&&<th>{onSelectPage?<DatasetSelectAll label="CSV 현재 페이지 전체 적용 선택" total={rows.length} selected={rows.filter(row=>row.selected).length} onChange={checked=>onSelectPage(checked)}/>: '적용'}</th>}<th>이름</th>{!fileOnly&&<th>현재 원본 값{singleField&&<small>{label(singleField)}</small>}</th>}<th>{fileOnly?'파일에 입력한 값':'저장할 값'}{singleField&&<small>{label(singleField)}</small>}</th><th>상태</th><th>상세</th></tr></thead><tbody>{rows.map(row=><Fragment key={row.key}><tr data-status={row.status} data-selected={row.selected} data-active={!!detail && opened===row.key}>
    {selectable&&<td><input type="checkbox" aria-label={`CSV ${row.key}행 적용 선택`} checked={row.selected??false} onChange={e=>row.onSelect?.(e.target.checked)}/></td>}
    <td><strong>{row.name}</strong>{row.version&&<small>{row.version}</small>}</td>
    {!fileOnly&&<td><ChangeValues hideLabels={!!singleField} values={row.before} label={label} display={display}/></td>}
    <td className="bulk-after"><ChangeValues hideLabels={!!singleField} values={row.after} label={label} display={display}/></td>
    <td><span className="bulk-status" data-status={row.status}>{row.statusLabel}</span>{row.message&&<small className="bulk-row-message">{row.message}</small>}</td>
    <td><button type="button" className="bulk-detail-button bulk-icon-button" title={`${row.name} 상세`} aria-label={`${row.name} 상세`} aria-expanded={detail?opened===row.key:undefined} onClick={()=>onOpen?onOpen(row.key):setOpened(opened===row.key?null:row.key)}><BulkIcon name={onOpen?'right':'down'} className={opened===row.key?'is-open':undefined}/></button></td>
  </tr>{detail&&opened===row.key&&<tr><td colSpan={4 + Number(selectable) + Number(!fileOnly)}>{detail(row.key)}</td></tr>}</Fragment>)}</tbody></DatasetReviewTable>{!rows.length&&<p className="bulk-empty">{empty}</p>}</div>;
}
function ChangeValues({values,label,display,hideLabels}:{hideLabels?:boolean;values:Record<string,unknown>;label:(key:string)=>string;display:(value:unknown)=>string}) {
  const entries=Object.entries(values);
  return entries.length?<div className="bulk-value-list">{entries.slice(0,3).map(([key,value])=><div key={key}>{!hideLabels&&<small>{label(key)}</small>}<span>{display(value)}</span></div>)}{entries.length>3&&<small>외 {entries.length-3}개 · 상세에서 확인</small>}</div>:<span className="bulk-note">—</span>;
}

const iconPaths = {
  plus:<path d="M12 5v14M5 12h14"/>,
  close:<path d="m6 6 12 12M6 18 18 6"/>,
  trash:<><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7"/></>,
  refresh:<><path d="M20 4v6h-6M4 20v-6h6"/><path d="M5 9a7 7 0 0 1 12-4l3 5M4 14l3 5a7 7 0 0 0 12-4"/></>,
  reset:<><path d="M4 5v5h5M4 9a8 8 0 1 1 1 8"/></>,
  left:<path d="m14 6-6 6 6 6"/>,right:<path d="m10 6 6 6-6 6"/>,down:<path d="m6 9 6 6 6-6"/>,
  download:<><path d="M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5"/></>,
  more:<><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
} as const;
export function BulkIcon({name,className}:{name:keyof typeof iconPaths;className?:string}) {
  return <svg className={className} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{iconPaths[name]}</svg>;
}
