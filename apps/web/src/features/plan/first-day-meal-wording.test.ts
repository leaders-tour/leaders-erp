import { describe, expect, it } from 'vitest';
import { adjustFirstDayMealWording } from './first-day-meal-wording';
import { applyFirstDayPickupMeals } from './first-day-meals';

const all = { breakfast: '현지식당', lunch: '간편식', dinner: '캠프식' };
const afterBreakfast = { ...all, breakfast: 'X' };
const afterLunch = { ...afterBreakfast, lunch: 'X' };
const afterDinner = { ...afterLunch, dinner: 'X' };

describe('첫날 본문의 식사 문구', () => {
  const schedule = '가이드 미팅 후 투어 시작\n이동 중 아침식사 & 점심식사\n오랑터거 화산 분화구 트레킹\n숙소 도착 및 저녁식사 후 휴식';
  const time = '04:00\n12:00\n-\n20:00';
  it('W07의 한 줄에 있는 두 끼를 따로 판단하고 같은 묶음의 트레킹 시각을 유지한다', () => {
    expect(adjustFirstDayMealWording(schedule, time, all)).toEqual({ scheduleCellText: schedule, timeCellText: time });
    expect(adjustFirstDayMealWording(schedule, time, afterBreakfast)).toEqual({
      scheduleCellText: schedule.replace('아침식사 & 점심식사', '점심식사'), timeCellText: time,
    });
    expect(adjustFirstDayMealWording(schedule, time, afterLunch)).toEqual({
      scheduleCellText: '가이드 미팅 후 투어 시작\n오랑터거 화산 분화구 트레킹\n숙소 도착 및 저녁식사 후 휴식',
      timeCellText: '04:00\n12:00\n20:00',
    });
    expect(adjustFirstDayMealWording(schedule, time, afterDinner)).toEqual({
      scheduleCellText: '가이드 미팅 후 투어 시작\n오랑터거 화산 분화구 트레킹\n숙소 도착 후 휴식',
      timeCellText: '04:00\n12:00\n20:00',
    });
  });

  it('W08은 점심 전용 시각만 빠지고 첫 가이드 미팅과 장보기가 남는다', () => {
    const w08 = '가이드 미팅 후 투어 시작\n간단 장보기 후 출발\n점심식사\n숙소 도착 및 저녁식사 후 휴식';
    expect(adjustFirstDayMealWording(w08, '08:00\n-\n12:00\n17:00', afterDinner)).toEqual({
      scheduleCellText: '가이드 미팅 후 투어 시작\n간단 장보기 후 출발\n숙소 도착 후 휴식',
      timeCellText: '08:00\n-\n17:00',
    });
  });

  it.each([
    ['울기 공항 도착 및 아침식사 후 옵스 호수로 출발', '울기 공항 도착 후 옵스 호수로 출발'],
    ['아침식사 후 버실러이 산 트래킹', '버실러이 산 트래킹'],
    ['미니사막 인근 도착 후 점심식사', '미니사막 인근 도착'],
    ['숙소 도착 (저녁식사 및 자유시간, 온천욕 포함)', '숙소 도착 후 자유시간 (온천욕 포함)'],
    ['숙소 도착(저녁식사 및 휴식)', '숙소 도착 후 휴식'],
    ['저녁식사 후 기차역으로 출발', '기차역으로 출발'],
    ['숙소에서 석식 후 휴식', '숙소에서 휴식'],
    ['아침식사 후 트레킹 및 점심식사', '트레킹'],
    ['저녁식사 (더불 샤브샤브)', ''],
    ['이동 중 점심식사 (약 1시간)', ''],
    ['투어 중 점심식사 (픽업시간에 따라 생략)', ''],
    ['점심시간', ''],
  ])('%s', (original, revised) => {
    const result = adjustFirstDayMealWording(original, '12:00', afterDinner);
    expect(result.scheduleCellText).toBe(revised);
    expect(result.timeCellText).toBe(revised ? '12:00' : '');
  });

  it('캠프파이어와 현지 진행 조건, 마유주 체험을 보존한다', () => {
    const text = '숙소 도착 (저녁식사 및 자유시간)\n*캠프파이어/삼겹살뷔페(현지 상황에 따라 진행)\n*마유주체험 (계절에 따라 상이)';
    const stamps = '19:00\n-\n-';
    expect(adjustFirstDayMealWording(text, stamps, afterDinner)).toEqual({
      scheduleCellText: '숙소 도착 후 자유시간\n*캠프파이어 (현지 상황에 따라 진행)\n*마유주체험 (계절에 따라 상이)', timeCellText: stamps,
    });
    expect(adjustFirstDayMealWording(text, stamps, afterLunch).scheduleCellText).toBe(text);
  });

  it('픽업시각이 정해지면 포함하는 식사의 임시 안내만 깔끔하게 정리한다', () => {
    const body = '투어 중 점심식사 (픽업시간에 따라 생략)\n저녁식사 (더불 샤브샤브)\n체험 (픽업시간에 따라 생략)';
    const times = '12:00\n18:00\n-';
    expect(adjustFirstDayMealWording(body, times, all).scheduleCellText).toBe(body);
    expect(adjustFirstDayMealWording(body, times, all, true)).toEqual({
      scheduleCellText: '투어 중 점심식사\n저녁식사 (더불 샤브샤브)\n체험 (픽업시간에 따라 생략)', timeCellText: times,
    });
    const combined = '이동 중 아침식사 & 점심식사 (픽업시간에 따라 생략)';
    expect(adjustFirstDayMealWording(combined, '12:00', afterBreakfast, true).scheduleCellText).toBe('이동 중 점심식사');
  });

  it('시간대·장소·불포함·별도 비용 안내는 보존한다', () => {
    const text = '아침 산책\r\n저녁 노을 감상\r\n중식당 앞 가이드 미팅\r\n조식 불포함\r\n점심식사 비용 별도\r\n점심식사 (박물관 관람 포함)';
    const stamps = '08:00\r\n-\r\n-\r\n12:00\r\n-\r\n-';
    expect(adjustFirstDayMealWording(text, stamps, afterDinner)).toEqual({ scheduleCellText: text, timeCellText: stamps });
  });

  it('누락된 시간·수기 열 개수 차이·연속된 생략·CRLF를 처리한다', () => {
    expect(adjustFirstDayMealWording('점심식사\n호수 산책', '', afterLunch)).toEqual({ scheduleCellText: '호수 산책', timeCellText: '' });
    expect(adjustFirstDayMealWording('가이드 미팅\n점심식사\n호수 산책', '08:00\n13:00', afterLunch)).toEqual({
      scheduleCellText: '가이드 미팅\n-\n호수 산책', timeCellText: '08:00\n13:00',
    });
    expect(adjustFirstDayMealWording('아침식사\r\n점심식사\r\n박물관 관람', '12:00\r\n-\r\n-', afterLunch)).toEqual({
      scheduleCellText: '박물관 관람', timeCellText: '12:00',
    });
  });

  it('원문에서 재계산하며 다른 일차와 기간외 송영은 그대로 유지한다', () => {
    const first = { rowType: 'MAIN' as const, locationId: 'a', mealCellText: '현지식당\n간편식\n캠프식', scheduleCellText: schedule, timeCellText: time };
    const transfer = { ...first, rowType: 'EXTERNAL_TRANSFER' as const };
    const raw = [transfer, first, { ...first, locationId: 'b' }];
    const input = { versions: new Map(), useEarlyMealSet: false };
    const late = applyFirstDayPickupMeals(raw, { ...input, pickupTime: '18:00' });
    expect(late[0]).toBe(transfer);
    expect(late[2]).toBe(raw[2]);
    expect(late[1]?.mealCellText).toBe('X\nX\nX');
    expect(late[1]?.scheduleCellText).toContain('숙소 도착 후 휴식');
    expect(applyFirstDayPickupMeals(late, { ...input, pickupTime: '18:00' })).toBe(late);
    expect(applyFirstDayPickupMeals(raw, { ...input, pickupTime: '07:59' })).toBe(raw);
  });
});
