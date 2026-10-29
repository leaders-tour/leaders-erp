import { useState } from 'react';
import { clock, day, minuteRange, type Occurrence, type Segment } from './types';
export type CorrectionPlan = (operation: string, payload: Record<string, unknown>, title: string) => Promise<void>;
function localTime(at: number) { const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ulaanbaatar', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at), get = (key: string) => parts.find(p => p.type === key)?.value; return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`; }
function instant(value: string) { if (!value)
    return null; const n = Date.parse(value + '+08:00'); if (!Number.isFinite(n))
    throw Error('유효한 날짜와 시각을 입력해주세요.'); return n; }
export function TimeCorrection({ row, policyVersion, plan }: {
    row: Occurrence;
    policyVersion: number;
    plan: CorrectionPlan;
}) { const [a, setA] = useState(''), [d, setD] = useState(''), [error, setError] = useState(''); const raw = row.evidence?.events[0]; return <div className="op-correction"><p className="op-note">울란바토르 현지 시각 기준입니다. 확인한 시각만 입력하고 원시 기록은 그대로 보존합니다.</p><div className="op-correction-summary"><div><small>현재 도착 추정</small><b>{clock(row.decision?.arrival?.min)}~{clock(row.decision?.arrival?.max)}</b></div><div><small>현재 출발 추정</small><b>{clock(row.decision?.departure?.min)}~{clock(row.decision?.departure?.max)}</b></div></div><label>확인한 도착 시각<input aria-label="확인한 도착 시각" type="datetime-local" value={a} onChange={e => setA(e.target.value)}/></label><label>확인한 출발 시각<input aria-label="확인한 출발 시각" type="datetime-local" value={d} onChange={e => setD(e.target.value)}/></label><button className="op-button op-primary" disabled={!a && !d} onClick={() => { try {
    setError('');
    const arrival = instant(a), departure = instant(d);
    if (arrival != null && departure != null && arrival > departure)
        throw Error('도착 시각은 출발보다 늦을 수 없습니다.');
    void plan('GPS_DECIDE', { id: row.id, expectedEvidence: row.latestEvidence, expectedDecision: row.latestDecision, policyVersion, fields: { ...(arrival == null ? {} : { arrival: { min: arrival, max: arrival } }), ...(departure == null ? {} : { departure: { min: departure, max: departure } }) }, reset: [] }, '확인한 시각 저장');
}
catch (e) {
    setError((e as Error).message);
} }}>확인한 시각 저장</button><button className="op-button" onClick={() => void plan('GPS_DECIDE', { id: row.id, expectedEvidence: row.latestEvidence, expectedDecision: row.latestDecision, policyVersion, fields: {}, reset: ['arrival', 'departure'] }, '시각 직접 보완 해제')}>시각 보완 해제 · 자동 근거로 돌아가기</button>{error && <p className="op-feedback error" role="alert">{error}</p>}<details><summary>원시 시각과 현재 보완 근거</summary><p>{day(raw?.startedAt)} · 원시 시작 {clock(raw?.startedAt)} / 원시 종료 {clock(raw?.endedAt)}</p>{['arrival', 'departure'].map(key => { const v = row.decision?.manual[key]; return v ? <p key={key}>{key === 'arrival' ? '도착' : '출발'} 직접 보완 · {v.reason}</p> : null; })}</details></div>; }
const reasons = { UNCLASSIFIED: '미분류', MEAL: '식사', SIGHTSEEING: '관광', FUEL: '주유', TRAFFIC: '교통 정체', OTHER: '기타' };
export function StopCorrection({ segment, plan }: {
    segment: Segment;
    plan: CorrectionPlan;
}) { const [stops, setStops] = useState(() => segment.content.stops.map(s => ({ ...s, startText: localTime(s.start), endText: localTime(s.end) }))), [error, setError] = useState(''); const patch = (index: number, values: Partial<typeof stops[number]>) => setStops(rows => rows.map((r, i) => i === index ? { ...r, ...values } : r)); return <div className="op-correction"><p className="op-note">구간 경과 {minuteRange(segment.content.elapsed)}는 유지합니다. 사유와 구간이 확인된 정차만 별도로 분리하세요.</p>{segment.content.replay.filter(c => c.kind === 'STOP_CANDIDATE').map((c, i) => <button key={i} className="op-button" onClick={() => setStops(rows => [...rows, { id: crypto.randomUUID(), start: c.start, end: c.end, reason: 'UNCLASSIFIED', confirmed: false, separate: false, executionId: null, startText: localTime(c.start), endText: localTime(c.end) }])}>{clock(c.start)}~{clock(c.end)} 정차 후보 추가</button>)}{stops.map((s, i) => <fieldset className="op-stop-card" key={s.id}><legend>정차 {i + 1}</legend><div className="op-form-two"><label>시작 시각<input aria-label="정차 시작 시각" type="datetime-local" value={s.startText} onChange={e => patch(i, { startText: e.target.value })}/></label><label>종료 시각<input aria-label="정차 종료 시각" type="datetime-local" value={s.endText} onChange={e => patch(i, { endText: e.target.value })}/></label></div><label>정차 사유<select aria-label="정차 사유" value={s.reason} onChange={e => patch(i, { reason: e.target.value })}>{Object.entries(reasons).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label><label className="op-checkline"><input aria-label="정차 사유와 구간 확인" type="checkbox" checked={s.confirmed} onChange={e => patch(i, { confirmed: e.target.checked })}/>사유와 구간을 확인했습니다.</label><label className="op-checkline"><input aria-label="정차 별도 분리" type="checkbox" checked={s.separate} onChange={e => patch(i, { separate: e.target.checked })}/>별도 일정으로 분리해 이동시간에서 차감</label>{s.executionId && <small>이 정차에 연결된 일정이 있습니다. 연결은 유지합니다.</small>}<button className="op-button" onClick={() => setStops(rows => rows.filter((_, n) => n !== i))}>이 정차 제외</button></fieldset>)}{!stops.length && <p className="op-muted">확인할 정차 후보를 추가해주세요. 미확인 정차는 차감하지 않습니다.</p>}<button className="op-button op-primary" onClick={() => { try {
    setError('');
    const values = stops.map(({ startText, endText, ...s }) => { const start = instant(startText), end = instant(endText); if (start == null || end == null || end <= start)
        throw Error('정차 시작·종료 시각을 확인해주세요.'); if (s.separate && (!s.confirmed || s.reason === 'UNCLASSIFIED'))
        throw Error('사유와 구간이 확인된 정차만 분리해주세요.'); return { ...s, start, end }; });
    void plan('GPS_STOPS_SAVE', { segmentId: segment.id, expectedRevision: segment.latestRevision, stops: values }, '정차 분류 저장');
}
catch (e) {
    setError((e as Error).message);
} }}>정차 확인 저장</button>{error && <p className="op-feedback error" role="alert">{error}</p>}</div>; }
