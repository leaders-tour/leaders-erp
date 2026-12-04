import { AppSelect } from '../../components/AppSelect';
import {useState,type ReactNode} from 'react';
import {positionModeLabels} from '../../features/dataset/usage-display';
import {datasetControlClass,DatasetButton} from '../../features/dataset/ui';

type Position={mode:string;id?:string};
const otherModes=Object.fromEntries(Object.entries(positionModeLabels).filter(([mode])=>!['FIXED','DEFERRED'].includes(mode)));
export function ElementPositionControl({label,value,allowSameStart,onChange,places,onNewPlace,children}:{label:string;value:Position;allowSameStart:boolean;onChange:(value:Position)=>void;places:Array<{id:string;label:string}>;onNewPlace:()=>void;children:ReactNode}){
 const [search,setSearch]=useState('');
 const other=!['FIXED','DEFERRED','UNSET'].includes(value.mode);
 const selected=value.mode==='FIXED'?value.id??'':'';
 const rows=places.filter(row=>row.id===selected||row.label.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
 return <div className="element-position-control">
  {other&&<p className="element-position-current">현재 연결 · {positionModeLabels[value.mode as keyof typeof positionModeLabels]??value.mode}</p>}
  {value.mode==='DEFERRED'&&<p className="text-xs text-slate-500">이 활동을 일정에 넣은 뒤 장소를 정합니다.</p>}
  <input type="search" aria-label={`${label} 검색`} placeholder="장소 이름 검색" className={datasetControlClass+' !w-full !h-11'} value={search} onChange={e=>setSearch(e.target.value)}/>
  <AppSelect aria-label={`${label} 대상`} className={datasetControlClass+' !w-full !h-11'} value={selected} onChange={e=>{if(e.target.value){onChange({mode:'FIXED',id:e.target.value});setSearch('');}}}>
   <option value="">{rows.length?'장소 선택':'검색 결과 없음'}</option>
   {selected&&!places.some(row=>row.id===selected)&&<option value={selected}>기존 연결 · 조회 필요</option>}
   {rows.map(row=><option key={row.id} value={row.id}>{row.label}</option>)}
  </AppSelect>
  <div className="element-position-links">
   <DatasetButton aria-pressed={value.mode==='DEFERRED'} onClick={()=>onChange({mode:'DEFERRED'})}>{positionModeLabels.DEFERRED}</DatasetButton>
   <DatasetButton onClick={onNewPlace}>+ 새 장소 등록</DatasetButton>
  </div>
  <details className="element-position-more" open={other||undefined}>
   <summary>다른 방식으로 연결</summary>
   <label className="grid gap-2 text-sm">연결할 위치
    <AppSelect aria-label={`${label} 연결 기준`} className={datasetControlClass+' !w-full !h-11'} value={Object.hasOwn(otherModes,value.mode)?value.mode:''} onChange={e=>{if(e.target.value)onChange({mode:e.target.value});}}>
     <option value="">연결 기준 선택</option>{Object.entries(otherModes).filter(([mode])=>mode!=='SAME_START'||allowSameStart).map(([mode,text])=><option key={mode} value={mode}>{text}</option>)}
    </AppSelect>
   </label>
   {children}
  </details>
 </div>;
}
