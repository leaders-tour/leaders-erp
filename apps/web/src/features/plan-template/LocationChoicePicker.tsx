import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  filterLocationChoiceGroups,
  groupLocationChoices,
  type LocationChoice,
  type LocationChoiceGroup,
} from './location-choice-model';
import { describeNextLocations, getChoiceDifferenceDetails, type ChoiceDifferenceDetail } from './location-choice-comparison';
import type { LocationOption } from './route-autofill';
import './location-choice-dialog.css';

interface Props {
  choices: LocationChoice[];
  onSelect: (location: LocationOption) => void;
  dayLabel?: string;
  contextLabel?: string;
  disabled?: boolean;
}

function ChoiceContents({ choice, group }: { choice: LocationChoice; group: LocationChoiceGroup }) {
  const fields = [
    ['식사 · 아침 / 점심 / 저녁', choice.row?.mealCellText || '등록된 식사 없음'],
    ['시간', choice.row?.timeCellText || '등록된 시간 없음'],
    ['일정', choice.row?.scheduleCellText || '등록된 일정 없음'],
    ['숙박', choice.row?.lodgingCellText || '등록된 숙박 없음'],
    ['다음 목적지', describeNextLocations(choice, group.choices)],
  ];
  return (
    <dl className="space-y-3">
      {fields.map(([label, value]) => <div key={label}>
        <dt className="mb-1 text-xs font-semibold text-slate-500">{label}</dt>
        <dd className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{value}</dd>
      </div>)}
    </dl>
  );
}

function ChoiceCard({ choice, group, differences, onSelect }: {
  choice: LocationChoice;
  group: LocationChoiceGroup;
  differences: ChoiceDifferenceDetail[];
  onSelect: (location: LocationOption) => void;
}) {
  const id = useId();
  const number = group.choices.findIndex((item) => item.location.id === choice.location.id) + 1;
  return (
    <article className="location-choice-card" aria-label={`${group.name} 구성 ${number}`}>
      <button type="button" className="location-choice-card__select" onClick={() => onSelect(choice.location)}
        aria-label={`${group.name} 구성 ${number} 선택`} aria-describedby={differences.length ? `${id}-differences` : undefined} />
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-slate-900">구성 {number}</h4>
        {choice.regionName ? <span className="rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-600">{choice.regionName}</span> : null}
      </div>
      {differences.length ? <>
        <div id={`${id}-differences`} className="location-choice-card__differences">
          <p className="mb-2 text-xs font-bold text-amber-900">다른 내용</p>
          <dl className="space-y-3">
            {differences.map((difference) => <div key={difference.label}>
              <dt className="mb-1 text-xs font-medium text-amber-800">{difference.label}</dt>
              <dd className="whitespace-pre-wrap break-words text-base font-bold leading-6 text-slate-900">{difference.value}</dd>
            </div>)}
          </dl>
        </div>
        <details className="location-choice-card__details">
          <summary className="cursor-pointer py-3 text-sm font-medium text-blue-700">전체 내용 보기</summary>
          <div className="pb-2"><ChoiceContents choice={choice} group={group} /></div>
        </details>
      </> : <ChoiceContents choice={choice} group={group} />}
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
  // Compare the entire place group, so searching for one variant does not hide its differences or renumber it.
  const differenceDetails = useMemo(() => getChoiceDifferenceDetails(fullGroup?.choices ?? []), [fullGroup]);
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
                    <p className="mb-3 text-sm leading-6 text-slate-600">원하는 <strong className="font-semibold text-blue-700">구성 카드를 누르면 바로 선택</strong>됩니다. 전체 내용 보기는 선택 없이 펼쳐집니다.</p>
                    {fullGroup.choices.length > 1 ? <p className="mb-4 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">
                      {fullGroup.differences.length ? '다른 내용만 노란 영역에 모았습니다. 공통 내용은 전체 내용 보기에서 확인하세요.' : '이 구성들은 표시되는 식사·시간·일정·숙박과 다음 목적지가 같습니다.'}
                    </p> : null}
                    <div className="location-choice-dialog__cards">
                      {activeGroup.choices.map((choice) => <ChoiceCard key={choice.location.id} choice={choice} group={fullGroup}
                        differences={differenceDetails.get(choice.location.id) ?? []} onSelect={select} />)}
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
