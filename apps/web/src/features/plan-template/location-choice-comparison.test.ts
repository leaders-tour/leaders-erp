import { describe, expect, it } from 'vitest';
import { buildEmptyPlanRow } from './editor-utils';
import { describeNextLocations, getChoiceDifferenceDetails } from './location-choice-comparison';
import { filterLocationChoiceGroups, groupLocationChoices, type LocationChoice } from './location-choice-model';

function choice(id: string, values: Partial<NonNullable<LocationChoice['row']>> = {}): LocationChoice {
  return { location: { id, name: ['미니사막'], regionId: 'winter', defaultVersionId: `${id}-version`,
    isFirstDayEligible: false, isLastDayEligible: false, variations: [] }, regionName: '중부 (겨울)', isLastDay: false,
    nextLocations: [{ id: 'next', name: ['울란바토르'] }],
    row: { ...buildEmptyPlanRow(2), locationId: id, locationVersionId: `${id}-version`,
      mealCellText: '캠프식\n현지식당\n간편식', timeCellText: '08:00\n12:00\n18:00',
      scheduleCellText: '아침식사 후 출발\n점심식사\n미니사막 투어\n캠프 도착', lodgingCellText: '여행자캠프', ...values } };
}

describe('choice differences that can be read without opening details', () => {
  it('shows only the differing dinner, rather than highlighting the whole meal field', () => {
    const values = [choice('a'), choice('b', { mealCellText: '캠프식\n현지식당\n캠프식' })];
    const details = getChoiceDifferenceDetails(values);
    expect(details.get('a')).toEqual([{ field: '식사', label: '저녁', value: '간편식' }]);
    expect(details.get('b')).toEqual([{ field: '식사', label: '저녁', value: '캠프식' }]);
  });

  it('compares every variant, including a third with different breakfast and dinner', () => {
    const values = [choice('a'), choice('b'), choice('c', { mealCellText: '호텔조식\n현지식당\n삼겹살파티' })];
    const details = getChoiceDifferenceDetails(values);
    expect(details.get('a')?.map((d) => [d.label, d.value])).toEqual([['아침', '캠프식'], ['저녁', '간편식']]);
    expect(details.get('c')?.map((d) => [d.label, d.value])).toEqual([['아침', '호텔조식'], ['저녁', '삼겹살파티']]);
  });

  it('finds an added activity without treating all following shared lines as different', () => {
    const values = [choice('a'), choice('b', { scheduleCellText: '아침식사 후 출발\n승마 체험\n점심식사\n미니사막 투어\n캠프 도착' })];
    const details = getChoiceDifferenceDetails(values);
    expect(details.get('a')).toEqual([{ field: '일정', label: '일정', value: '공통 일정만 포함' }]);
    expect(details.get('b')).toEqual([{ field: '일정', label: '일정', value: '승마 체험' }]);
  });

  it('shows differences at the end of long schedules, and retains repeated activities', () => {
    const common = Array.from({ length: 30 }, (_, i) => `공통 일정 ${i}`).join('\n');
    const details = getChoiceDifferenceDetails([choice('a', { scheduleCellText: common + '\n자유시간' }),
      choice('b', { scheduleCellText: common + '\n자유시간\n야경 투어\n자유시간' })]);
    expect(details.get('b')?.[0]?.value).toBe('야경 투어\n자유시간');
  });

  it('keeps reordered activities distinguishable even when a shortened diff would look identical', () => {
    const details = getChoiceDifferenceDetails([choice('a', { scheduleCellText: '온천욕\n점심식사' }),
      choice('b', { scheduleCellText: '점심식사\n온천욕' })]);
    expect(details.get('a')).toEqual([{ field: '일정', label: '일정 · 순서 비교', value: '온천욕\n점심식사' }]);
    expect(details.get('b')).toEqual([{ field: '일정', label: '일정 · 순서 비교', value: '점심식사\n온천욕' }]);
  });

  it('makes time, lodging and missing values explicit', () => {
    const details = getChoiceDifferenceDetails([choice('a'), choice('b', { timeCellText: '08:00\n13:00\n18:00', lodgingCellText: '' })]);
    expect(details.get('a')).toEqual([{ field: '시간', label: '시간', value: '12:00' }, { field: '숙박', label: '숙박', value: '여행자캠프' }]);
    expect(details.get('b')).toEqual([{ field: '시간', label: '시간', value: '13:00' }, { field: '숙박', label: '숙박', value: '등록된 숙박 없음' }]);
  });

  it('does not guess breakfast/lunch/dinner when stored meal text is not a three-line set', () => {
    const details = getChoiceDifferenceDetails([choice('a', { mealCellText: '아침 캠프식\n점심 현지식\n저녁 캠프식\n야식 포함' }),
      choice('b', { mealCellText: '아침 캠프식\n점심 현지식\n저녁 캠프식' })]);
    expect(details.get('a')).toEqual([{ field: '식사', label: '식사', value: '야식 포함' }]);
    expect(details.get('b')?.[0]?.value).toBe('공통 식사만 포함');
  });

  it('distinguishes connections with the same displayed place name without exposing raw IDs', () => {
    const a = choice('a'); const b = choice('b');
    a.nextLocations = [{ id: 'lake-1', name: ['홉스골호수'] }];
    b.nextLocations = [{ id: 'lake-2', name: ['홉스골호수'] }];
    const details = getChoiceDifferenceDetails([a, b]);
    expect(details.get('a')?.[0]?.value).toBe('홉스골호수 · 연결 구성 1');
    expect(details.get('b')?.[0]?.value).toBe('홉스골호수 · 연결 구성 2');
    expect(describeNextLocations({ ...a, isLastDay: true }, [a, b])).toBe('마지막 일차');
  });

  it('keeps differences and original numbering after a search returns just one variant', () => {
    const groups = groupLocationChoices([choice('a'), choice('b', { mealCellText: '캠프식\n현지식당\n삼겹살파티' })]);
    const visible = filterLocationChoiceGroups(groups, '삼겹살')[0]!;
    expect(visible.choices.map((c) => c.location.id)).toEqual(['b']);
    expect(groups[0]!.choices.findIndex((c) => c.location.id === visible.choices[0]!.location.id) + 1).toBe(2);
    expect(getChoiceDifferenceDetails(groups[0]!.choices).get('b')?.[0]?.value).toBe('삼겹살파티');
  });

  it('does not report line endings and surrounding spaces as different, or change source values and IDs', () => {
    const a = choice('a'); const b = choice('b', { mealCellText: ' 캠프식 \r\n현지식당\r\n간편식' });
    Object.freeze(a.row); Object.freeze(b.row);
    const before = JSON.stringify([a, b]);
    expect(groupLocationChoices([a, b])[0]!.differences).toEqual([]);
    expect([...getChoiceDifferenceDetails([a, b]).values()]).toEqual([[], []]);
    expect(JSON.stringify([a, b])).toBe(before);
    expect(getChoiceDifferenceDetails([a]).get('a')).toEqual([]);
  });
});
