import {EditActionLabel} from '../../components/EditActionLabel';
import { useEffect, useState } from 'react';
import { useAccommodations, accommodationDisplayImageUrl } from '../accommodation/hooks';
import type { AccommodationRow } from '../accommodation/hooks';
import {
  LODGING_TYPE_CHIP_STYLES,
  LODGING_TYPE_LABELS,
  useConfirmedTripLodgings,
  useDeleteConfirmedTripLodging,
  useSeedConfirmedTripLodgings,
  useUpsertConfirmedTripLodging,
  type ConfirmedTripLodgingRow,
  type LodgingAssignmentType,
} from './lodging-hooks';

// ── 유틸 ─────────────────────────────────────────────────────────────────────

function formatDateShort(iso: string): string {
  return new Date(iso).toLocaleDateString('ko-KR', {
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
  });
}

function addDays(base: Date, n: number): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + n);
  return d;
}

function toInputDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function sumSelectedRoomCounts(optionRoomCounts: Record<string, number>): number {
  return Object.values(optionRoomCounts).reduce((s, n) => s + Math.max(0, n), 0);
}

type EstimateLodgingInfo = {
  documentNumber: string | null;
  lodgingSelections: Array<{
    dayIndex: number;
    level: string;
    customLodgingNameSnapshot: string | null;
  }>;
  extraLodgings: Array<{
    dayIndex: number;
    lodgingCount: number;
  }>;
  extraLodgingCount: number;
};

type EstimateLodgingCardItem = {
  key: string;
  typeLabel: string;
  title: string;
  dayIndex: number | null;
  detail: string;
  tone: 'upgrade' | 'custom' | 'extra' | 'discount';
  extraCount?: number;
};

const ESTIMATE_LODGING_CARD_TONES: Record<
  EstimateLodgingCardItem['tone'],
  { badge: string; border: string; day: string; dot: string }
> = {
  upgrade: {
    badge: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
    border: 'border-indigo-100',
    day: 'text-indigo-800',
    dot: 'bg-indigo-500',
  },
  custom: {
    badge: 'bg-sky-50 text-sky-700 ring-sky-200',
    border: 'border-sky-100',
    day: 'text-sky-800',
    dot: 'bg-sky-500',
  },
  extra: {
    badge: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    border: 'border-emerald-100',
    day: 'text-emerald-800',
    dot: 'bg-emerald-500',
  },
  discount: {
    badge: 'bg-slate-100 text-slate-700 ring-slate-200',
    border: 'border-slate-200',
    day: 'text-slate-800',
    dot: 'bg-slate-400',
  },
};

function buildEstimateLodgingCardItems(info: EstimateLodgingInfo | null | undefined): EstimateLodgingCardItem[] {
  if (!info) return [];

  const selectionItems = info.lodgingSelections
    .filter((selection) => selection.level !== 'LV3')
    .map((selection): EstimateLodgingCardItem | null => {
      if (selection.level === 'LV4') {
        return {
          key: `selection-lv4-${selection.dayIndex}`,
          typeLabel: '숙소 업그레이드',
          title: '숙소를 LV4 디럭스로 업그레이드',
          dayIndex: selection.dayIndex,
          detail: selection.customLodgingNameSnapshot?.trim() || '견적서 추가 및 할인 사항에 반영',
          tone: 'upgrade',
        };
      }
      if (selection.level === 'CUSTOM') {
        const lodgingName = selection.customLodgingNameSnapshot?.trim();
        return {
          key: `selection-custom-${selection.dayIndex}-${selection.customLodgingNameSnapshot ?? ''}`,
          typeLabel: '숙소 지정',
          title: lodgingName ? `숙소를 ${lodgingName}로 지정` : '숙소를 지정 숙소로 변경',
          dayIndex: selection.dayIndex,
          detail: '견적서에서 특정 숙소로 지정',
          tone: 'custom',
        };
      }
      if (selection.level === 'LV1' || selection.level === 'LV2') {
        return {
          key: `selection-${selection.level}-${selection.dayIndex}`,
          typeLabel: '숙소 할인',
          title: `숙소를 ${selection.level}로 조정`,
          dayIndex: selection.dayIndex,
          detail: '견적서 추가 및 할인 사항에 반영',
          tone: 'discount',
        };
      }
      return null;
    })
    .filter((item): item is EstimateLodgingCardItem => item !== null);

  const extraItems = info.extraLodgings
    .filter((item) => item.lodgingCount > 0)
    .map((item): EstimateLodgingCardItem => ({
      key: `extra-${item.dayIndex}`,
      typeLabel: '숙소 추가',
      title: `숙소를 ${item.lodgingCount}박 추가`,
      dayIndex: item.dayIndex,
      detail: '견적서 숙소 추가 항목에 반영',
      tone: 'extra',
      extraCount: item.lodgingCount,
    }));

  const items = [...selectionItems, ...extraItems].sort((a, b) => {
    const aDay = a.dayIndex ?? Number.MAX_SAFE_INTEGER;
    const bDay = b.dayIndex ?? Number.MAX_SAFE_INTEGER;
    if (aDay !== bDay) return aDay - bDay;
    return a.typeLabel.localeCompare(b.typeLabel);
  });

  const knownExtraCount = extraItems.reduce((sum, item) => sum + (item.extraCount ?? 0), 0);
  if (info.extraLodgingCount > knownExtraCount) {
    items.push({
      key: 'extra-total',
      typeLabel: '숙소 추가',
      title: `숙소를 ${info.extraLodgingCount - knownExtraCount}박 추가`,
      dayIndex: null,
      detail: '견적 금액에는 반영되어 있으나 저장된 일차별 내역이 없습니다.',
      tone: 'extra',
    });
  }

  return items;
}

