/**
 * 특식 5종 규칙 기반 배치: 상수, mealCellText 변환, assignment 타입, 샤브샤브 제약/삼겹살 추천 규칙.
 * 일정빌더/템플릿/멀티데이블록에서 공통 사용.
 */

import {
  SPECIAL_MEAL_DESTINATION_RULES_DEFAULT,
  type SpecialMealDestinationRulesPayload,
} from '@tour/validation';
import { includesLocationNameKeyword } from '../location/display';

// --- 상수 ---

export const SPECIAL_MEAL_KINDS = ['샤브샤브', '삼겹살 뷔페', '삼겹살파티', '허르헉', '샤슬릭'] as const;
export type SpecialMealKind = (typeof SPECIAL_MEAL_KINDS)[number];

export const SAMGYEOPSAL_SPECIAL_MEAL_KINDS = ['삼겹살 뷔페', '삼겹살파티'] as const;

export function usesSamgyeopsalDestinationRules(
  meal: SpecialMealKind,
): meal is (typeof SAMGYEOPSAL_SPECIAL_MEAL_KINDS)[number] {
  return (SAMGYEOPSAL_SPECIAL_MEAL_KINDS as readonly SpecialMealKind[]).includes(meal);
}

function resolveSpecialMealFromText(value: string): SpecialMealKind | null {
  for (const kind of SPECIAL_MEAL_KINDS) {
    if (value.includes(kind)) {
      return kind;
    }
  }
  return null;
}

export const MEAL_SLOTS = ['breakfast', 'lunch', 'dinner'] as const;
export type MealSlot = (typeof MEAL_SLOTS)[number];

const MEAL_SLOT_LABELS: Record<MealSlot, string> = {
  breakfast: '아침',
  lunch: '점심',
  dinner: '저녁',
};

export function mealSlotToLabel(slot: MealSlot): string {
  return MEAL_SLOT_LABELS[slot];
}

export function labelToMealSlot(label: string): MealSlot | null {
  const t = label.trim();
  if (t === '아침') return 'breakfast';
  if (t === '점심') return 'lunch';
  if (t === '저녁') return 'dinner';
  return null;
}

// --- mealCellText 파싱/직렬화 ---

export interface MealCellFields {
  breakfast: string;
  lunch: string;
  dinner: string;
}

export function parseMealCellText(value: string | null | undefined): MealCellFields {
  const lines = (value ?? '').split(/\r?\n/);
  if (lines.length === 3 && !lines.some(line => /^\s*(아침|점심|저녁)/.test(line))) {
    return { breakfast: lines[0]!.trim(), lunch: lines[1]!.trim(), dinner: lines[2]!.trim() };
  }
  const result: MealCellFields = {
    breakfast: '',
    lunch: '',
    dinner: '',
  };
  const text = value?.trim() ?? '';
  if (!text || text === '-') {
    return result;
  }

  const unlabeled: string[] = [];
  text.split('\n').forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const breakfastMatch = /^아침\s*[:：]?\s*(.*)$/.exec(trimmed);
    if (breakfastMatch) {
      result.breakfast = breakfastMatch[1]?.trim() ?? '';
      return;
    }
    const lunchMatch = /^점심\s*[:：]?\s*(.*)$/.exec(trimmed);
    if (lunchMatch) {
      result.lunch = lunchMatch[1]?.trim() ?? '';
      return;
    }
    const dinnerMatch = /^저녁\s*[:：]?\s*(.*)$/.exec(trimmed);
    if (dinnerMatch) {
      result.dinner = dinnerMatch[1]?.trim() ?? '';
      return;
    }
    unlabeled.push(trimmed);
  });

  if (!result.breakfast && unlabeled[0]) result.breakfast = unlabeled[0];
  if (!result.lunch && unlabeled[1]) result.lunch = unlabeled[1];
  if (!result.dinner && unlabeled[2]) result.dinner = unlabeled[2];

  return result;
}

export function toMealCellText(fields: MealCellFields): string {
  return [
    fields.breakfast ? `아침 ${fields.breakfast}` : '',
    fields.lunch ? `점심 ${fields.lunch}` : '',
    fields.dinner ? `저녁 ${fields.dinner}` : '',
  ]
    .filter((line) => line.length > 0)
    .join('\n');
}

// --- Assignment ---

export interface SpecialMealAssignment {
  specialMeal: SpecialMealKind;
  dayIndex: number;
  mealSlot: MealSlot;
}

export type SpecialMealOriginalSlotValues = Record<string, string>;

export interface SpecialMealSelectionValue {
  dayIndex: number;
  mealSlot: MealSlot;
}

