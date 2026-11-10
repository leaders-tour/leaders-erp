import { Link } from 'react-router-dom';

export function TelemetryRecordLinks() {
  return <nav aria-label="방문·이동 기록 바로가기" className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-100 px-4 py-3 text-sm">
    <Link className="inline-flex min-h-11 items-center font-medium text-violet-700 hover:underline" to="/dataset/telemetry?screen=visits">장소 방문·이동 연결 →</Link>
    <Link className="inline-flex min-h-11 items-center font-medium text-violet-700 hover:underline" to="/dataset/telemetry/routes">이동 기록 찾기 →</Link>
  </nav>;
}
