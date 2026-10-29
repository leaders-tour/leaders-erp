import { useState } from 'react';
import { gql, useQuery } from '@apollo/client';
import { Link } from 'react-router-dom';
import { TelemetryGeometry } from './TelemetryGeometry';
import { DatasetButton } from '../../features/dataset/ui';
const QUERY=gql`query PlaceTelemetryLayers($filters:JSON!){catalogTelemetryWorkspace(filters:$filters)}`;
export function TelemetryPlaceLayers({regionId}:{regionId:string}){
 const [layers,setLayers]=useState<string[]>([]),[guide,setGuide]=useState('');
 const query=useQuery(QUERY,{variables:{filters:regionId?{regionId}:{}},skip:!layers.length,fetchPolicy:'network-only'});
 const data=query.data?.catalogTelemetryWorkspace,rows:any[]=data?.occurrences??[],segments:any[]=data?.segments??[];
 const guides:string[]=[...new Set<string>(rows.flatMap(r=>(r.evidence?.events??[]).map((e:any)=>e.sourceUserId).filter((id:any)=>typeof id==='string')))];
 const matching=rows.filter(r=>!guide||(r.evidence?.events??[]).some((e:any)=>e.sourceUserId===guide));
 const displayed=[...(layers.includes('field')||layers.includes('guide')?matching:[]),...(layers.includes('routes')?segments.filter(s=>!guide||matching.some(r=>r.id===s.fromOccurrenceId||r.id===s.toOccurrenceId)).map(s=>({id:s.id,evidence:{events:[{points:s.content.rawPath}]}})):[])];
 return <section className="my-3 border-t py-3"><h3>현장 근거 레이어</h3>{[['routes','경로'],['field','현장 방문'],['guide','가이드 원천']].map(([id,label])=><label key={id} className="mr-4"><input type="checkbox" checked={layers.includes(id!)} onChange={e=>setLayers(v=>e.target.checked?[...v,id!]:v.filter(k=>k!==id))}/>{label}</label>)}{layers.includes('guide')&&<label>가이드 원천 ID<select value={guide} onChange={e=>setGuide(e.target.value)}><option value="">전체</option>{guides.map(id=><option key={id}>{id}</option>)}</select></label>}{query.loading&&<p role="status">현장 근거 조회 중…</p>}{query.error&&<p role="alert">{query.error.message}<DatasetButton onClick={()=>void query.refetch()}>다시 조회</DatasetButton></p>}{layers.length>0&&<><p>채택한 장소 분류에 연결된 원시 근거입니다. 가이드 이름·기기는 추측하지 않습니다. 배경 지도는 미연동이며 좌표 도식으로 표시합니다.</p><TelemetryGeometry rows={displayed}/><Link to="/dataset/telemetry">방문·이동 검토 열기</Link></>}</section>;
}
