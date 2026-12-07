import type { ReactNode } from 'react';
import type { PlanStopRowBase } from '../plan/plan-stop-row';

interface Props {
  dayLabel: string;
  destination: string;
  rows: PlanStopRowBase[];
  children: ReactNode;
}

/** Read saved/edited rows for the summary; never regenerate their contents here. */
export function RouteDaySummary({ dayLabel, destination, rows, children }: Props) {
  return (
    <details className="group" data-route-day-summary>
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-lg text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 [&::-webkit-details-marker]:hidden">
        <span className="shrink-0 rounded-lg bg-white px-2.5 py-2 text-xs font-semibold text-slate-600">{dayLabel}</span>
        <span className="min-w-0 flex-1">
          <span className="block break-words text-sm font-semibold text-slate-900">{destination}</span>
          <span className="mt-1 block break-words text-xs leading-5 text-slate-600">
            {rows.map((row, index) => (
              <span key={index} className="block">
                {rows.length > 1 ? `${row.dateCellText.split('\n')[0]} · ` : ''}
                식사: {row.mealCellText.trim().replace(/\r?\n/g, ' · ') || '등록된 식사 없음'}
              </span>
            ))}
          </span>
        </span>
        <span className="shrink-0 text-xs text-slate-500 group-open:hidden">상세 ▾</span>
        <span className="hidden shrink-0 text-xs text-slate-500 group-open:inline">접기 ▴</span>
      </summary>
      <div className="mt-3 space-y-3 border-t border-slate-200 pt-3">
        {children}
        {rows.map((row, index) => (
          <dl key={index} className="grid gap-2 rounded-lg bg-white p-3 text-xs leading-5">
            {rows.length > 1 ? <div className="font-semibold">{row.dateCellText.split('\n')[0]}</div> : null}
            <div><dt className="font-semibold text-slate-500">시간</dt><dd className="whitespace-pre-wrap break-words">{row.timeCellText || '등록된 시간 없음'}</dd></div>
            <div><dt className="font-semibold text-slate-500">일정</dt><dd className="whitespace-pre-wrap break-words">{row.scheduleCellText || '등록된 일정 없음'}</dd></div>
            <div><dt className="font-semibold text-slate-500">숙박</dt><dd className="whitespace-pre-wrap break-words">{row.lodgingCellText || '등록된 숙박 없음'}</dd></div>
          </dl>
        ))}
      </div>
    </details>
  );
}
