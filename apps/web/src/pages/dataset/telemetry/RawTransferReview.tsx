import {useEffect,useMemo,useRef,useState} from 'react';
import {gql,useLazyQuery} from '@apollo/client';
import type {TelemetryPoint} from '@tour/domain';
import {TelemetryMap,type MapPlace} from './TelemetryMap';
import {clock,day,minuteRange,type Occurrence,type Decision} from './types';
const QUERY=gql`query CatalogTelemetryRawTransferPreview($input:JSON!){catalogTelemetryRawTransferPreview(input:$input)}`;
export interface RawPair { id:string; from:Occurrence; to:Occurrence; start:number; end:number; }
export function rawTransferPairs(rows:Occurrence[]):RawPair[]{
    const groups=new Map<string,Occurrence[]>();
    for(const row of rows){const events=row.evidence?.events??[];if(events.length!==1||events[0]!.source!=='leadersteps.place_visits'||!events[0]!.sourceUserId)continue;const key=JSON.stringify([row.projectId,events[0]!.sourceUserId,row.context]);groups.set(key,[...(groups.get(key)??[]),row]);}
    return [...groups.values()].flatMap(group=>{group.sort((a,b)=>(a.evidence!.events[0]!.startedAt??Infinity)-(b.evidence!.events[0]!.startedAt??Infinity)||a.id.localeCompare(b.id));return group.slice(1).flatMap((to,index)=>{const from=group[index]!,start=from.evidence!.events[0]!.endedAt,end=to.evidence!.events[0]!.startedAt;return start!=null&&end!=null&&end>=start&&end-start<=86400000?[{id:from.id+':'+to.id,from,to,start,end}]:[];});});
}
export function displayTransferPoints(points:TelemetryPoint[],maxGap:number|undefined){
    const keep=new Set<number>([0,points.length-1]);const step=Math.max(1,Math.ceil(points.length/300));
    for(let i=0;i<points.length;i++){const p=points[i]!,before=points[i-1];if(i%step===0)keep.add(i);if(p.lat==null||p.lng==null||p.at==null||before&&(before.at==null||p.at<=before.at||maxGap==null||p.at-before.at>maxGap*60000))for(const k of [i-1,i,i+1])if(k>=0&&k<points.length)keep.add(k);}
    return points.filter((_,i)=>keep.has(i));
}
interface Evidence {state:string;points:TelemetryPoint[];rawPointCount:number;fromEvidence:number;toEvidence:number;}
export function RawTransferReview({rows,proposals,places,maxGap}:{rows:Occurrence[];proposals:Record<string,Decision|null>;places:MapPlace[];maxGap?:number}){
    const pairs=useMemo(()=>rawTransferPairs(rows),[rows]),[selected,setSelected]=useState(''),[evidence,setEvidence]=useState<Evidence|null>(null),[error,setError]=useState(''),[read,{loading}]=useLazyQuery(QUERY,{fetchPolicy:'network-only'}),sequence=useRef(0);
    const pair=pairs.find(p=>p.id===selected)??pairs[0];const key=pair?JSON.stringify([pair.id,pair.from.latestEvidence,pair.to.latestEvidence]):'';
    useEffect(()=>{const n=++sequence.current;setEvidence(null);setError('');if(!pair)return;void read({variables:{input:{fromOccurrenceId:pair.from.id,toOccurrenceId:pair.to.id}}}).then(r=>{if(n!==sequence.current)return;if(r.error)throw r.error;const value=r.data?.catalogTelemetryRawTransferPreview as Evidence;if(value.fromEvidence!==pair.from.latestEvidence||value.toEvidence!==pair.to.latestEvidence)throw Error('근거가 바뀌었습니다. 다시 조회해주세요.');setEvidence(value);}).catch(e=>{if(n===sequence.current)setError((e as Error).message);});return()=>{sequence.current++;};},[key,read]);
    if(!pairs.length)return null;
    const label=(r:Occurrence)=>r.decision?.place?.name??(proposals[r.id]?.auto.candidates[0]?.place.name?proposals[r.id]!.auto.candidates[0]!.place.name+' (후보)':'장소 미연결');
    const displayed=evidence?displayTransferPoints(evidence.points,maxGap):[];
    const gaps=evidence?.points.filter((p,i)=>i>0&&p.at!=null&&evidence.points[i-1]!.at!=null&&maxGap!=null&&p.at-evidence.points[i-1]!.at!>maxGap*60000).length??0;
    const ids=new Set(pair?[pair.from,pair.to].flatMap(r=>[r.decision?.placeId,...(proposals[r.id]?.auto.candidates.map(c=>c.place.id)??[])]).filter(Boolean):[]);
    return <section data-raw-transfer-review><div className="op-section-title"><h2>방문 사이 원시 이동 검토</h2><span className="op-badge amber">미확정 · {pairs.length}구간</span></div><p className="op-note">동일 여행팀·원천 기록자의 연속 방문 사이 GPS입니다. 장소 연결과 이동시간·거리 통계에는 아직 반영하지 않습니다.</p><div className="op-split"><div><TelemetryMap title={pair?`${day(pair.start)} ${clock(pair.start)}~${clock(pair.end)} · 원시 GPS`:'원시 이동'} places={places.filter(p=>ids.has(p.id))} points={displayed} selectedPlaceId="" onPlace={()=>{}} maxGap={maxGap}/>{loading&&<p role="status">원시 이동 근거를 읽는 중입니다…</p>}{error&&<p role="alert" className="op-feedback error">{error}</p>}{evidence&&<p className="op-muted">원시 GPS {evidence.rawPointCount}개 · 화면 표시 {displayed.length}개 · {maxGap==null?'공백 기준 미정':`${maxGap}분 초과 공백 ${gaps}개`} · 원시 자료 보존</p>}</div><aside className="op-panel"><h2>확인할 이동 구간</h2>{pairs.map((p,i)=><article className={'op-route-card '+(pair?.id===p.id?'is-selected':'')} key={p.id} data-raw-transfer-id={p.id} style={{borderLeftColor:'#7055e7'}}><button className="op-route-focus" type="button" onClick={()=>setSelected(p.id)} aria-pressed={pair?.id===p.id}>구간 {i+1} · {clock(p.start)} → {clock(p.end)}</button><p>{label(p.from)} → {label(p.to)}</p><p>방문 종료~다음 방문 시작 경과 {minuteRange({min:(p.end-p.start)/60000,max:(p.end-p.start)/60000})}</p><small>정차를 포함할 수 있으며 실제 운전시간으로 확정하지 않습니다.</small></article>)}</aside></div></section>;
}
