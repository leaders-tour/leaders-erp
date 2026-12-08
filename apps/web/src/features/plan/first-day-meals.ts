import { pickDefaultLocationMealSet, pickFirstDayMealSetByProfile } from '@tour/domain';
import type { FirstDaySource } from '@tour/validation';
import type { MealOption } from '../../generated/graphql';
import { toMealLabel } from '../location/display';
import type { LocationVersionOption } from '../plan-template/route-autofill';
import { adjustFirstDayMealWording } from './first-day-meal-wording';
import { formatMinutesAsTime, parseTimeToMinutes } from './pickup-drop';
import { isMainPlanStopRow, type PlanStopRowBase } from './plan-stop-row';
import { MEAL_SLOTS, parseMealCellText, toMealCellText, type MealCellFields, type MealSlot } from './special-meals';

const excludeFrom = { breakfast: 8 * 60, lunch: 12 * 60, dinner: 18 * 60 } satisfies Record<MealSlot, number>;

type MealRow = Pick<PlanStopRowBase, 'rowType' | 'locationId' | 'locationVersionId' | 'mealCellText'> & {
  multiDayBlockId?: string | null;
  overnightStayId?: string | null;
  destinationCellText?: string;
  scheduleCellText?: string;
  timeCellText?: string;
};

type PickupGroup = { pickupDate?: string | null; pickupTime?: string | null; headcount?: number };
export type FirstDayTourStart = {
  status: 'confirmed' | 'pending' | 'before-first-day' | 'after-first-day';
  pickupTime?: string;
  joinDayIndex?: number;
  joinDate?: string;
  joinTimePending?: boolean;
};

/** Earlier pickups are private transfers until every participating team has joined. */
export function getFirstDayTourStart(startDate: string, groups: readonly PickupGroup[]): FirstDayTourStart {
  const firstDate = startDate.slice(0, 10);
  const travelers = groups.filter(group => group.headcount === undefined || group.headcount > 0);
  const pickupDate = (group: PickupGroup) => group.pickupDate?.slice(0, 10) || firstDate;
  const lastDate = travelers.reduce((latest, group) => pickupDate(group) > latest ? pickupDate(group) : latest, '');
  if (firstDate && lastDate && lastDate < firstDate) return { status: 'before-first-day' };
  let latest = -1;
  let pending = travelers.length === 0;
  for (const group of travelers) {
    if (pickupDate(group) !== lastDate) continue;
    const minutes = parseTimeToMinutes(group.pickupTime);
    if (minutes === null) pending = true;
    else latest = Math.max(latest, minutes);
  }
  const pickupTime = formatMinutesAsTime(latest) ?? undefined;
  if (firstDate && lastDate > firstDate) {
    const joinDayIndex = Math.round((Date.parse(lastDate) - Date.parse(firstDate)) / 86_400_000);
    return { status: 'after-first-day', joinDayIndex, joinDate: lastDate, pickupTime, joinTimePending: pending };
  }
  if (pending) return { status: 'pending', pickupTime };
  return pickupTime ? { status: 'confirmed', pickupTime } : { status: 'before-first-day' };
}

export function excludedOnTourDay(start: FirstDayTourStart, mainDayIndex: number, slot: MealSlot): boolean {
  const joinIndex = start.joinDayIndex ?? 0;
  return mainDayIndex < joinIndex || (mainDayIndex === joinIndex && isFirstDayMealExcluded(slot, start.pickupTime));
}

export function isFirstDayMealExcluded(slot: MealSlot, pickupTime?: string, afterFirstDay = false) {
  const minutes = parseTimeToMinutes(pickupTime);
  return afterFirstDay || (minutes !== null && minutes >= excludeFrom[slot]);
}

