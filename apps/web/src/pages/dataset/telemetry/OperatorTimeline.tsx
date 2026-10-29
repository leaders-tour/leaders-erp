import { useEffect, useState } from 'react';
import { clock, type Segment } from './types';
export function OperatorTimeline({ segment, onCursor }: {
    segment: Segment;
    onCursor: (eventId: string) => void;
}) {
    const [index, setIndex] = useState(0), [playing, setPlaying] = useState(false);
    const chunks = segment.content.replay, current = chunks[Math.min(index, chunks.length - 1)];
    useEffect(() => { if (current?.points[1])
        onCursor(current.points[1].eventId); }, [index, segment.id]);
    useEffect(() => { if (!playing)
        return; const timer = window.setInterval(() => setIndex(i => { if (i >= chunks.length - 1) {
        setPlaying(false);
        return i;
    } return i + 1; }), 1000); return () => clearInterval(timer); }, [playing, chunks.length]);
    if (!current)
        return <p className="op-muted">재생할 연속 위치 기록이 없습니다.</p>;
    return <div className="op-timeline"><div className="op-timeline-row"><button className="op-button" onClick={() => { if (index >= chunks.length - 1)
        setIndex(0); setPlaying(!playing); }}>{playing ? 'Ⅱ 일시정지' : '▶ 재생'}</button><div className="op-timeline-track"><input aria-label="기록 재생 위치" type="range" min={0} max={Math.max(0, chunks.length - 1)} value={index} onChange={e => { setPlaying(false); setIndex(Number(e.target.value)); }}/><div><span>{clock(segment.content.departure.min)} 출발</span><span>{clock(segment.content.arrival.max)} 도착</span></div></div></div><p>{clock(current.start)}~{clock(current.end)} · {current.kind === 'GAP' ? 'GPS 기록 공백 · 실제 이동선 미확인' : current.kind === 'STOP_CANDIDATE' ? '정차 후보 구간 · 확인한 사유와 분리 여부는 별도 관리' : '실제 GPS 이동 근거'}</p></div>;
}