/** 특식 종류별 (일차·끼니) 배치. 빈 배열 = 해당 종 미배치. 동일 종·동일 일차는 UI에서 끼니 하나만 유지. */
export type SpecialMealSelectionMap = Record<SpecialMealKind, SpecialMealSelectionValue[]>;

export function createEmptySpecialMealSelectionMap(): SpecialMealSelectionMap {
  return {
    샤브샤브: [],
    '삼겹살 뷔페': [],
    삼겹살파티: [],
    허르헉: [],
    샤슬릭: [],
  };
}

export interface PlanRowForSpecialMeals {
  blockedMealSlots?: MealSlot[];
  mealCellText: string;
  destinationCellText?: string | null;
  scheduleCellText?: string | null;
}

/** planRows에서 특식 5종 배치 상태를 역산 */
export function getAssignmentsFromPlanRows(
  rows: PlanRowForSpecialMeals[],
): SpecialMealAssignment[] {
  const assignments: SpecialMealAssignment[] = [];
  rows.forEach((row, dayIndex) => {
    const fields = parseMealCellText(row.mealCellText);
    (MEAL_SLOTS as readonly MealSlot[]).forEach((slot) => {
      const value = fields[slot].trim();
      const specialMeal = resolveSpecialMealFromText(value);
      if (specialMeal) {
        assignments.push({
          specialMeal,
          dayIndex,
          mealSlot: slot,
        });
      }
    });
  });
  return assignments;
}

// --- Row context (후보/추천 계산용) ---

export interface SpecialMealRowContext {
  dayIndex: number;
  mealSlot: MealSlot;
  destinationCellText?: string | null;
  scheduleCellText?: string | null;
}

export function getSpecialMealSlotKey(dayIndex: number, mealSlot: MealSlot): string {
  return `${dayIndex}:${mealSlot}`;
}

function getRowCombinedText(ctx: SpecialMealRowContext): string {
  const d = ctx.destinationCellText?.trim() ?? '';
  const s = ctx.scheduleCellText?.trim() ?? '';
  return [d, s].filter(Boolean).join('\n');
}

/** 울란바토르 지역 여부 (destination/schedule 텍스트 기준) */
export function isUlaanbaatarRow(ctx: SpecialMealRowContext): boolean {
  return includesLocationNameKeyword(getRowCombinedText(ctx), '울란바토르');
}

/** GraphQL에서 채운 목적지 이름 줄(일정 셀 텍스트와 부분 일치) */
export type SpecialMealDestinationRules = SpecialMealDestinationRulesPayload & {
  shabushabuResolvedNameLines?: string[][];
};

/** 설정 미로드·테스트용 기본 규칙 (@tour/validation과 동일) */
export const DEFAULT_SPECIAL_MEAL_DESTINATION_RULES = SPECIAL_MEAL_DESTINATION_RULES_DEFAULT;

// --- 샤브샤브 ---

/** 샤브샤브 배치 가능 후보 (허용 제한 없음 — 모든 일차에서 배치 가능) */
export function getShabushabuAllowedCandidates(
  rowContexts: SpecialMealRowContext[],
  _rules?: SpecialMealDestinationRules,
): SpecialMealRowContext[] {
  return rowContexts;
}

export function isShabushabuAllowed(
  _ctx: SpecialMealRowContext,
  _rules?: SpecialMealDestinationRules,
): boolean {
  return true;
}

// --- 삼겹살파티: soft recommendation (지역별 우선 추천지) ---

function inferRegion(
  ctx: SpecialMealRowContext,
  rules: SpecialMealDestinationRules,
): string | null {
  const text = getRowCombinedText(ctx).toLowerCase();
  for (const { keyword, regionLabel } of rules.samgyeopsalRegionKeywordMap) {
    if (text.includes(keyword.toLowerCase())) {
      return regionLabel;
    }
  }
  return null;
}

function getLocationPriorityInRegion(
  region: string,
  rules: SpecialMealDestinationRules,
): string[] {
  const block = rules.samgyeopsalPriorityByRegion.find((p) => p.regionLabel === region);
  return block?.orderedLocationKeywords ?? [];
}

export function getSamgyeopsalRecommendationRank(
  ctx: SpecialMealRowContext,
  rules: SpecialMealDestinationRules = SPECIAL_MEAL_DESTINATION_RULES_DEFAULT,
): number | null {
  const region = inferRegion(ctx, rules);
  if (!region) {
    return null;
  }
  const priorityList = getLocationPriorityInRegion(region, rules);
  const text = getRowCombinedText(ctx).toLowerCase();
  const index = priorityList.findIndex((loc) => text.includes(loc.toLowerCase()));
  return index >= 0 ? index + 1 : null;
}