function describeTourStart(start: FirstDayTourStart): string {
  if (start.status === 'pending') {
    return start.pickupTime
      ? '일부 팀의 픽업 시각이 미정입니다. 현재 확인된 마지막 픽업은 ' + start.pickupTime + '이며, 전원 합류 전 식사는 개별 부담입니다.'
      : '마지막 픽업 시각이 정해지면 첫날 제공 식사를 확정합니다. 전원 합류 전 식사는 개별 부담입니다.';
  }
  if (start.status === 'after-first-day') {
    const date = start.joinDate?.slice(5).replace('-', '/') ?? '';
    const time = start.joinTimePending ? ' (최종 시각 미정)' : ' ' + start.pickupTime;
    return '전원 합류는 ' + date + time + ' 예정입니다. 첫날부터 합류 전까지의 식사는 개별 부담입니다.';
  }
  if (start.status === 'before-first-day') return '모든 팀이 여행 시작일 전에 합류하므로 첫날은 등록된 식사를 제공합니다.';
  return '공통 투어는 마지막 팀 픽업 시각인 ' + start.pickupTime + '에 시작합니다. 전원 합류 전 식사는 개별 부담입니다.';
}

type ScheduleTimeRow = { rowType?: PlanStopRowBase['rowType'] | null; timeCellText?: string | null };

export function firstDayMealNotice(start: FirstDayTourStart, groups: readonly PickupGroup[], rows: readonly ScheduleTimeRow[]): string | undefined {
  const joinDay = start.joinDayIndex ?? 0;
  const joinTime = parseTimeToMinutes(start.pickupTime);
  let day = -1;
  for (const row of rows) {
    if (!isMainPlanStopRow(row)) continue;
    if (++day > joinDay) break;
    for (const line of (row.timeCellText ?? '').split(/\r?\n/)) {
      const clock = /^\s*(\d{1,2}:\d{2})\b/.exec(line)?.[1]?.padStart(5, '0');
      const minutes = parseTimeToMinutes(clock);
      if (minutes !== null && (day < joinDay || (joinTime !== null && minutes < joinTime))) {
        return describeTourStart(start) + ' ' + (day + 1) + '일차 ' + clock + ' 일정은 합류 전이므로 참여 여부를 확인해 주세요.';
      }
    }
  }
  const count = groups.filter(group => group.headcount === undefined || group.headcount > 0).length;
  return count > 1 || (count === 1 && (start.status === 'pending' || start.status === 'after-first-day'))
    ? describeTourStart(start) : undefined;
}

export function captureFirstDaySource(
  row: Pick<FirstDaySource, 'timeCellText' | 'scheduleCellText' | 'mealCellText'>,
  editedMealSlots: MealSlot[], reviewMealSlots: MealSlot[] = [],
): FirstDaySource {
  return {
    timeCellText: row.timeCellText, scheduleCellText: row.scheduleCellText,
    mealCellText: row.mealCellText, editedMealSlots,
    reviewMealSlots: reviewMealSlots.filter(slot => !editedMealSlots.includes(slot)),
  };
}

/** A legacy X at the old cutoff cannot tell us which menu, if any, the employee booked. */
export function legacyMealReviewSlots(text: string, previousStart: FirstDayTourStart): MealSlot[] {
  // The older builder only applied its cutoff to a pickup on the travel start date.
  if (previousStart.status === 'before-first-day' || previousStart.status === 'after-first-day') return [];
  const meals = parseMealCellText(text);
  return MEAL_SLOTS.filter(slot => meals[slot] === 'X' && isFirstDayMealExcluded(slot, previousStart.pickupTime));
}

function mealName(value: string | null | undefined): string | undefined {
  return value ? toMealLabel(value as MealOption) : undefined;
}

/** Display and save a new itinerary from its unmasked values, so an earlier pickup can restore a meal. */
type FirstDayMealInput = {
  pickupTime?: string;
  afterFirstDay?: boolean;
  tourStart?: FirstDayTourStart;
  useEarlyMealSet: boolean;
  versions: ReadonlyMap<string, Pick<LocationVersionOption, 'mealSets'>>;
};

export function applyFirstDayPickupMeals<T extends MealRow>(rows: T[], input: FirstDayMealInput,
  wasEdited?: (row: T, slot: MealSlot) => boolean): T[] {
  const projected = projectFirstDay(rows, input, wasEdited);
  const start = input.tourStart;
  const joinDay = start?.joinDayIndex;
  if (!start || !joinDay) return projected;
  let day = -1;
  return projected.map(row => {
    if (!isMainPlanStopRow(row)) return row;
    day++;
    if (day === 0 || day > joinDay) return row;
    const meals = parseMealCellText(row.mealCellText);
    const removed = MEAL_SLOTS.filter(slot => excludedOnTourDay(start, day, slot));
    if (!removed.length) return row;
    for (const slot of removed) meals[slot] = 'X';
    const wording = adjustFirstDayMealWording(row.scheduleCellText ?? '', row.timeCellText ?? '', meals, true);
    return { ...row, ...wording, mealCellText: /^\s*(아침|점심|저녁)/m.test(row.mealCellText)
      ? toMealCellText(meals) : MEAL_SLOTS.map(slot => meals[slot]).join('\n') };
  });
}

