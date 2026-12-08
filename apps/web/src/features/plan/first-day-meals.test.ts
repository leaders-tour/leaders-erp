import { describe, expect, it } from 'vitest';
import { MealOption } from '../../generated/graphql';
import { applyFirstDayPickupMeals, firstDayMealNotice, getFirstDayTourStart, legacyMealReviewSlots, mergeMealCellEdits } from './first-day-meals';
import { mergeAutoRowsWithDirtyValues } from './plan-row-merge';
import { parseMealCellText } from './special-meals';

const sets = [
  { id: 'a', setName: '기본 세트', breakfast: null, lunch: MealOption.LocalRestaurant, dinner: MealOption.Horhog },
  { id: 'b', setName: '1일차_얼리', breakfast: MealOption.HotelBreakfast, lunch: MealOption.SimpleMeal, dinner: null },
];
const versions = new Map([['v', { mealSets: sets }]]);
const first = { rowType: 'MAIN' as const, locationId: 'a', locationVersionId: 'v', mealCellText: 'X\n현지식당\n허르헉' };
const input = { versions, useEarlyMealSet: false };

describe('첫날 출발 시각에 따른 식사', () => {
  it.each([
    ['', '포함\n현지식당\n허르헉'], ['24:00', '포함\n현지식당\n허르헉'],
    ['00:00', '호텔조식\n현지식당\n허르헉'], ['05:01', '호텔조식\n현지식당\n허르헉'],
    ['07:59', '호텔조식\n현지식당\n허르헉'], ['08:00', 'X\n현지식당\n허르헉'],
    ['08:01', 'X\n현지식당\n허르헉'], ['11:59', 'X\n현지식당\n허르헉'],
    ['12:00', 'X\nX\n허르헉'], ['12:01', 'X\nX\n허르헉'],
    ['17:59', 'X\nX\n허르헉'], ['18:00', 'X\nX\nX'],
    ['18:01', 'X\nX\nX'], ['23:59', 'X\nX\nX'],
  ])('%s 출발', (pickupTime, expected) => {
    expect(applyFirstDayPickupMeals([first], { ...input, pickupTime })[0]?.mealCellText).toBe(expected);
  });

  it('얼리 아침이 비어 있으면 해당 목적지의 일반 아침을 사용한다', () => {
    const partial = new Map([['v', { mealSets: [
      { ...sets[0]!, breakfast: MealOption.CampMeal }, { ...sets[1]!, breakfast: null },
    ] }]]);
    const result = applyFirstDayPickupMeals([first], { ...input, versions: partial, pickupTime: '07:59' });
    expect(result[0]?.mealCellText).toBe('캠프식\n현지식당\n허르헉');
  });

  it('기간외 송영과 다른 날짜의 픽업 및 둘째 날은 건드리지 않는다', () => {
    const transfer = { ...first, rowType: 'EXTERNAL_TRANSFER' as const };
    const later = { ...first, locationId: 'b' };
    const { pickupTime } = getFirstDayTourStart('2026-12-08', [{ pickupDate: '2026-12-07', pickupTime: '23:00' }]);
    const result = applyFirstDayPickupMeals([transfer, first, later], { ...input, pickupTime });
    expect(pickupTime).toBeUndefined();
    expect(getFirstDayTourStart('2026-12-08', [{ pickupDate: '2026-12-08', pickupTime: '18:00' }]).pickupTime).toBe('18:00');
    expect(result[0]).toBe(transfer);
    expect(result[1]?.mealCellText).toBe('포함\n현지식당\n허르헉');
    expect(result[2]).toBe(later);
    const empty = [{ ...first, locationId: '', mealCellText: '' }, later];
    expect(applyFirstDayPickupMeals(empty, input)).toBe(empty);
  });

  it('첫날로 등록된 블록은 자체 식사를 사용하고 빈 칸 위치를 보존한다', () => {
    const block = { ...first, multiDayBlockId: 'block', mealCellText: '\n간편식\n캠프식' };
    expect(applyFirstDayPickupMeals([block], { ...input, pickupTime: '07:59' })[0]?.mealCellText)
      .toBe('포함\n간편식\n캠프식');
  });

  it('전원 합류한 시각을 순서·동시 픽업·인원 0인 팀에 관계없이 적용한다', () => {
    const groups = ['07:30', '13:00', '13:00'].map(pickupTime => ({pickupTime, headcount: 2}));
    for (const teams of [groups, [...groups].reverse(), [...groups, {pickupTime: '19:00', headcount: 0}]]) {
      const start = getFirstDayTourStart('2026-12-08', teams);
      expect(start).toEqual({status: 'confirmed', pickupTime: '13:00'});
      expect(applyFirstDayPickupMeals([first], {...input, pickupTime: start.pickupTime})[0]?.mealCellText).toBe('X\nX\n허르헉');
    }
  });

  it('미정인 팀은 앞당겨 확정하지 않고 전날 픽업과 다음날 합류를 구분한다', () => {
    expect(getFirstDayTourStart('2026-12-08', [{pickupTime: '13:00'}, {}])).toEqual({status:'pending',pickupTime:'13:00'});
    expect(getFirstDayTourStart('2026-12-08', [{pickupDate:'2026-12-07',pickupTime:'23:00'}, {pickupTime:'07:30'}]).pickupTime).toBe('07:30');
    const nextDay = getFirstDayTourStart('2026-12-08', [{pickupTime:'07:30'}, {pickupDate:'2026-12-09'}]);
    expect(nextDay.status).toBe('after-first-day');
    expect(applyFirstDayPickupMeals([first], {...input,afterFirstDay:true})[0]?.mealCellText).toBe('X\nX\nX');
    expect(legacyMealReviewSlots('X\nX\n예약 특식',{status:'confirmed',pickupTime:'13:00'})).toEqual(['breakfast','lunch']);
  });

  it('목적지 번호 없이 본문을 입력한 이전 양식에서도 첫날만 적용한다', () => {
    const legacy = { rowType: 'MAIN' as const, scheduleCellText: '가이드 미팅 후 시내 관광', mealCellText: '' };
    const result = applyFirstDayPickupMeals([legacy], { ...input, pickupTime: '12:00' });
    expect(result[0]).toEqual({ ...legacy, mealCellText: 'X\nX\n포함' });
  });

  it('해를 넘겨 3일차에 전원 합류하면 이전 이틀과 합류일 해당 끼니만 제외한다', () => {
    const teams = [
      { pickupDate: '2026-12-31', pickupTime: '07:30' },
      { pickupDate: '2027-01-02', pickupTime: '13:00' },
    ];
    const day = { ...first, mealCellText: '호텔조식\n예약 도시락\n예약 허르헉',
      timeCellText: '08:00\n12:00\n19:00', scheduleCellText: '아침식사\n점심식사\n저녁식사' };
    const transfer = { ...day, rowType: 'EXTERNAL_TRANSFER' as const };
    const rows = [day, transfer, day, day, day];
    for (const pickups of [teams, [...teams].reverse()]) {
      const tourStart = getFirstDayTourStart('2026-12-31', pickups);
      const result = applyFirstDayPickupMeals(rows, { ...input, tourStart });
      expect(result[0]?.mealCellText).toBe('X\nX\nX');
      expect(result[1]).toBe(transfer);
      expect(result[2]?.mealCellText).toBe('X\nX\nX');
      expect(result[3]).toMatchObject({ mealCellText: 'X\nX\n예약 허르헉', scheduleCellText: '저녁식사', timeCellText: '19:00' });
      expect(result[4]).toBe(day);
      expect(legacyMealReviewSlots('X\nX\nX', tourStart)).toEqual([]);
    }
    const pending = getFirstDayTourStart('2026-12-31', [...teams, { pickupDate: '2027-01-02', pickupTime: '' }]);
    expect(pending).toMatchObject({ joinDayIndex: 2, pickupTime: '13:00', joinTimePending: true });
    expect(applyFirstDayPickupMeals(rows, { ...input, tourStart: pending })[3]?.mealCellText).toBe('X\nX\n예약 허르헉');
    const morning = getFirstDayTourStart('2026-12-31', [{ pickupTime: '07:30' }]);
    expect(applyFirstDayPickupMeals(rows, { ...input, tourStart: morning })).toEqual(rows);
  });

  it('같은 사본에서 출발을 앞당기면 저장된 메뉴를 복원하며 수기 수정한 다른 끼니도 유지한다', () => {
    const snapshot: typeof first & { keepImportedFirstDayMeals?: boolean } = {
      ...first, mealCellText: '아침 호텔조식\n점심 예약 식당\n저녁 허르헉', keepImportedFirstDayMeals: true,
    };
    const [raw] = mergeAutoRowsWithDirtyValues([snapshot], [first], new Set());
    expect(raw!.mealCellText).toBe(snapshot.mealCellText);
    const late = applyFirstDayPickupMeals([raw!], { ...input, pickupTime: '12:00' })[0]!.mealCellText;
    const changed: string[] = [];
    const text = mergeMealCellEdits(raw!.mealCellText, late, late.replace('허르헉', '예약 특식'), (s) => changed.push(s));
    expect(changed).toEqual(['dinner']);
    expect(mergeMealCellEdits(raw!.mealCellText, late, late, (s) => changed.push(s))).toBe(raw!.mealCellText);
    const early = applyFirstDayPickupMeals([{ ...raw!, mealCellText: text }], { ...input, pickupTime: '07:59' });
    expect(parseMealCellText(early[0]!.mealCellText)).toEqual({ breakfast: '호텔조식', lunch: '예약 식당', dinner: '예약 특식' });
    expect(snapshot.mealCellText).toBe('아침 호텔조식\n점심 예약 식당\n저녁 허르헉');
    expect(mergeAutoRowsWithDirtyValues([snapshot], [{ ...first, locationId: 'other' }], new Set())[0]?.mealCellText).toBe(first.mealCellText);
  });

  it('직접 제외한 끼니와 새로 시작하는 지역의 빈 기본값을 구분한다', () => {
    const shown = applyFirstDayPickupMeals([first], { ...input, pickupTime: '07:59' }, (_, slot) => slot === 'breakfast');
    expect(shown[0]?.mealCellText).toBe('X\n현지식당\n허르헉');
  });

  it('송영과 다음 날 시간을 건너뛰고 합류 전에 잡힌 본 일정만 안내한다', () => {
    const teams = [{ pickupTime: '13:00' }];
    const start = getFirstDayTourStart('2026-12-08', teams);
    const transfer = { rowType: 'EXTERNAL_TRANSFER' as const, timeCellText: '06:00' };
    expect(firstDayMealNotice(start, teams, [transfer, { timeCellText: '14:00\n-' }, { timeCellText: '07:00' }])).toBeUndefined();
    expect(firstDayMealNotice(start, teams, [transfer, { timeCellText: '8:00\n17:00' }])).toContain('1일차 08:00 일정은 합류 전');
  });
});
