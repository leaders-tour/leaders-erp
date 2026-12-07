import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { formatLocationNameInline } from '../location/display';
import {
  filterLocationChoiceGroups,
  groupLocationChoices,
  type ChoiceDifference,
  type LocationChoice,
  type LocationChoiceGroup,
} from './location-choice-model';
import type { LocationOption } from './route-autofill';
import './location-choice-dialog.css';

interface Props {
  choices: LocationChoice[];
  onSelect: (location: LocationOption) => void;
  dayLabel?: string;
  contextLabel?: string;
  disabled?: boolean;
}

function DifferenceLabel({ label, differences }: { label: ChoiceDifference; differences: ChoiceDifference[] }) {
  return (
    <span className="mb-1 flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-600">
      {label}
      {differences.includes(label) ? <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-900">구성별 다름</span> : null}
    </span>
  );
}

function ChoiceCard({ choice, group, onSelect }: {
  choice: LocationChoice;
  group: LocationChoiceGroup;
  onSelect: (location: LocationOption) => void;
}) {
  const number = group.choices.findIndex((item) => item.location.id === choice.location.id) + 1;
  const nextNames = [...new Set((choice.nextLocations ?? []).map((location) => formatLocationNameInline(location.name)))];
  return (
    <article className="min-w-0 space-y-3 rounded-xl border border-slate-200 bg-white p-4" aria-label={`${group.name} 구성 ${number}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-slate-900">구성 {number}</h4>
        {choice.regionName ? <span className="rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-600">{choice.regionName}</span> : null}
      </div>
      <div>
        <DifferenceLabel label="식사" differences={group.differences} />
        <div className={`rounded-lg p-2.5 text-sm ${group.differences.includes('식사') ? 'bg-amber-50 text-amber-950' : 'bg-slate-50 text-slate-800'}`}>
          <span className="mb-1 block text-xs text-slate-500">아침 · 점심 · 저녁 순서</span>
          <span className="whitespace-pre-wrap break-words">{choice.row?.mealCellText || '등록된 식사 없음'}</span>
        </div>
      </div>
      <div>
        <DifferenceLabel label="시간" differences={group.differences} />
        <p className="whitespace-pre-wrap break-words text-sm text-slate-700">{choice.row?.timeCellText || '등록된 시간 없음'}</p>
      </div>
      <div>
        <DifferenceLabel label="일정" differences={group.differences} />
        <p className="line-clamp-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{choice.row?.scheduleCellText || '등록된 일정 없음'}</p>
        {choice.row?.scheduleCellText ? (
          <details className="mt-1 text-sm">
            <summary className="cursor-pointer py-1 text-blue-700">일정 전문 보기</summary>
            <p className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 leading-6 text-slate-700">{choice.row.scheduleCellText}</p>
          </details>
        ) : null}
      </div>
      <div>
        <DifferenceLabel label="숙박" differences={group.differences} />
        <p className="whitespace-pre-wrap break-words text-sm text-slate-700">{choice.row?.lodgingCellText || '등록된 숙박 없음'}</p>
      </div>
      <div>
        <DifferenceLabel label="다음 목적지" differences={group.differences} />
        <p className="break-words text-xs leading-5 text-slate-600">
          {choice.isLastDay ? '마지막 일차' : !choice.nextLocations ? '연결 정보 확인 전' : nextNames.length ? `${nextNames.join(' · ')} (${choice.nextLocations.length}개 구성)` : '연결된 다음 목적지 없음'}
        </p>
      </div>
      <button type="button" onClick={() => onSelect(choice.location)} aria-label={`${group.name} 구성 ${number} 선택`}
        className="w-full rounded-lg bg-blue-700 px-3 py-2.5 text-sm font-medium text-white hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">
        이 구성 선택
      </button>
    </article>
  );
}

export function LocationChoicePicker({ choices, onSelect, dayLabel = '', contextLabel, disabled = false }: Props) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const groups = useMemo(() => groupLocationChoices(choices), [choices]);
  const visibleGroups = useMemo(() => filterLocationChoiceGroups(groups, query), [groups, query]);
  const activeGroup = visibleGroups.find((group) => group.key === activeKey) ?? visibleGroups[0];
  const fullGroup = activeGroup ? groups.find((group) => group.key === activeGroup.key) : undefined;
  const resultCount = visibleGroups.reduce((count, group) => count + group.choices.length, 0);
  const title = `${dayLabel ? dayLabel + ' ' : ''}목적지 선택`;

  useEffect(() => {
    if (!open || !dialogRef.current) return;
    const dialog = dialogRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (!dialog.open) dialog.showModal();
    searchRef.current?.focus();
    return () => {
      if (dialog.open) dialog.close();
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  function select(location: LocationOption) {
    setOpen(false);
    onSelect(location);
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-3">
        <p className="text-xs text-slate-600">{groups.length}개 장소 · {choices.length}개 구성에서 선택</p>
        <button type="button" aria-haspopup="dialog" disabled={disabled || choices.length === 0}
          onClick={() => { setQuery(''); setActiveKey(null); setOpen(true); }}
          className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">
          {title}
        </button>
      </div>
      <dialog ref={dialogRef} className="location-choice-dialog" aria-labelledby={`${id}-title`}
        onCancel={(event) => { event.preventDefault(); setOpen(false); }}
        onClose={() => setOpen(false)}
        onClick={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
        {open ? (
          <div className="location-choice-dialog__shell">
            <header className="shrink-0 border-b border-slate-200 px-4 py-4 sm:px-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 id={`${id}-title`} className="text-lg font-bold text-slate-900">{title}</h2>
                  <p className="mt-1 text-xs leading-5 text-slate-500">{contextLabel || '장소를 선택하고 식사·일정 구성을 비교하세요.'}</p>
                </div>
                <button type="button" onClick={() => setOpen(false)} className="shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50">닫기</button>
              </div>
              <label htmlFor={`${id}-search`} className="mb-1 mt-3 block text-xs font-medium text-slate-600">목적지 검색</label>
              <div className="flex gap-2">
                <input ref={searchRef} id={`${id}-search`} type="search" value={query}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') { event.preventDefault(); setOpen(false); }
                  }}
                  onChange={(event) => { setQuery(event.target.value); setActiveKey(null); }}
                  placeholder="장소·식사·일정 검색"
                  className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
                {query ? <button type="button" onClick={() => { setQuery(''); setActiveKey(null); }} className="shrink-0 rounded-xl border border-slate-300 px-3 text-xs">검색 지우기</button> : null}
              </div>
              <p className="mt-2 text-xs text-slate-500" role="status" aria-live="polite">
                {visibleGroups.length}개 장소 · {resultCount}개 구성{query.trim() ? ` / 전체 ${groups.length}개 장소 · ${choices.length}개 구성` : ''}
              </p>
            </header>
            {activeGroup ? (
              <div className="location-choice-dialog__mobile-places">
                <label htmlFor={`${id}-place`} className="mb-1 block text-xs font-medium text-slate-600">비교할 장소</label>
                <select id={`${id}-place`} value={activeGroup.key} onChange={(event) => setActiveKey(event.target.value)}
                  className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                  {visibleGroups.map((group) => <option key={group.key} value={group.key}>{group.name} · {group.choices.length}개 구성</option>)}
                </select>
              </div>
            ) : null}
            <div className="location-choice-dialog__body">
              <nav className="location-choice-dialog__places" aria-label="장소 목록">
                <div className="space-y-2">
                  {visibleGroups.map((group) => (
                    <button key={group.key} type="button" aria-pressed={activeGroup?.key === group.key}
                      onClick={() => setActiveKey(group.key)} aria-controls={`${id}-comparison`}
                      className={`block w-full rounded-xl border px-3 py-3 text-left ${activeGroup?.key === group.key ? 'border-blue-300 bg-blue-50' : 'border-slate-200 bg-white hover:bg-slate-100'}`}>
                      <span className="block break-words text-sm font-semibold">{group.name}</span>
                      <span className="mt-1 block text-xs leading-5 text-slate-500">{group.choices.length}개 구성{group.differences.length ? ` · ${group.differences.join('·')} 다름` : ''}</span>
                    </button>
                  ))}
                </div>
              </nav>
              <section id={`${id}-comparison`} className="location-choice-dialog__comparison" aria-label="구성 비교">
                {activeGroup && fullGroup ? (
                  <>
                    <h3 className="mb-1 text-base font-bold">{activeGroup.name}</h3>
                    <p className="mb-4 text-xs leading-5 text-slate-500">현재 날짜와 경로에 맞는 구성입니다. 선택하면 이 창이 닫히고 일정에 추가됩니다.</p>
                    <div className="location-choice-dialog__cards">
                      {activeGroup.choices.map((choice) => <ChoiceCard key={choice.location.id} choice={choice} group={fullGroup} onSelect={select} />)}
                    </div>
                  </>
                ) : <p className="py-8 text-sm text-slate-600">검색 결과가 없습니다. 장소 이름이나 다른 식사·일정으로 검색해 주세요.</p>}
              </section>
            </div>
          </div>
        ) : null}
      </dialog>
    </>
  );
}