function projectFirstDay<T extends MealRow>(rows: T[], input: FirstDayMealInput,
  wasEdited?: (row: T, slot: MealSlot) => boolean): T[] {
  const index = rows.findIndex(isMainPlanStopRow);
  const row = rows[index];
  if (!row || !(row.locationId || row.multiDayBlockId || row.overnightStayId ||
    row.destinationCellText?.trim() || row.scheduleCellText?.trim())) return rows;

  // A block supplies its own free-text meals, independently of its display location.
  const sets = row.multiDayBlockId || row.overnightStayId ? [] : input.versions.get(row.locationVersionId ?? '')?.mealSets;
  const basic = pickDefaultLocationMealSet(sets);
  const early = pickFirstDayMealSetByProfile(sets, 'FIRST_DAY_EARLY');
  const registered = input.useEarlyMealSet ? early : basic;
  const pickupTime = input.tourStart?.pickupTime ?? input.pickupTime;
  const afterFirstDay = input.tourStart ? input.tourStart.status === 'after-first-day' : input.afterFirstDay;
  const minutes = parseTimeToMinutes(pickupTime);
  const beforeBreakfastCutoff = minutes !== null && minutes < excludeFrom.breakfast;
  const original = parseMealCellText(row.mealCellText);
  const result = { ...original };
  for (const slot of MEAL_SLOTS) {
    if (isFirstDayMealExcluded(slot, pickupTime, afterFirstDay)) {
      result[slot] = 'X';
      continue;
    }
    if (wasEdited?.(row, slot) && original[slot]) continue;
    const value = original[slot];
    const needsName = !value || value === 'X' || value === '-' || value === '포함';
    if (slot === 'breakfast' && beforeBreakfastCutoff && (needsName || value === mealName(basic?.breakfast))) {
      result.breakfast = mealName(early?.breakfast) ?? mealName(basic?.breakfast) ?? '포함';
    } else if (needsName) {
      result[slot] = mealName(registered?.[slot]) ?? (beforeBreakfastCutoff ? mealName(early?.[slot]) : undefined) ?? '포함';
    }
  }
  const sameMeals = MEAL_SLOTS.every((slot) => result[slot] === original[slot]);
  const wording = adjustFirstDayMealWording(row.scheduleCellText ?? '', row.timeCellText ?? '', result, minutes !== null || afterFirstDay === true);
  if (sameMeals && wording.scheduleCellText === (row.scheduleCellText ?? '') && wording.timeCellText === (row.timeCellText ?? '')) return rows;

  const updated = { ...row };
  if (!sameMeals) {
    updated.mealCellText = /^\s*(아침|점심|저녁)/m.test(row.mealCellText)
      ? toMealCellText(result) : MEAL_SLOTS.map((slot) => result[slot]).join('\n');
  }
  if (row.scheduleCellText !== undefined) updated.scheduleCellText = wording.scheduleCellText;
  if (row.timeCellText !== undefined) updated.timeCellText = wording.timeCellText;
  return rows.map((other, i) => i === index ? updated : other);
}

/** Keep the underlying dish in slots a whole-cell editor displayed as excluded but did not change. */
export function mergeMealCellEdits(raw: string, displayed: string, edited: string, mark: (slot: MealSlot) => void,
  canEdit: (slot: MealSlot) => boolean = () => true): string {
  const before = parseMealCellText(displayed);
  const after = parseMealCellText(edited);
  const changed = MEAL_SLOTS.filter((slot) => before[slot] !== after[slot] && canEdit(slot));
  if (!changed.length) return raw;
  const result = parseMealCellText(raw);
  for (const slot of changed) {
    result[slot] = after[slot];
    mark(slot);
  }
  return toMealCellText(result);
}