/** 삼겹살파티 추천 순서로 정렬 */
export function getSamgyeopsalRecommendedCandidates(
  rowContexts: SpecialMealRowContext[],
  rules: SpecialMealDestinationRules = SPECIAL_MEAL_DESTINATION_RULES_DEFAULT,
): SpecialMealRowContext[] {
  const withScore = rowContexts.map((ctx) => {
    const region = inferRegion(ctx, rules);
    const text = getRowCombinedText(ctx).toLowerCase();
    const priorityList = region ? getLocationPriorityInRegion(region, rules) : [];
    let order = priorityList.length;
    const idx = priorityList.findIndex((loc) => text.includes(loc.toLowerCase()));
    if (idx >= 0) {
      order = idx;
    }
    return { ctx, order };
  });
  withScore.sort((a, b) => a.order - b.order);
  return withScore.map((x) => x.ctx);
}

export function isSamgyeopsalRecommended(
  ctx: SpecialMealRowContext,
  rules: SpecialMealDestinationRules = SPECIAL_MEAL_DESTINATION_RULES_DEFAULT,
): boolean {
  return getSamgyeopsalRecommendationRank(ctx, rules) !== null;
}

function inferShashlikRegion(
  ctx: SpecialMealRowContext,
  rules: SpecialMealDestinationRules,
): string | null {
  const text = getRowCombinedText(ctx).toLowerCase();
  for (const { keyword, regionLabel } of rules.shashlikRegionKeywordMap) {
    if (text.includes(keyword.toLowerCase())) {
      return regionLabel;
    }
  }
  return null;
}

function getShashlikLocationPriorityInRegion(region: string, rules: SpecialMealDestinationRules): string[] {
  const block = rules.shashlikPriorityByRegion.find((p) => p.regionLabel === region);
  return block?.orderedLocationKeywords ?? [];
}

export function getShashlikRecommendationRank(
  ctx: SpecialMealRowContext,
  rules: SpecialMealDestinationRules = SPECIAL_MEAL_DESTINATION_RULES_DEFAULT,
): number | null {
  const region = inferShashlikRegion(ctx, rules);
  if (!region) {
    return null;
  }
  const priorityList = getShashlikLocationPriorityInRegion(region, rules);
  const text = getRowCombinedText(ctx).toLowerCase();
  const index = priorityList.findIndex((loc) => text.includes(loc.toLowerCase()));
  return index >= 0 ? index + 1 : null;
}

export function isShashlikRecommended(
  ctx: SpecialMealRowContext,
  rules: SpecialMealDestinationRules = SPECIAL_MEAL_DESTINATION_RULES_DEFAULT,
): boolean {
  return getShashlikRecommendationRank(ctx, rules) !== null;
}

/** 삼겹살 검증 안내용 */
export function formatSamgyeopsalRecommendationHint(rules: SpecialMealDestinationRules): string {
  const flat = rules.samgyeopsalPriorityByRegion.flatMap((p) => p.orderedLocationKeywords);
  const unique = [...new Set(flat)];
  if (unique.length === 0) {
    return '설정된 추천지 없음';
  }
  const head = unique.slice(0, 6);
  const tail = unique.length > 6 ? ` 외 ${unique.length - 6}곳` : '';
  return head.join(', ') + tail;
}

/** 샤슬릭 검증·안내용 */
export function formatShashlikRecommendationHint(rules: SpecialMealDestinationRules): string {
  const flat = rules.shashlikPriorityByRegion.flatMap((p) => p.orderedLocationKeywords);
  const unique = [...new Set(flat)];
  if (unique.length === 0) {
    return '설정된 추천지 없음';
  }
  const head = unique.slice(0, 6);
  const tail = unique.length > 6 ? ` 외 ${unique.length - 6}곳` : '';
  return head.join(', ') + tail;
}

// --- mealCellText에 특식 배치 반영 ---

/** 한 row의 mealCellText에서 특정 slot 내용을 특식 이름으로 설정/해제 */
export function setSpecialMealInMealCellText(
  mealCellText: string,
  mealSlot: MealSlot,
  specialMeal: SpecialMealKind | null,
): string {
  const fields = parseMealCellText(mealCellText);
  const current = fields[mealSlot].trim();
  const nextContent = specialMeal ?? '';
  // 기존 값에 해당 특식만 들어있는 경우 치환, 아니면 덧붙이기/제거는 단순 치환으로
  let nextSlot = nextContent;
  if (!specialMeal && current) {
    // 제거: 해당 특식 이름만 제거
    nextSlot = current
      .split(/[,/]/)
      .map((s) => s.trim())
      .filter((s) => s && !SPECIAL_MEAL_KINDS.some((k) => s.includes(k)))
      .join(', ');
  }
  const next: MealCellFields = { ...fields, [mealSlot]: nextSlot };
  return toMealCellText(next);
}

