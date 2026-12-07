import { formatLocationNameInline, normalizeLocationNameLines } from '../location/display';
import { getChoiceDifferences, type ChoiceDifference, type LocationChoice } from './location-choice-model';

export interface ChoiceDifferenceDetail {
  field: ChoiceDifference;
  label: string;
  value: string;
}

function lines(value: string | undefined): string[] {
  return (value ?? '').normalize('NFC').replace(/\r\n?/g, '\n').split('\n').map((line) => line.trim());
}

/** Keep order and repeated lines, so inserting an activity does not mark every later line as different. */
function commonSequence(a: string[], b: string[]): string[] {
  const lengths = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lengths[i]![j] = a[i] === b[j] ? lengths[i + 1]![j + 1]! + 1 : Math.max(lengths[i + 1]![j]!, lengths[i]![j + 1]!);
    }
  }
  const common: string[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { common.push(a[i]!); i++; j++; }
    else if (lengths[i + 1]![j]! >= lengths[i]![j + 1]!) i++;
    else j++;
  }
  return common;
}

function differentLines(value: string[], common: string[]): string[] {
  let index = 0;
  return value.filter((line) => {
    if (index < common.length && line === common[index]) { index++; return false; }
    return true;
  }).filter(Boolean);
}

/** Human-readable names must still distinguish different next-location IDs with identical names. */
export function describeNextLocations(choice: LocationChoice, choices: LocationChoice[]): string {
  if (choice.isLastDay) return '마지막 일차';
  if (!choice.nextLocations) return '연결 정보 확인 전';
  if (!choice.nextLocations.length) return '연결된 다음 목적지 없음';
  const byName = new Map<string, string[]>();
  const nameKey = (name: LocationChoice['location']['name']) => JSON.stringify(normalizeLocationNameLines(name)
    .flatMap((line) => line.split('/')).map((line) => line.normalize('NFC').replace(/\s+/g, '')).filter(Boolean));
  for (const item of choices) {
    for (const location of item.nextLocations ?? []) {
      const key = nameKey(location.name);
      const ids = byName.get(key) ?? [];
      if (!ids.includes(location.id)) ids.push(location.id);
      byName.set(key, ids);
    }
  }
  return choice.nextLocations.map((location) => {
    const ids = byName.get(nameKey(location.name))!;
    const name = formatLocationNameInline(location.name) || '이름 미등록';
    return ids.length > 1 ? `${name} · 연결 구성 ${ids.indexOf(location.id) + 1}` : name;
  }).join('\n');
}

/** Display-only summaries. The original row and location/connection objects are never changed. */
export function getChoiceDifferenceDetails(choices: LocationChoice[]): Map<string, ChoiceDifferenceDetail[]> {
  const result = new Map(choices.map((choice) => [choice.location.id, [] as ChoiceDifferenceDetail[]]));
  if (choices.length < 2) return result;
  const differences = getChoiceDifferences(choices);
  const meals = choices.map((choice) => lines(choice.row?.mealCellText));
  const separatedMeals = meals.every((value) => value.length === 3);
  if (differences.includes('식사') && separatedMeals) {
    for (const [index, label] of ['아침', '점심', '저녁'].entries()) {
      if (new Set(meals.map((value) => value[index])).size < 2) continue;
      choices.forEach((choice, choiceIndex) => result.get(choice.location.id)!.push({
        field: '식사', label, value: meals[choiceIndex]![index] || '미등록',
      }));
    }
  }
  const fields: Array<{ label: ChoiceDifference; read: (choice: LocationChoice) => string; empty: string; common: string }> = [
    { label: '식사', read: (c) => c.row?.mealCellText ?? '', empty: '등록된 식사 없음', common: '공통 식사만 포함' },
    { label: '시간', read: (c) => c.row?.timeCellText ?? '', empty: '등록된 시간 없음', common: '공통 시간만 포함' },
    { label: '일정', read: (c) => c.row?.scheduleCellText ?? '', empty: '등록된 일정 없음', common: '공통 일정만 포함' },
    { label: '숙박', read: (c) => c.row?.lodgingCellText ?? '', empty: '등록된 숙박 없음', common: '공통 숙박만 포함' },
    { label: '다음 목적지', read: (c) => describeNextLocations(c, choices), empty: '연결된 다음 목적지 없음', common: '공통 목적지만 연결' },
  ];
  for (const field of fields) {
    if (!differences.includes(field.label) || (field.label === '식사' && separatedMeals)) continue;
    const values = choices.map((choice) => lines(field.read(choice)));
    const common = values.reduce(commonSequence);
    const summaries = values.map((value) => {
      const changed = differentLines(value, common);
      return changed.length ? changed.join('\n') : value.some(Boolean) ? field.common : field.empty;
    });
    choices.forEach((choice, index) => {
      const value = values[index]!;
      // If activities are merely reordered, a shortened diff can look identical on both cards.
      // Show their complete order in that case instead of hiding the distinction.
      const ambiguous = values.some((other, otherIndex) => summaries[otherIndex] === summaries[index]
        && other.join('\n') !== value.join('\n'));
      result.get(choice.location.id)!.push({ field: field.label, label: ambiguous ? `${field.label} · 순서 비교` : field.label,
        value: ambiguous ? value.join('\n') || field.empty : summaries[index]! });
    });
  }
  return result;
}
