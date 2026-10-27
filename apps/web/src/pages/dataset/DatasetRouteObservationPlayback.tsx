import type { ObservationSegment, ObservationSegmentKind, ObservationSegmentSummary } from '@tour/domain';
import { useCallback, useRef, type PointerEvent } from 'react';
import { observationPlaybackSummary } from '../../features/dataset/labels';
import { datasetTheme } from '../../features/dataset/theme';
import { DatasetButton } from '../../features/dataset/ui';

export const PLAYBACK_SPEEDS = [10, 30] as const;
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];

const CLOCK_FORMAT = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Ulaanbaatar',
  hour: '2-digit',
  minute: '2-digit',
});

interface DatasetRouteObservationPlaybackProps {
  departedAt: string;
  arrivedAt: string;
  segments: ObservationSegment[];
  summary: ObservationSegmentSummary;
  playAtMs: number;
  playing: boolean;
  speed: PlaybackSpeed;
  onScrub: (playAtMs: number) => void;
  onTogglePlay: () => void;
  onSpeedChange: (speed: PlaybackSpeed) => void;
}

interface BarItem {
  kind: ObservationSegmentKind;
  durationMs: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function barItems(departedAt: string, arrivedAt: string, segments: ObservationSegment[]): BarItem[] {
  const startMs = new Date(departedAt).getTime();
  const endMs = new Date(arrivedAt).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return [{ kind: 'MOVE', durationMs: 1 }];
  }

  const items: BarItem[] = [];
  let cursor = startMs;
  for (const segment of segments) {
    const segmentStart = new Date(segment.startAt).getTime();
    const segmentEnd = new Date(segment.endAt).getTime();
    if (!Number.isFinite(segmentStart) || !Number.isFinite(segmentEnd)) continue;
    if (segmentStart > cursor) {
      items.push({ kind: 'MOVE', durationMs: segmentStart - cursor });
    }
    const clippedStart = Math.max(cursor, segmentStart);
    const clippedEnd = Math.max(clippedStart, segmentEnd);
    if (clippedEnd > clippedStart) {
      items.push({ kind: segment.kind, durationMs: clippedEnd - clippedStart });
    }
    cursor = Math.max(cursor, clippedEnd);
  }
  if (endMs > cursor) {
    items.push({ kind: 'MOVE', durationMs: endMs - cursor });
  }
  return items.length > 0 ? items : [{ kind: 'MOVE', durationMs: endMs - startMs }];
}

function segmentBarClass(kind: ObservationSegmentKind): string {
  if (kind === 'GAP') return 'bg-[repeating-linear-gradient(90deg,#cbd5e1_0_6px,transparent_6px_11px)]';
  if (kind === 'STAY') return 'bg-amber-500';
  return 'bg-[#7C6BEA]';
}

export function DatasetRouteObservationPlayback({
  departedAt,
  arrivedAt,
  segments,
  summary,
  playAtMs,
  playing,
  speed,
  onScrub,
  onTogglePlay,
  onSpeedChange,
}: DatasetRouteObservationPlaybackProps): JSX.Element {
  const barRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const startMs = new Date(departedAt).getTime();
  const endMs = new Date(arrivedAt).getTime();
  const spanMs = Math.max(1, endMs - startMs);
  const playRatio = clamp((playAtMs - startMs) / spanMs, 0, 1);
  const items = barItems(departedAt, arrivedAt, segments);

  const scrubFromClientX = useCallback(
    (clientX: number) => {
      const bar = barRef.current;
      if (!bar) return;
      const rect = bar.getBoundingClientRect();
      const ratio = clamp((clientX - rect.left) / Math.max(rect.width, 1), 0, 1);
      onScrub(startMs + ratio * spanMs);
    },
    [onScrub, spanMs, startMs],
  );

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    scrubFromClientX(event.clientX);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    scrubFromClientX(event.clientX);
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    draggingRef.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <div className="grid gap-2">
      <p className="text-xs text-slate-600">{observationPlaybackSummary(summary)}</p>
      <div
        ref={barRef}
        role="slider"
        tabIndex={0}
        aria-label="기록 재생 시간"
        aria-valuemin={startMs}
        aria-valuemax={endMs}
        aria-valuenow={playAtMs}
        className="relative flex h-8 cursor-pointer overflow-hidden rounded-lg bg-slate-100"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') {
            event.preventDefault();
            onScrub(clamp(playAtMs - 30_000, startMs, endMs));
          }
          if (event.key === 'ArrowRight') {
            event.preventDefault();
            onScrub(clamp(playAtMs + 30_000, startMs, endMs));
          }
        }}
      >
        {items.map((item, index) => (
          <div
            key={`${item.kind}-${index}`}
            className={`h-full min-w-0 ${segmentBarClass(item.kind)}`}
            style={{ flexGrow: item.durationMs, flexBasis: 0 }}
          />
        ))}
        <span
          className="pointer-events-none absolute top-0 z-10 h-full w-0.5 bg-white shadow-[0_0_0_1px_rgba(51,65,85,0.45)]"
          style={{ left: `${playRatio * 100}%` }}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <DatasetButton type="button" variant="soft" className="h-8 px-3" onClick={onTogglePlay}>
          {playing ? '일시정지' : '재생'}
        </DatasetButton>
        {PLAYBACK_SPEEDS.map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => onSpeedChange(value)}
            className={`h-8 rounded-lg px-2.5 text-xs font-medium ${
              speed === value ? datasetTheme.tabActive : datasetTheme.tabInactive
            }`}
          >
            {value}×
          </button>
        ))}
        <span className="text-xs tabular-nums text-slate-600">{CLOCK_FORMAT.format(new Date(playAtMs))}</span>
      </div>
      <p className="text-xs text-[#8B83B8]">
        점선은 기록이 비어 있습니다. 주황은 GPS가 있는 정차 후보이고, 식사로 지정하지 않습니다.
      </p>
    </div>
  );
}
