import {useEffect,useState}from'react';
import{DatasetCard as Card,DatasetButton}from'../../features/dataset/ui';
type Row=Record<string,any>;
export function TelemetryGeometry({ rows }: {
    rows: Row[];
}) {
    const points = rows.flatMap(r => (r.evidence?.events ?? []).flatMap((e: Row) => e.points ?? [])).filter((p: Row) => typeof p.lat === 'number' && typeof p.lng === 'number' && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180);
    if (!points.length)
        return <p>지도 표시로 선택한 유효 좌표가 없습니다.</p>;
    const xs = points.map((p: Row) => p.lng), ys = points.map((p: Row) => p.lat), x0 = Math.min(...xs), y0 = Math.min(...ys), dx = Math.max(...xs) - x0 || 1, dy = Math.max(...ys) - y0 || 1;
    return <Card className="my-4 p-4"><h2>선택 좌표 도식</h2><p>배경 지도·길찾기 미연동. 분석 선택과 지도 표시는 독립적입니다.</p><svg role="img" aria-label="선택한 방문의 원시 좌표 도식" viewBox="0 0 600 240" className="h-60 w-full bg-slate-50">{points.map((p: Row, i: number) => <circle key={`${p.eventId}:${i}`} cx={20 + (p.lng - x0) / dx * 560} cy={220 - (p.lat - y0) / dy * 200} r="3" fill="#6556a8"><title>{p.eventId} · 정확도 {p.accuracyM ?? '미확인'}m</title></circle>)}</svg></Card>;
}

export function TelemetryReplay({chunks}:{chunks:Row[]}){
 const [index,setIndex]=useState(0),[playing,setPlaying]=useState(false);const current=chunks[Math.min(index,Math.max(0,chunks.length-1))];
 useEffect(()=>{if(!playing)return;const timer=window.setInterval(()=>setIndex(i=>{if(i>=chunks.length-1){setPlaying(false);return i;}return i+1;}),1000);return()=>window.clearInterval(timer);},[playing,chunks.length]);
 if(!current)return <p>재생할 유효 원시 구간이 없습니다.</p>;
 return <section><h3>근거 구간 재생</h3><p>{index+1}/{chunks.length} · {{MOVE:'이동 근거',GAP:'기록 공백',STOP_CANDIDATE:'정차 후보'}[current.kind as string]??current.kind} · {new Date(current.start).toISOString()} ~ {new Date(current.end).toISOString()}</p><p>{current.kind==='GAP'?'공백은 이동 선으로 연결하지 않습니다.':current.kind==='STOP_CANDIDATE'?'정차 후보는 사유·분리 확인 전 이동시간에서 차감하지 않습니다.':'실제 수집된 두 좌표 사이 근거입니다.'}</p><input aria-label="재생 구간" type="range" min="0" max={chunks.length-1} value={index} onChange={e=>{setPlaying(false);setIndex(Number(e.target.value));}}/><DatasetButton onClick={()=>{if(index===chunks.length-1)setIndex(0);setPlaying(!playing);}}>{playing?'일시정지':'재생'}</DatasetButton>{current.kind!=='GAP'&&<TelemetryGeometry rows={[{evidence:{events:[{points:current.points}]}}]}/>}</section>;
}
