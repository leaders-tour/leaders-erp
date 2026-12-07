import { LOCATION_MEAL_SET_FIRST_DAY, LOCATION_MEAL_SET_FIRST_DAY_EARLY } from '@tour/domain';
import { describe, expect, it } from 'vitest';
import { MealOption, VariantType } from '../../generated/graphql';
import { getDirtyPlanRowFieldKey, getPlanRowSourceKey, mergeAutoRowsWithDirtyValues } from '../plan/plan-row-merge';
import { appendLocationChoice, buildLocationChoices, filterLocationChoiceGroups, groupLocationChoices } from './location-choice-model';
import { buildAutoRowsFromRoute, buildNextOptions, type LocationOption, type MultiDayBlockConnectionOption, type RouteSelection, type SegmentOption } from './route-autofill';

function blocks(text: string, time = '08:00') {
  return [{ id: text, startTime: time, orderIndex: 0, activities: [{ id: `${text}-act`, description: text, orderIndex: 0 }] }];
}
function location(id: string, name = '렌칭룸브'): LocationOption {
  return {
    id, name: [name], regionId: 'winter', defaultVersionId: `${id}-v2`, isFirstDayEligible: true, isLastDayEligible: true,
    variations: [{ id: `${id}-v2`, versionNumber: 2, label: '기본', lodgings: [],
      mealSets: [
        { id: `${id}-meal`, setName: LOCATION_MEAL_SET_FIRST_DAY, breakfast: MealOption.HotelBreakfast, lunch: MealOption.LocalRestaurant, dinner: MealOption.CampMeal },
        { id: `${id}-early`, setName: LOCATION_MEAL_SET_FIRST_DAY_EARLY, breakfast: MealOption.LocalRestaurant, lunch: MealOption.SimpleMeal, dinner: MealOption.PorkParty },
      ], firstDayTimeBlocks: blocks('첫 줄\n둘째 줄', '09:00'), firstDayEarlyTimeBlocks: blocks('얼리 출발', '04:00'),
    }],
  };
}
const start = location('start', '무릉');
const a = location('ren-a');
const b = location('ren-b');
const endA = location('lake-a', '홉스골호수');
const endB = location('lake-b', '홉스골호수');
function segment(from: LocationOption, to: LocationOption, dinner: MealOption): SegmentOption {
  const id = `${from.id}-${to.id}`;
  return {
    id, regionId: 'winter', fromLocationId: from.id, toLocationId: to.id, defaultVersionId: `${id}-v`,
    averageDistanceKm: 100, averageTravelHours: 3, scheduleTimeBlocks: blocks('기본 연결 일정'), extendScheduleTimeBlocks: blocks('연장 일정', '20:00'),
    versions: [{ id: `${id}-v`, segmentId: id, name: '기본', averageDistanceKm: 100, averageTravelHours: 3, isLongDistance: false,
      kind: 'DEFAULT', sortOrder: 0, isDefault: true,
      mealsOverride: { breakfast: MealOption.HotelBreakfast, lunch: MealOption.LocalRestaurant, dinner },
      scheduleTimeBlocks: blocks('기본 연결 일정'), extendScheduleTimeBlocks: blocks('연장 일정', '20:00') }],
  };
}
const segments = [segment(start, a, MealOption.PorkParty), segment(start, b, MealOption.CampMeal), segment(a, endA, MealOption.CampMeal), segment(b, endB, MealOption.CampMeal)];
const locations = [start, a, b, endA, endB];
const regionNames = new Map([['winter', '홉스골 (겨울)']]);
const startRoute: RouteSelection[] = [{ kind: 'LOCATION', locationId: start.id, locationVersionId: start.defaultVersionId! }];
function buildRows(route: RouteSelection[], extra: Partial<Parameters<typeof buildAutoRowsFromRoute>[0]> = {}) {
  return buildAutoRowsFromRoute({ selectedRoute: route, filteredSegments: segments,
    locationById: new Map(locations.map((item) => [item.id, item])),
    locationVersionById: new Map(locations.flatMap((item) => item.variations.map((version) => [version.id, version] as const))),
    totalDays: 3, travelStartDate: '2027-01-15', variantType: VariantType.Basic, ...extra });
}
function choices(options = [a, b], route = startRoute, rowBuilder = buildRows) {
  return buildLocationChoices({ options, selectedRoute: route, segments, connections: [], regionNames, totalDays: 3, buildRows: rowBuilder,
    getNextLocations: (selectedRoute) => buildNextOptions({ filteredLocations: locations, filteredSegments: segments, selectedRoute, totalDays: 3, targetDate: '2027-01-17' }) });
}