function EstimateLodgingItemsPanel({ info }: { info?: EstimateLodgingInfo | null }) {
  const items = buildEstimateLodgingCardItems(info);
  if (items.length === 0) return null;

  return (
    <div className="border-b border-slate-100 bg-slate-50/50 px-4 py-4">
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">견적서 숙소 항목</p>
          <p className="mt-1 text-sm font-semibold text-slate-900">일차별로 반영된 숙소 조건</p>
        </div>
        {info?.documentNumber ? (
          <span className="inline-flex w-fit rounded-full bg-white px-3 py-1 text-xs font-medium text-slate-600 ring-1 ring-slate-200">
            {info.documentNumber}
          </span>
        ) : null}
      </div>

      <div className="grid gap-2 md:grid-cols-2">
        {items.map((item) => {
          const tone = ESTIMATE_LODGING_CARD_TONES[item.tone];
          return (
            <article key={item.key} className={`rounded-2xl border ${tone.border} bg-white p-3`}>
              <div className="mb-2 flex items-start justify-between gap-3">
                <p className={`text-lg font-bold leading-none ${tone.day}`}>
                  {item.dayIndex != null ? `${item.dayIndex}일차` : '일차 미지정'}
                </p>
                <span className={`inline-flex shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${tone.badge}`}>
                  {item.typeLabel}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${tone.dot}`} aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                  <p className="mt-0.5 text-xs leading-5 text-slate-500">{item.detail}</p>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

/** 숙소 + 선택된 옵션 실수 기준 스냅샷 문구 생성 */
function buildAccommodationLodgingSnapshot(
  accommodations: AccommodationRow[],
  accommodationId: string | null,
  optionRoomCounts: Record<string, number>,
): string {
  if (!accommodationId) return '';
  const acc = accommodations.find((a) => a.id === accommodationId);
  if (!acc) return '';
  const parts: string[] = [];
  for (const opt of acc.options) {
    const n = optionRoomCounts[opt.id];
    if (n && n > 0) parts.push(`${opt.roomType}×${n}`);
  }
  if (parts.length === 0) return acc.name;
  return `${acc.name} - ${parts.join(', ')}`;
}

// ── Chip ─────────────────────────────────────────────────────────────────────

function TypeChip({ type }: { type: LodgingAssignmentType }) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${LODGING_TYPE_CHIP_STYLES[type]}`}
    >
      {LODGING_TYPE_LABELS[type]}
    </span>
  );
}

// ── 숙소 검색·선택 컴포넌트 (인라인용) ──────────────────────────────────────

function AccommodationPicker({
  accommodationId,
  optionRoomCounts,
  onPickAccommodation,
  onClearAccommodation,
  onSetOptionRoomCounts,
}: {
  accommodationId: string | null;
  optionRoomCounts: Record<string, number>;
  onPickAccommodation: (accId: string, initialOptionRooms: Record<string, number>) => void;
  onClearAccommodation: () => void;
  onSetOptionRoomCounts: (next: Record<string, number>) => void;
}) {
  const { accommodations } = useAccommodations();
  const [search, setSearch] = useState('');

  const selected = accommodations.find((a) => a.id === accommodationId) ?? null;

  const filtered = search.trim()
    ? accommodations.filter(
        (a) =>
          a.name.toLowerCase().includes(search.toLowerCase()) ||
          a.region.toLowerCase().includes(search.toLowerCase()),
      )
    : accommodations;

  const bumpOptionCount = (optionId: string, delta: number) => {
    const cur = optionRoomCounts[optionId] ?? 0;
    const nextVal = Math.min(999, Math.max(1, cur + delta));
    onSetOptionRoomCounts({ ...optionRoomCounts, [optionId]: nextVal });
  };

  if (selected) {
    return (
      <div className="min-w-0 max-w-full rounded-xl border border-blue-200 bg-blue-50 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold text-blue-900">{selected.name}</p>
            {selected.bookingPriority && (
              <span className="inline-flex items-center rounded-md bg-orange-50 px-1.5 py-0.5 text-xs font-medium text-orange-600">
                ★ {selected.bookingPriority}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClearAccommodation}
            className="text-xs text-blue-500 hover:underline"
          >
            변경
          </button>
        </div>
        <div className="grid gap-2">
          {selected.options.length === 0 ? (
            <p className="text-xs text-slate-400">옵션 없음</p>
          ) : (
            selected.options.map((opt) => {
              const qty = optionRoomCounts[opt.id] ?? 0;
              const isSelected = qty > 0;
              return (
                <div
                  key={opt.id}
                  className={`min-w-0 max-w-full overflow-hidden rounded-xl border p-3 text-left transition-all ${
                    isSelected
                      ? 'border-blue-400 bg-blue-50 ring-1 ring-blue-300'
                      : 'border-slate-200 bg-white hover:border-blue-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex min-w-0 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        const next = { ...optionRoomCounts };
                        if (isSelected) delete next[opt.id];
                        else next[opt.id] = 1;
                        onSetOptionRoomCounts(next);
                      }}
                      className="flex min-w-0 flex-1 gap-2 text-left sm:gap-3"
                    >
                      <div className="h-16 w-20 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                        {opt.imageUrls[0] ? (
                          <img src={opt.imageUrls[0]} alt={opt.roomType} className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-2xl text-slate-300">🛏</div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-1">
                          <p className="font-semibold text-sm text-slate-800 leading-tight">{opt.roomType}</p>
                          {isSelected ? (
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-500 text-xs text-white">✓</span>
                          ) : (
                            <span className="text-[10px] text-slate-400 shrink-0">선택</span>
                          )}
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {opt.capacity && (
                            <span className="inline-flex items-center rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-600">
                              👤 {opt.capacity}인실
                            </span>
                          )}
                          <span className="inline-flex items-center rounded-md bg-indigo-50 px-1.5 py-0.5 text-xs font-medium text-indigo-600">
                            {opt.level}
                          </span>
                          {opt.mealIncluded && (
                            <span className="inline-flex items-center rounded-md bg-green-50 px-1.5 py-0.5 text-xs font-medium text-green-600">
                              🍽 식사포함
                            </span>
                          )}
                        </div>
                        {opt.note && (
                          <p className="mt-1.5 line-clamp-2 rounded-md bg-amber-50 px-2 py-1 text-xs leading-snug text-amber-700">
                            ⚠ {opt.note}
                          </p>
                        )}
                      </div>
                    </button>
                  </div>

                  {isSelected && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-blue-100 pt-2">
                      <span className="text-xs text-slate-500">이 옵션 실수</span>
                      <div className="flex items-center gap-0">
                        <button
                          type="button"
                          onClick={() => bumpOptionCount(opt.id, -1)}
                          className="flex h-8 w-8 items-center justify-center rounded-l-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                        >
                          −
                        </button>
                        <span className="flex h-8 min-w-[2rem] items-center justify-center border-y border-slate-200 bg-slate-50 px-2 text-sm font-semibold text-slate-800">
                          {qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => bumpOptionCount(opt.id, 1)}
                          className="flex h-8 w-8 items-center justify-center rounded-r-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  )}

                  {opt.imageUrls.length > 1 && (
                    <div className="mt-2.5 flex w-full max-w-full gap-1.5 overflow-x-auto pb-0.5">
                      {opt.imageUrls.slice(1).map((url, i) => (
                        <div key={i} className="h-14 w-20 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                          <img src={url} alt={`${opt.roomType} ${i + 2}`} className="h-full w-full object-cover" />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-1.5">
      <input
        className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-sm"
        placeholder="숙소 이름·지역 검색..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <div className="max-h-44 grid gap-1 overflow-y-auto pr-0.5">
        {filtered.length === 0 ? (
          <p className="py-3 text-center text-xs text-slate-400">결과 없음</p>
        ) : (
          filtered.map((acc) => (
            <AccommodationListItem
              key={acc.id}
              acc={acc}
              onSelect={() => {
                const firstOpt = acc.options[0];
                if (acc.options.length === 1 && firstOpt) {
                  onPickAccommodation(acc.id, { [firstOpt.id]: 1 });
                } else {
                  onPickAccommodation(acc.id, {});
                }
              }}
            />
          ))
        )}
      </div>
    </div>
  );
}

function AccommodationListItem({
  acc,
  onSelect,
}: {
  acc: AccommodationRow;
  onSelect: () => void;
}) {
  const firstImg = accommodationDisplayImageUrl(acc);
  return (
    <button
      type="button"
      onClick={onSelect}
      className="flex items-center gap-2.5 rounded-xl border border-slate-200 p-2 text-left hover:border-blue-300 hover:bg-blue-50 transition-colors"
    >
      <div className="h-10 w-14 shrink-0 overflow-hidden rounded-lg bg-slate-100">
        {firstImg ? (
          <img src={firstImg} alt={acc.name} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-xl text-slate-300">🏨</div>
        )}
      </div>
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-800 truncate">{acc.name}</p>
        <p className="text-xs text-slate-400">{acc.region} · 옵션 {acc.options.length}개</p>
      </div>
    </button>
  );
}

// ── 인라인 배정 폼 ────────────────────────────────────────────────────────────

interface DayForm {
  type: LodgingAssignmentType;
  accommodationId: string | null;
  /** 선택된 숙소 옵션 id → 해당 옵션 실수 */
  optionRoomCounts: Record<string, number>;
  lodgingNameSnapshot: string;
  roomCount: number;
  bookingMemo: string;
}

function makeDayForm(lodging?: ConfirmedTripLodgingRow | null): DayForm {
  if (lodging) {
    const optionRoomCounts: Record<string, number> = {};
    for (const o of lodging.optionAssignments ?? []) {
      optionRoomCounts[o.accommodationOptionId] = o.roomCount;
    }
    return {
      type: lodging.type,
      accommodationId: lodging.accommodationId,
      optionRoomCounts,
      lodgingNameSnapshot: lodging.lodgingNameSnapshot,
      roomCount: lodging.roomCount,
      bookingMemo: lodging.bookingMemo ?? '',
    };
  }
  return {
    type: 'ACCOMMODATION',
    accommodationId: null,
    optionRoomCounts: {},
    lodgingNameSnapshot: '',
    roomCount: 1,
    bookingMemo: '',
  };
}

function InlineForm({
  tripId,
  dayIndex,
  checkInDate,
  checkOutDate,
  existing,
  onSaved,
  onCancel,
}: {
  tripId: string;
  dayIndex: number;
  checkInDate: Date;
  checkOutDate: Date;
  existing?: ConfirmedTripLodgingRow | null;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<DayForm>(() => makeDayForm(existing));
  const { accommodations } = useAccommodations();
  const { upsertLodging, loading } = useUpsertConfirmedTripLodging(tripId);

  const set = <K extends keyof DayForm>(k: K, v: DayForm[K]) =>
    setForm((prev) => ({ ...prev, [k]: v }));

  useEffect(() => {
    if (form.type !== 'ACCOMMODATION') return;
    const snapshot = buildAccommodationLodgingSnapshot(
      accommodations,
      form.accommodationId,
      form.optionRoomCounts,
    );
    setForm((prev) => (prev.lodgingNameSnapshot !== snapshot ? { ...prev, lodgingNameSnapshot: snapshot } : prev));
  }, [accommodations, form.accommodationId, form.optionRoomCounts, form.type]);

  const handleSave = async () => {
    try {
      const basePayload = {
        id: existing?.id,
        confirmedTripId: tripId,
        dayIndex,
        checkInDate: toInputDate(checkInDate),
        checkOutDate: toInputDate(checkOutDate),
        type: form.type,
        lodgingNameSnapshot: form.lodgingNameSnapshot.trim() || LODGING_TYPE_LABELS[form.type],
        bookingMemo: form.bookingMemo.trim() || null,
      };

      if (form.type === 'ACCOMMODATION') {
        if (!form.accommodationId) {
          window.alert('숙소를 선택해 주세요.');
          return;
        }
        const optionAssignments = Object.entries(form.optionRoomCounts)
          .filter(([, c]) => c > 0)
          .map(([accommodationOptionId, roomCount]) => ({ accommodationOptionId, roomCount }));
        if (optionAssignments.length === 0) {
          window.alert('객실 옵션을 1개 이상 선택해 주세요.');
          return;
        }
        await upsertLodging({
          ...basePayload,
          accommodationId: form.accommodationId,
          optionAssignments,
        });
      } else {
        await upsertLodging({
          ...basePayload,
          accommodationId: null,
          roomCount: form.roomCount,
        });
      }
      onSaved();
    } catch (e) {
      window.alert(e instanceof Error ? e.message : '저장 실패');
    }
  };

  const changeType = (t: LodgingAssignmentType) => {
    setForm((prev) => ({
      ...prev,
      type: t,
      accommodationId: null,
      optionRoomCounts: {},
      roomCount: 1,
      ...(t === 'ACCOMMODATION'
        ? { lodgingNameSnapshot: '' }
        : t !== 'CUSTOM_TEXT'
          ? { lodgingNameSnapshot: LODGING_TYPE_LABELS[t] }
          : {}),
    }));
  };

  return (
    <div className="mt-3 min-w-0 max-w-full rounded-2xl border border-slate-200 bg-white shadow-sm">
      {/* 헤더 */}
      <div className="border-b border-slate-100 bg-slate-50 px-4 py-3">
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">숙소 배정</p>
      </div>

      <div className="grid min-w-0 gap-5 p-4">
        {/* ① 타입 탭 */}
        <div>
          <p className="mb-2 text-xs font-medium text-slate-400">타입</p>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(LODGING_TYPE_LABELS) as LodgingAssignmentType[])
              .filter((t) => t !== 'LV3' && t !== 'LV4')
              .map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => changeType(t)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    form.type === t
                      ? 'bg-slate-800 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {LODGING_TYPE_LABELS[t]}
                </button>
              ))}
          </div>
        </div>

        {/* ② 숙소 선택 또는 이름 입력 */}
        {form.type === 'ACCOMMODATION' ? (
          <div>
            <p className="mb-2 text-xs font-medium text-slate-400">숙소 및 객실 옵션</p>
            <AccommodationPicker
              accommodationId={form.accommodationId}
              optionRoomCounts={form.optionRoomCounts}
              onPickAccommodation={(accId, initialOptionRooms) => {
                setForm((prev) => ({
                  ...prev,
                  accommodationId: accId,
                  optionRoomCounts: initialOptionRooms,
                }));
              }}
              onClearAccommodation={() => {
                setForm((prev) => ({
                  ...prev,
                  accommodationId: null,
                  optionRoomCounts: {},
                  lodgingNameSnapshot: '',
                }));
              }}
              onSetOptionRoomCounts={(next) => set('optionRoomCounts', next)}
            />
          </div>
        ) : (
          <div>
            <p className="mb-2 text-xs font-medium text-slate-400">숙소명</p>
            <input
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-slate-400 focus:outline-none"
              value={form.lodgingNameSnapshot}
              onChange={(e) => set('lodgingNameSnapshot', e.target.value)}
              placeholder="숙소 이름을 입력하세요"
            />
          </div>
        )}

        {/* ③ 객실수 + 메모 */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {form.type === 'ACCOMMODATION' ? (
            <div>
              <p className="mb-2 text-xs font-medium text-slate-400">객실 합계</p>
              <p className="text-sm font-semibold text-slate-800">{sumSelectedRoomCounts(form.optionRoomCounts)}실</p>
              <p className="mt-1 text-[10px] text-slate-400">옵션별 실수의 합이 저장됩니다</p>
            </div>
          ) : (
            <div>
              <p className="mb-2 text-xs font-medium text-slate-400">객실수</p>
              <div className="flex items-center gap-0">
                <button
                  type="button"
                  onClick={() => set('roomCount', Math.max(1, form.roomCount - 1))}
                  className="flex h-9 w-9 items-center justify-center rounded-l-xl border border-slate-200 bg-slate-50 text-lg font-medium text-slate-600 hover:bg-slate-100"
                >
                  −
                </button>
                <span className="flex h-9 min-w-[2.5rem] items-center justify-center border-y border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800">
                  {form.roomCount}
                </span>
                <button
                  type="button"
                  onClick={() => set('roomCount', form.roomCount + 1)}
                  className="flex h-9 w-9 items-center justify-center rounded-r-xl border border-slate-200 bg-slate-50 text-lg font-medium text-slate-600 hover:bg-slate-100"
                >
                  +
                </button>
              </div>
            </div>
          )}
          <div>
            <p className="mb-2 text-xs font-medium text-slate-400">메모</p>
            <input
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-slate-400 focus:outline-none"
              value={form.bookingMemo}
              onChange={(e) => set('bookingMemo', e.target.value)}
              placeholder="내부 메모"
            />
          </div>
        </div>
      </div>

      {/* 버튼 영역 */}
      <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 bg-slate-50 px-4 py-3">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-xl border border-slate-200 bg-white px-4 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
        >
          취소
        </button>
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={loading}
          className="rounded-xl bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
        >
          {loading ? '저장 중...' : '저장'}
        </button>
      </div>
    </div>
  );
}

// ── 하루 섹션 ─────────────────────────────────────────────────────────────────

function DayRow({
  tripId,
  dayIndex,
  checkInDate,
  checkOutDate,
  lodging,
  onDelete,
  compact = false,
}: {
  tripId: string;
  dayIndex: number;
  checkInDate: Date | null;
  checkOutDate: Date | null;
  lodging: ConfirmedTripLodgingRow | null;
  onDelete: (id: string) => void;
  compact?: boolean;
}) {
  const [editing, setEditing] = useState(false);

  const thumbUrl =
    lodging?.optionAssignments.flatMap((a) => a.accommodationOption.imageUrls ?? [])[0] ??
    lodging?.accommodation?.options.flatMap((o) => o.imageUrls)[0] ??
    null;

  const inlineForm = editing && (
    <InlineForm
      tripId={tripId}
      dayIndex={dayIndex}
      checkInDate={checkInDate ?? new Date()}
      checkOutDate={checkOutDate ?? addDays(checkInDate ?? new Date(), 1)}
      existing={lodging}
      onSaved={() => setEditing(false)}
      onCancel={() => setEditing(false)}
    />
  );

  /* ── 컴팩트 한 줄 (embedded 모드용) ── */
  if (compact) {
    const dateLabel =
      checkInDate && checkOutDate
        ? `${formatDateShort(checkInDate.toISOString())} → ${formatDateShort(checkOutDate.toISOString())}`
        : null;

    return (
      <div>
        <div className="flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-slate-50 transition-colors">
          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[10px] font-bold text-slate-600">
            {dayIndex}
          </span>
          {dateLabel && (
            <span className="shrink-0 text-xs text-slate-400 w-28">{dateLabel}</span>
          )}
          <div className="flex-1 min-w-0 flex items-center gap-1.5">
            {lodging ? (
              <>
                {thumbUrl && (
                  <img src={thumbUrl} alt="" className="h-6 w-8 shrink-0 rounded object-cover border border-slate-100" />
                )}
                <TypeChip type={lodging.type} />
                <span className="text-xs font-medium text-slate-700 truncate">{lodging.lodgingNameSnapshot}</span>
                {lodging.roomCount > 1 && (
                  <span className="text-xs text-slate-400 shrink-0">{lodging.roomCount}실</span>
                )}
                {lodging.conflictWarnings.length > 0 && (
                  <div className="group relative shrink-0">
                    <span className="cursor-help rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-medium text-red-600">
                      ⚠{lodging.conflictWarnings.length}
                    </span>
                    <div className="absolute left-0 bottom-full mb-1 z-10 hidden group-hover:block w-48 rounded-xl bg-red-50 border border-red-200 p-2 shadow-lg text-xs text-red-700">
                      {lodging.conflictWarnings.map((w, i) => (
                        <p key={i}>{w.conflictingTripLeaderName} ({formatDateShort(w.overlapStartDate)})</p>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <span className="text-xs text-slate-300 italic">미배정</span>
            )}
          </div>
          {!editing && (
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => setEditing(true)}
                className={`rounded-lg px-2 py-0.5 text-xs font-medium transition-colors ${
                  lodging ? 'text-slate-400 hover:text-slate-600 hover:bg-slate-100' : 'text-blue-600 hover:bg-blue-50'
                }`}
              >
                {lodging ? <EditActionLabel>편집</EditActionLabel> : '+ 배정'}
              </button>
              {lodging && (
                <button
                  type="button"
                  onClick={() => onDelete(lodging.id)}
                  className="rounded-lg p-0.5 text-slate-200 hover:text-red-400 hover:bg-red-50 transition-colors"
                  title="삭제"
                >
                  ✕
                </button>
              )}
            </div>
          )}
        </div>
        {editing && <div className="mb-1">{inlineForm}</div>}
      </div>
    );
  }

  /* ── 기본 카드 뷰 (배정 페이지용) ── */
  return (
    <div className="min-w-0 max-w-full rounded-2xl border border-slate-100 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white shrink-0">
            {dayIndex}
          </span>
          <div>
            <p className="text-sm font-semibold text-slate-800">{dayIndex}일차 숙박</p>
            {checkInDate && checkOutDate && (
              <p className="text-xs text-slate-400">
                {formatDateShort(checkInDate.toISOString())} → {formatDateShort(checkOutDate.toISOString())}
              </p>
            )}
          </div>
        </div>
        {!editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
              lodging
                ? 'border border-slate-200 text-slate-600 hover:bg-slate-50'
                : 'bg-blue-600 text-white hover:bg-blue-700'
            }`}
          >
            {lodging ? <EditActionLabel>편집</EditActionLabel> : '배정'}
          </button>
        )}
      </div>

      {lodging && !editing && (
        <div className="mt-3 flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5">
          {thumbUrl ? (
            <img src={thumbUrl} alt="" className="h-10 w-14 shrink-0 rounded-lg object-cover border border-slate-100" />
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-200 text-xl text-slate-400">
              🏨
            </div>
          )}
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-slate-800 truncate">{lodging.lodgingNameSnapshot}</p>
            <div className="mt-0.5 flex items-center gap-1.5 flex-wrap">
              <TypeChip type={lodging.type} />
              {lodging.roomCount > 1 && (
                <span className="text-xs text-slate-400">{lodging.roomCount}실</span>
              )}
            </div>
          </div>
          {lodging.conflictWarnings.length > 0 && (
            <div className="group relative shrink-0">
              <span className="cursor-help rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-600">
                ⚠ {lodging.conflictWarnings.length}
              </span>
              <div className="absolute right-0 bottom-full mb-1 z-10 hidden group-hover:block w-52 rounded-xl bg-red-50 border border-red-200 p-2 shadow-lg text-xs text-red-700">
                {lodging.conflictWarnings.map((w, i) => (
                  <p key={i}>{w.conflictingTripLeaderName} ({formatDateShort(w.overlapStartDate)})</p>
                ))}
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => onDelete(lodging.id)}
            className="shrink-0 rounded-lg p-1.5 text-slate-300 hover:bg-red-50 hover:text-red-400 transition-colors"
            title="삭제"
          >
            ✕
          </button>
        </div>
      )}

      {editing && inlineForm}
    </div>
  );
}

// ── 메인 LodgingSection ───────────────────────────────────────────────────────

export function LodgingSection({
  tripId,
  hasPlan,
  totalDays,
  travelStartDate,
  estimateLodgingInfo,
  embedded = false,
}: {
  tripId: string;
  hasPlan: boolean;
  totalDays?: number | null;
  travelStartDate?: string | null;
  estimateLodgingInfo?: EstimateLodgingInfo | null;
  embedded?: boolean;
}) {
  const { lodgings, loading } = useConfirmedTripLodgings(tripId);
  const { deleteLodging } = useDeleteConfirmedTripLodging(tripId);
  const { seedLodgings, loading: seeding } = useSeedConfirmedTripLodgings(tripId);
  const [seedConfirm, setSeedConfirm] = useState(false);
  // totalDays가 없을 때 직접 입력
  const [manualNights, setManualNights] = useState<number | null>(null);

  const handleDelete = async (id: string) => {
    if (!window.confirm('이 숙소를 삭제하시겠습니까?')) return;
    await deleteLodging(id).catch((e) => window.alert(e instanceof Error ? e.message : '삭제 실패'));
  };

  const handleSeed = async () => {
    setSeedConfirm(false);
    await seedLodgings().catch((e) => window.alert(e instanceof Error ? e.message : '가져오기 실패'));
  };

  // 일차별 날짜 계산
  const derivedNights = totalDays != null && totalDays > 1 ? totalDays - 1 : null;
  const nights = derivedNights ?? manualNights;
  const baseDate = travelStartDate ? new Date(travelStartDate) : null;

  // dayIndex → 배정된 숙소 맵
  const lodgingByDay = new Map<number, ConfirmedTripLodgingRow>();
  for (const l of lodgings) {
    lodgingByDay.set(l.dayIndex, l);
  }

  // 일차가 있으면 day rows, 없으면 기존 lodgings만 표시
  const dayIndices: number[] =
    nights != null
      ? Array.from({ length: nights }, (_, i) => i + 1)
      : Array.from(new Set(lodgings.map((l) => l.dayIndex))).sort((a, b) => a - b);

  const dayList = (
    <div className="grid gap-0.5">
      {loading ? (
        <p className="py-4 text-center text-xs text-slate-400">불러오는 중...</p>
      ) : dayIndices.length === 0 && nights == null ? (
        <div className="flex items-center gap-2 py-2">
          <span className="text-xs text-slate-400">박수 입력:</span>
          <input
            type="number"
            min={1}
            max={30}
            placeholder="박"
            className="w-14 rounded-lg border border-slate-200 px-2 py-1 text-xs text-center"
            value={manualNights ?? ''}
            onChange={(e) => {
              const v = parseInt(e.target.value, 10);
              setManualNights(v > 0 ? v : null);
            }}
          />
        </div>
      ) : dayIndices.length === 0 ? (
        <p className="py-4 text-center text-xs text-slate-400">배정된 숙소가 없습니다.</p>
      ) : (
        dayIndices.map((dayIdx) => {
          const checkIn = baseDate ? addDays(baseDate, dayIdx - 1) : null;
          const checkOut = checkIn ? addDays(checkIn, 1) : null;
          return (
            <DayRow
              key={dayIdx}
              tripId={tripId}
              dayIndex={dayIdx}
              checkInDate={checkIn}
              checkOutDate={checkOut}
              lodging={lodgingByDay.get(dayIdx) ?? null}
              onDelete={(id) => void handleDelete(id)}
              compact={embedded}
            />
          );
        })
      )}
    </div>
  );

  /* ── 견적 덮어쓰기 모달 ── */
  const seedModal = seedConfirm && (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-xl">
        <h3 className="text-base font-semibold text-slate-900 mb-2">견적에서 가져오기</h3>
        <p className="text-sm text-slate-600 mb-5">
          기존 배정 데이터를 모두 삭제하고 견적 기준으로 다시 채웁니다. 계속하시겠습니까?
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setSeedConfirm(false)}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50"
          >
            취소
          </button>
          <button
            type="button"
            onClick={() => void handleSeed()}
            className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
          >
            덮어쓰기
          </button>
        </div>
      </div>
    </div>
  );

  /* ── embedded 모드: 래퍼 없이 내용만 반환 ── */
  if (embedded) {
    return (
      <>
        <div className="flex items-center justify-between mb-1">
          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wide">
            숙소{nights != null ? ` · ${nights}박` : ''}
          </span>
          {hasPlan && (
            <button
              type="button"
              disabled={seeding}
              onClick={() => {
                if (lodgings.length > 0) setSeedConfirm(true);
                else void handleSeed();
              }}
              className="text-xs text-slate-400 hover:text-slate-600 disabled:opacity-50"
            >
              {seeding ? '불러오는 중...' : '견적에서 가져오기'}
            </button>
          )}
        </div>
        {dayList}
        {seedModal}
      </>
    );
  }

  /* ── 독립 카드 모드 ── */
  return (
    <section className="min-w-0 max-w-full rounded-3xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">숙소 배정</h2>
          {nights != null && (
            <p className="text-xs text-slate-400 mt-0.5">{nights}박</p>
          )}
        </div>
        {hasPlan && (
          <button
            type="button"
            disabled={seeding}
            onClick={() => {
              if (lodgings.length > 0) setSeedConfirm(true);
              else void handleSeed();
            }}
            className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            {seeding ? '불러오는 중...' : '견적에서 가져오기'}
          </button>
        )}
      </div>
      {derivedNights == null && (
        <div className="px-4 pt-3 pb-0 flex items-center gap-2">
          <span className="text-xs text-slate-500">여행 일정 정보가 없습니다. 박수를 직접 입력하세요:</span>
          <input
            type="number"
            min={1}
            max={30}
            placeholder="박"
            className="w-16 rounded-xl border border-slate-200 px-2 py-1 text-sm text-center"
            value={manualNights ?? ''}
            onChange={(e) => {
              const v = parseInt(e.target.value, 10);
              setManualNights(v > 0 ? v : null);
            }}
          />
          <span className="text-xs text-slate-400">박</span>
        </div>
      )}
      <EstimateLodgingItemsPanel info={estimateLodgingInfo} />
      <div className="p-4">{dayList}</div>
      {seedModal}
    </section>
  );
}
