import { ErpMap } from '../../../components/ErpMap';
import { clock, day } from './types';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { CircleF, MarkerF, PolylineF } from '@react-google-maps/api';
import { GOOGLE_MAPS_API_KEY } from '../../../lib/google-maps-api-key';
import { useGoogleMapsLoader } from '../../../lib/google-maps-loader';
import { projectRadiusPoint, validRadiusCenter } from '../../../features/dataset/telemetry-radius';
import type { TelemetryPoint } from '@tour/domain';
export interface MapPlace {
    id: string;
    name: string;
    latitude: number | null;
    longitude: number | null;
    radius: number | null;
}
export interface MapTrack { id: string; label: string; color: string; dashed?: boolean; points: TelemetryPoint[]; }
interface Props {
    tracks?: MapTrack[];
    showTrackLegend?: boolean;
    onTrack?: (id: string) => void;
    selectedTrackId?: string;
    places: MapPlace[];
    points: TelemetryPoint[];
    selectedPlaceId: string;
    onPlace: (id: string) => void;
    draftRadius?: number | null;
    maxGap?: number;
    focusEventId?: string;
    title: string;
}
function evidenceDots(points: TelemetryPoint[], tracks?: MapTrack[]) {
    return (tracks ?? [{ id: 'single', label: '선택 기록', color: '#7055e7', points }]).flatMap(track => track.points.map((p, sequence) => ({ ...p, sequence, trackId: track.id, color: track.color, dashed: track.dashed, label: track.label })).filter(p => validRadiusCenter(p.lat, p.lng)));
}
export function TelemetryMap(props: Props) {
    const [showRange, setShowRange] = useState(true), [showPoints, setShowPoints] = useState(true), [mapUnavailable, setMapUnavailable] = useState(false);
    const count = props.tracks ? props.tracks.reduce((n, t) => n + t.points.length, 0) : props.points.length;
    return <section className="op-map"><div className="op-map-toolbar"><div><label><input type="checkbox" checked={showRange} onChange={e => setShowRange(e.target.checked)}/>판정 범위</label><label><input type="checkbox" checked={showPoints} onChange={e => setShowPoints(e.target.checked)}/>GPS 기록</label></div><span>{count}개 근거 점</span></div><div className="op-map-canvas"><div className="op-map-caption"><b>{props.title}</b><span>장소와 실제 기록을 함께 확인하세요.</span></div>{GOOGLE_MAPS_API_KEY && !mapUnavailable ? <GoogleEvidenceMap {...props} onUnavailable={() => setMapUnavailable(true)} tracks={showPoints ? props.tracks : []} points={showPoints ? props.points : []} places={props.places.map(p => ({ ...p, radius: showRange ? p.radius : null }))}/> : <CoordinateMap {...props} showRange={showRange} showPoints={showPoints}/>}</div>{props.tracks && props.showTrackLegend !== false && <div className="op-track-legend">{props.tracks.map(t => <button type="button" key={t.id} onClick={() => props.onTrack?.(t.id)} aria-pressed={props.selectedTrackId === t.id}><i style={{ backgroundColor: t.color }}/>{t.label}</button>)}</div>}<div className="op-map-foot">{mapUnavailable ? '배경 지도 연결 실패 · Google Cloud 결제·허용 주소를 확인해주세요. 실제 좌표 지도는 계속 사용할 수 있습니다.' : GOOGLE_MAPS_API_KEY ? 'Google Maps · 방문 판정과 지도 표시는 별도입니다.' : '배경 지도 미연결 · 실제 좌표·거리 기준의 근거 지도입니다.'}</div></section>;
}
function CoordinateMap({ places, points, selectedPlaceId, onPlace, draftRadius, maxGap, focusEventId, title, tracks, onTrack, selectedTrackId, showRange, showPoints }: Props & {
    showRange: boolean;
    showPoints: boolean;
}) {
    const markerId = useId().replace(/:/g, '');
    const [zoom, setZoom] = useState(1), [picked, setPicked] = useState<string | null>(null);
    const valid = places.filter(p => validRadiusCenter(p.latitude, p.longitude)), selected = valid.find(p => p.id === selectedPlaceId) ?? valid[0];
    const usable = evidenceDots(points, tracks);
    const center = selected ? { lat: selected.latitude!, lng: selected.longitude! } : usable[0] ? { lat: usable[0].lat!, lng: usable[0].lng! } : null;
    const geometry = useMemo(() => { if (!center)
        return null; const project = (p: {
        lat: number;
        lng: number;
    }) => projectRadiusPoint(center, p); const dots = usable.map((p, index) => ({ ...p, index, ...project({ lat: p.lat!, lng: p.lng! }) })); const pins = valid.map(p => ({ ...p, ...project({ lat: p.latitude!, lng: p.longitude! }) })); const max = Math.max(80, ...dots.map(p => Math.max(Math.abs(p.x), Math.abs(p.y))), ...pins.map(p => Math.max(Math.abs(p.x) + (p.radius ?? 0), Math.abs(p.y) + (p.radius ?? 0))), draftRadius ?? 0); const bounds = [...dots.map(p => ({ x: p.x, y: p.y, r: 0 })), ...pins.map(p => ({ x: p.x, y: p.y, r: p.radius ?? 0 })), { x: 0, y: 0, r: draftRadius ?? 0 }]; const minX = Math.min(...bounds.map(p => p.x - p.r)), maxX = Math.max(...bounds.map(p => p.x + p.r)), minY = Math.min(...bounds.map(p => p.y - p.r)), maxY = Math.max(...bounds.map(p => p.y + p.r)); return { dots, pins, max: max * 1.16, centerX: (minX + maxX) / 2, centerY: (minY + maxY) / 2, scale: Math.min(680 / Math.max(150, maxX - minX), 310 / Math.max(150, maxY - minY)) }; }, [center?.lat, center?.lng, places, points, tracks, draftRadius]);
    if (!geometry || !center)
        return <div className="op-map-empty">이 기록에는 표시할 좌표가 없습니다.<small>원시 위치가 확인되면 이 지도에서 비교할 수 있습니다.</small></div>;
    const scale = geometry.scale * zoom, xy = (p: {
        x: number;
        y: number;
    }) => ({ x: 420 + (p.x - geometry.centerX) * scale, y: 245 - (p.y - geometry.centerY) * scale });
    const chosen = geometry.dots.find(p => picked != null ? String(p.index) === picked : p.eventId === focusEventId);
    return <><svg viewBox="0 0 840 490" className="op-evidence-svg" role="img" aria-label={title + ' 지도'}><defs><pattern id="op-map-grid" width="60" height="60" patternUnits="userSpaceOnUse"><path d="M60 0H0V60" fill="none" stroke="#e2e5e2" strokeWidth="1"/></pattern><marker id={markerId} markerUnits="userSpaceOnUse" viewBox="0 0 8 6" markerWidth="10" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0 0L6 3L0 6" fill="none" stroke="context-stroke" strokeWidth="1.5"/></marker></defs><rect width="840" height="490" fill="#f1f0e8"/><rect width="840" height="490" fill="url(#op-map-grid)"/>{showRange && geometry.pins.map(p => { const at = xy(p); return p.radius ? <circle key={p.id} cx={at.x} cy={at.y} r={p.radius * scale} fill={p.id === selectedPlaceId ? '#7457ef' : '#579a84'} fillOpacity=".07" stroke={p.id === selectedPlaceId ? '#7457ef' : '#579a84'} strokeWidth="1.5" strokeDasharray="7 5"/> : null; })}{draftRadius != null && selected && showRange && <circle aria-label="초안 반경" cx={xy({ x: 0, y: 0 }).x} cy={xy({ x: 0, y: 0 }).y} r={draftRadius * scale} fill="#7352ed" fillOpacity=".06" stroke="#7352ed" strokeWidth="2.5"/>}{showPoints && geometry.dots.map((p, i) => { const prev = geometry.dots[i - 1]; if (!prev || p.trackId !== prev.trackId)
        return null; const gap = p.sequence !== prev.sequence + 1 || maxGap == null || p.at == null || prev.at == null || p.at <= prev.at || p.at - prev.at > maxGap * 60000; const a = xy(prev), b = xy(p); return <line key={'line' + i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} data-track-id={p.trackId} onClick={() => onTrack?.(p.trackId)} style={{ cursor: onTrack ? 'pointer' : undefined }} stroke={gap ? '#ba8690' : p.color} strokeWidth={gap ? 2 : selectedTrackId === p.trackId ? 5 : 3} strokeDasharray={gap || p.dashed ? '6 5' : undefined} markerEnd={gap || i % 20 !== 0 && geometry.dots[i + 1]?.trackId === p.trackId ? undefined : `url(#${markerId})`}/>; })}{showPoints && geometry.dots.map(p => { const at = xy(p); return <g key={p.index} onClick={() => { setPicked(String(p.index)); onTrack?.(p.trackId); }}><circle cx={at.x} cy={at.y} r="9" fill="transparent"/><circle cx={at.x} cy={at.y} r={(String(p.index) === picked || p.eventId === focusEventId) ? 6 : 4} fill={p.color} stroke="white" strokeWidth="2"><title>{p.at == null ? '시각 미확인' : new Date(p.at).toISOString()} · 오차 {p.accuracyM ?? '미확인'}m</title></circle></g>; })}{geometry.pins.map(p => { const at = xy(p), width = Math.min(220, p.name.length * 12 + 25), labelX = at.x > 600 ? at.x - width - 17 : at.x + 17, labelY = at.y > 380 ? at.y - 57 : at.y + 18; return <g key={p.id} className="op-map-pin" role="button" tabIndex={0} aria-label={'지도에서 ' + p.name + ' 선택'} onClick={() => onPlace(p.id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onPlace(p.id);
    } }}><circle cx={at.x} cy={at.y} r="13" fill={p.id === selectedPlaceId ? '#7055e7' : '#4c917b'} stroke="white" strokeWidth="3"/><path d={`M${at.x - 4} ${at.y + 3}V${at.y - 3}H${at.x + 4}V${at.y + 3}M${at.x - 6} ${at.y - 3}L${at.x} ${at.y - 7}L${at.x + 6} ${at.y - 3}`} fill="none" stroke="white" strokeWidth="1.5"/><rect x={labelX} y={labelY} rx="6" width={width} height="36" fill="white" stroke="#e3e6ee"/><text x={labelX + 10} y={labelY + 23} fontSize="12" fontWeight="600" fill="#263248">{p.name}</text></g>; })}<text x="805" y="35" fill="#64748b" fontSize="12">북 ↑</text></svg><div className="op-map-controls"><button type="button" onClick={() => setZoom(1)}>전체 범위</button><button type="button" aria-label="지도 확대" onClick={() => setZoom(z => Math.min(4, z * 1.3))}>＋</button><button type="button" aria-label="지도 축소" onClick={() => setZoom(z => Math.max(.4, z / 1.3))}>−</button></div><div className="op-map-coordinate">{center.lat.toFixed(4)}, {center.lng.toFixed(4)} · {Math.round(geometry.max / zoom)}m</div>{chosen && <div className="op-map-callout"><b>선택한 GPS 기록</b><span>{chosen.at == null ? '기록 시각 미확인' : day(chosen.at) + ' ' + clock(chosen.at)} · 정확도 {chosen.accuracyM ?? '미확인'}m</span></div>}</>;
}
function GoogleEvidenceMap({ places, points, selectedPlaceId, onPlace, draftRadius, maxGap, tracks, onTrack, selectedTrackId, onUnavailable }: Props & { onUnavailable: () => void }) { const { isLoaded, loadError } = useGoogleMapsLoader(), map = useRef<google.maps.Map | null>(null); const valid = places.filter(p => validRadiusCenter(p.latitude, p.longitude)), dots = evidenceDots(points, tracks);
    const [mapReady, setMapReady] = useState(false);
    const unavailable = useRef(onUnavailable); unavailable.current = onUnavailable;
    useEffect(() => { const host = window as Window & { gm_authFailure?: () => void }; const previous = host.gm_authFailure; const failed = () => { previous?.(); unavailable.current(); }; host.gm_authFailure = failed; return () => { if (host.gm_authFailure === failed) host.gm_authFailure = previous; }; }, []);
    useEffect(() => { if (loadError) unavailable.current(); }, [loadError]);
    const extentKey = JSON.stringify([valid.map(p => [p.latitude, p.longitude, p.radius]), dots.map(p => [p.lat, p.lng]), draftRadius]);
    useEffect(() => { if (!mapReady || !map.current || !isLoaded) return; const bounds = new google.maps.LatLngBounds();
        for (const p of valid) { const radius = Math.max(p.radius ?? 0, p.id === selectedPlaceId ? draftRadius ?? 0 : 0), dy = radius / 111000, dx = dy / Math.max(.01, Math.cos(p.latitude! * Math.PI / 180)); bounds.extend({lat:p.latitude!-dy,lng:p.longitude!-dx});bounds.extend({lat:p.latitude!+dy,lng:p.longitude!+dx}); }
        for (const p of dots) bounds.extend({lat:p.lat!,lng:p.lng!}); if (!bounds.isEmpty()) map.current.fitBounds(bounds,80);
    }, [mapReady, isLoaded, extentKey]);
    if (loadError)
    return <p className="op-map-empty">배경 지도를 불러오지 못했습니다. 다시 열어주세요.</p>; if (!isLoaded)
    return <p className="op-map-empty">지도를 불러오는 중입니다…</p>; const selected = valid.find(p => p.id === selectedPlaceId); return <ErpMap mapContainerStyle={{ width: '100%', height: '100%' }} options={{ streetViewControl: false, fullscreenControl: false }} onLoad={value => { map.current = value; setMapReady(true); const bounds = new google.maps.LatLngBounds(); for (const p of valid)
    bounds.extend({ lat: p.latitude!, lng: p.longitude! }); for (const p of dots)
    bounds.extend({ lat: p.lat!, lng: p.lng! }); if (!bounds.isEmpty())
    value.fitBounds(bounds, 80); }}>{valid.map(p => <MarkerF key={p.id} position={{ lat: p.latitude!, lng: p.longitude! }} label={p.name} onClick={() => onPlace(p.id)}/>)}{valid.filter(p => p.radius != null).map(p => <CircleF key={p.id} center={{ lat: p.latitude!, lng: p.longitude! }} radius={p.radius!} options={{ fillColor: '#7352ed', fillOpacity: .07, strokeColor: '#7352ed', strokeOpacity: .6, strokeWeight: 1 }}/>)}{selected && draftRadius != null && <CircleF center={{ lat: selected.latitude!, lng: selected.longitude! }} radius={draftRadius} options={{ fillOpacity: .04, strokeColor: '#7352ed', strokeWeight: 3 }}/>}{dots.map((p, i) => { const before = dots[i - 1]; return before && before.trackId === p.trackId && p.sequence === before.sequence + 1 && p.at != null && before.at != null && maxGap != null && p.at > before.at && p.at - before.at <= maxGap * 60000 ? <PolylineF key={i} onClick={() => onTrack?.(p.trackId)} path={[{ lat: before.lat!, lng: before.lng! }, { lat: p.lat!, lng: p.lng! }]} options={{ strokeColor: p.color, strokeWeight: selectedTrackId === p.trackId ? 5 : 3, strokeOpacity: p.dashed ? 0 : 1,
        icons: p.dashed ? [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: 1, scale: 2 }, offset: '0', repeat: '12px' }] : i % 20 === 0 || dots[i+1]?.trackId !== p.trackId ? [{ icon: { path: google.maps.SymbolPath.FORWARD_OPEN_ARROW, scale: 2, strokeWeight: 1.5 }, offset: '100%' }] : [] }}/> : null; })}</ErpMap>; }