describe('grouped manual destination selection', () => {
  it('groups display names without deleting, sorting or mutating source records', () => {
    const options = [a, { ...b, name: [' 렌칭룸브 '] }, { ...endA, name: ['차탕족', '렌칭룸브'] }, { ...endB, name: ['렌칭룸브', '차탕족'] }];
    const before = JSON.stringify(options);
    const groups = groupLocationChoices(choices(options));
    expect(groups).toHaveLength(3);
    expect(groups[0]!.choices.map((choice) => choice.location.id)).toEqual(['ren-a', 'ren-b']);
    expect(JSON.stringify(options)).toBe(before);
  });

  it('finds by place plus applied meal, region, full schedule or time', () => {
    const groups = groupLocationChoices(choices());
    expect(filterLocationChoiceGroups(groups, '렌칭룸브 삼겹살')[0]!.choices.map((choice) => choice.location.id)).toEqual(['ren-a']);
    expect(filterLocationChoiceGroups(groups, '겨울 08:00 연결')).toHaveLength(1);
    expect(filterLocationChoiceGroups(groups, '일치하지않음')).toEqual([]);
    expect(filterLocationChoiceGroups(groups, '  ')).toBe(groups);
  });

  it('groups observed spacing and slash formatting without changing source names or IDs', () => {
    const options = [
      location('spring-a', '쳉헤르온천'), location('spring-b', '쳉헤르 온천'),
      location('via-a', '어기호수/쳉헤르온천'),
      { ...location('via-b'), name: ['어기호수', '쳉헤르 온천'] },
      { ...location('reverse'), name: ['쳉헤르온천', '어기호수'] },
    ];
    const before = JSON.stringify(options);
    const groups = groupLocationChoices(choices(options));
    expect(groups.map((g) => g.choices.map((c) => c.location.id))).toEqual([
      ['spring-a', 'spring-b'], ['via-a', 'via-b'], ['reverse'],
    ]);
    expect(JSON.stringify(options)).toBe(before);
  });

  it('finds a spaced stored place with a compact place search', () => {
    const groups = groupLocationChoices(choices([location('spring', '쳉헤르 온천')]));
    expect(filterLocationChoiceGroups(groups, '쳉헤르온천')[0]!.choices[0]!.location.id).toBe('spring');
    expect(filterLocationChoiceGroups(groups, '쳉헤르 온천')[0]!.choices[0]!.location.id).toBe('spring');
    expect(groupLocationChoices(choices([location('a', '무릉'), location('b', '므릉')]))).toHaveLength(2);
  });

  it('compares meals and connection IDs even when the following names look identical', () => {
    const groups = groupLocationChoices(choices());
    expect(groups[0]!.differences).toEqual(['식사', '다음 목적지']);
    expect(filterLocationChoiceGroups(groups, '삼겹살')[0]!.differences).toEqual(groups[0]!.differences);
  });

  it('preserves the exact first-day and ordinary-day selection contract', () => {
    expect(appendLocationChoice([], a, segments, [])).toEqual([{ kind: 'LOCATION', locationId: 'ren-a', locationVersionId: 'ren-a-v2' }]);
    const result = appendLocationChoice(startRoute, b, segments, []);
    expect(result).toEqual([...startRoute, { kind: 'LOCATION', locationId: 'ren-b', locationVersionId: 'ren-b-v2', segmentId: 'start-ren-b', segmentVersionId: undefined }]);
    expect(result[0]).toBe(startRoute[0]);
    expect(startRoute).toHaveLength(1);
  });

  it('keeps the exact block connection and default version after a multi-day block', () => {
    const connection: MultiDayBlockConnectionOption = { id: 'block-ren', regionId: 'winter', fromMultiDayBlockId: 'train', toLocationId: a.id,
      defaultVersionId: 'block-v2', averageDistanceKm: 30, averageTravelHours: 1, scheduleTimeBlocks: blocks('역 도착 후 이동'), extendScheduleTimeBlocks: [],
      versions: [{ id: 'block-v2', multiDayBlockConnectionId: 'block-ren', name: '기본', averageDistanceKm: 30, averageTravelHours: 1,
        isLongDistance: false, sortOrder: 0, isDefault: true, scheduleTimeBlocks: blocks('역 도착 후 이동'), extendScheduleTimeBlocks: [] }] };
    const route: RouteSelection[] = [{ kind: 'MULTI_DAY_BLOCK', multiDayBlockId: 'train', locationId: start.id, locationVersionId: start.defaultVersionId!, stayLength: 2 }];
    const result = appendLocationChoice(route, a, segments, [connection]);
    expect(result[1]).toEqual({ kind: 'LOCATION', locationId: a.id, locationVersionId: a.defaultVersionId, multiDayBlockConnectionId: 'block-ren', multiDayBlockConnectionVersionId: 'block-v2' });
  });

  it('previews the same meal, time and complete body that selection generates', () => {
    for (const choice of choices()) {
      const selected = appendLocationChoice(startRoute, choice.location, segments, []);
      expect(choice.row).toEqual(buildRows(selected)[1]);
    }
    expect(choices()[0]!.row!.mealCellText).toBe('호텔조식\n현지식당\n삼겹살파티');
    expect(choices()[1]!.row!.mealCellText).toBe('호텔조식\n현지식당\n캠프식');
  });

  it('uses early first-day meals and time instead of ordinary defaults', () => {
    const result = choices([a], [], (route) => buildRows(route, { variantType: VariantType.Early, firstDayTimeOverride: '03:30' }));
    expect(result[0]!.row!.mealCellText).toBe('현지식당\n간편식\n삼겹살파티');
    expect(result[0]!.row!.timeCellText).toBe('03:30');
    expect(result[0]!.row!.scheduleCellText).toBe('얼리 출발');
  });

  it('uses seasonal connection overrides and extended last-day schedules', () => {
    const seasonal = structuredClone(segments);
    seasonal[0]!.versions!.push({ ...seasonal[0]!.versions![0]!, id: 'winter-special', kind: 'SEASON', isDefault: false,
      startDate: '2027-01-01', endDate: '2027-02-01', sortOrder: 1, scheduleTimeBlocks: blocks('겨울 첫 줄\n겨울 마지막 줄', '07:00'),
      mealsOverride: { breakfast: MealOption.HotelBreakfast, lunch: MealOption.SimpleMeal, dinner: MealOption.Horhog } });
    const winter = choices([a], startRoute, (route) => buildRows(route, { filteredSegments: seasonal }));
    expect(winter[0]!.row!.scheduleCellText).toBe('겨울 첫 줄\n겨울 마지막 줄');
    expect(winter[0]!.row!.mealCellText).toContain('허르헉');
    const extended = choices([a], startRoute, (route) => buildRows(route, { totalDays: 2, variantType: VariantType.Extend }));
    expect(extended[0]!.row!.scheduleCellText).toBe('연장 일정');
    expect(extended[0]!.row!.timeCellText).toBe('20:00');
  });

  it('does not reset existing manually edited meals, times or body when appending a day', () => {
    const current = buildRows(startRoute);
    Object.assign(current[0]!, { mealCellText: '기존 식사', timeCellText: '09:37', scheduleCellText: '기존 첫 줄\n기존 마지막 줄' });
    const dirty = new Set(['mealCellText', 'timeCellText', 'scheduleCellText'].map((field) => getDirtyPlanRowFieldKey(getPlanRowSourceKey(current[0]!), field)));
    const merged = mergeAutoRowsWithDirtyValues(current, buildRows(appendLocationChoice(startRoute, a, segments, [])), dirty);
    expect(merged[0]).toEqual(current[0]);
    expect(merged[1]!.mealCellText).toContain('삼겹살파티');
  });
});