/** 배치 적용: 해당 dayIndex row의 mealSlot에 specialMeal 설정 */
export function applyAssignmentToPlanRows(
  rows: PlanRowForSpecialMeals[],
  assignment: SpecialMealAssignment,
): PlanRowForSpecialMeals[] {
  return rows.map((row, i) => {
    if (i !== assignment.dayIndex) return row;
    const next = setSpecialMealInMealCellText(
      row.mealCellText,
      assignment.mealSlot,
      assignment.specialMeal,
    );
    return { ...row, mealCellText: next };
  });
}

function containsSpecialMeal(value: string): boolean {
  return resolveSpecialMealFromText(value) !== null;
}

export function buildSpecialMealOriginalSlotValues(
  rows: PlanRowForSpecialMeals[],
): SpecialMealOriginalSlotValues {
  const result: SpecialMealOriginalSlotValues = {};
  rows.forEach((row, dayIndex) => {
    const fields = parseMealCellText(row.mealCellText);
    (MEAL_SLOTS as readonly MealSlot[]).forEach((mealSlot) => {
      const value = fields[mealSlot].trim();
      if (value && !containsSpecialMeal(value)) {
        result[getSpecialMealSlotKey(dayIndex, mealSlot)] = value;
      }
    });
  });
  return result;
}

function dedupeSelectionsBySlot(list: SpecialMealSelectionValue[]): SpecialMealSelectionValue[] {
  const seen = new Set<string>();
  const out: SpecialMealSelectionValue[] = [];
  for (let i = list.length - 1; i >= 0; i--) {
    const s = list[i];
    if (!s) {
      continue;
    }
    const k = getSpecialMealSlotKey(s.dayIndex, s.mealSlot);
    if (seen.has(k)) {
      continue;
    }
    seen.add(k);
    out.unshift(s);
  }
  return out;
}

export function applySpecialMealSelections(input: {
  rows: PlanRowForSpecialMeals[];
  selections: SpecialMealSelectionMap;
  originalSlotValues: SpecialMealOriginalSlotValues;
}): {
  rows: PlanRowForSpecialMeals[];
  originalSlotValues: SpecialMealOriginalSlotValues;
} {
  const nextOriginalSlotValues: SpecialMealOriginalSlotValues = { ...input.originalSlotValues };

  (SPECIAL_MEAL_KINDS as readonly SpecialMealKind[]).forEach((specialMeal) => {
    const list = input.selections[specialMeal] ?? [];
    for (const selection of dedupeSelectionsBySlot(list)) {
      const row = input.rows[selection.dayIndex];
      if (!row) {
        continue;
      }
      const fields = parseMealCellText(row.mealCellText);
      const currentValue = fields[selection.mealSlot].trim();
      const key = getSpecialMealSlotKey(selection.dayIndex, selection.mealSlot);
      if (!(key in nextOriginalSlotValues) && !containsSpecialMeal(currentValue)) {
        nextOriginalSlotValues[key] = currentValue;
      }
    }
  });

  let nextRows = input.rows.map((row, dayIndex) => {
    const fields = parseMealCellText(row.mealCellText);
    const restoredFields: MealCellFields = {
      breakfast: containsSpecialMeal(fields.breakfast)
        ? nextOriginalSlotValues[getSpecialMealSlotKey(dayIndex, 'breakfast')] ?? ''
        : fields.breakfast,
      lunch: containsSpecialMeal(fields.lunch)
        ? nextOriginalSlotValues[getSpecialMealSlotKey(dayIndex, 'lunch')] ?? ''
        : fields.lunch,
      dinner: containsSpecialMeal(fields.dinner)
        ? nextOriginalSlotValues[getSpecialMealSlotKey(dayIndex, 'dinner')] ?? ''
        : fields.dinner,
    };
    return {
      ...row,
      mealCellText: toMealCellText(restoredFields),
    };
  });

  (SPECIAL_MEAL_KINDS as readonly SpecialMealKind[]).forEach((specialMeal) => {
    const list = dedupeSelectionsBySlot(input.selections[specialMeal] ?? []);
    for (const selection of list) {
      if (!input.rows[selection.dayIndex]) {
        continue;
      }
      nextRows = nextRows.map((row, i) => {
        if (i !== selection.dayIndex) {
          return row;
        }
        return {
          ...row,
          mealCellText: setSpecialMealInMealCellText(row.mealCellText, selection.mealSlot, specialMeal),
        };
      });
    }
  });

  return {
    rows: nextRows,
    originalSlotValues: nextOriginalSlotValues,
  };
}
