import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RouteDaySummary } from './RouteDaySummary';
import { buildEmptyPlanRow } from './editor-utils';

describe('RouteDaySummary value preservation', () => {
  it('reads current edited values without modifying the saved row or showing details by default', () => {
    const row = Object.freeze({ ...buildEmptyPlanRow(2), locationId:'original-location', segmentId:'original-connection',
      mealCellText:'아침 캠프식\n점심 수기 식사\n저녁 삼겹살파티', timeCellText:'08:15\n-\n19:05',
      scheduleCellText:'수기로 보완한 첫 줄\n-원문 두 번째 줄',lodgingCellText:'기존 숙소\n전기 제한' });
    const before=JSON.stringify(row);
    const html=renderToStaticMarkup(<RouteDaySummary dayLabel="2일차" destination="렌칭룸브" rows={[row]}><button>기존 연결 설정</button></RouteDaySummary>);
    expect(html).toContain('아침 캠프식 · 점심 수기 식사 · 저녁 삼겹살파티');
    expect(html).toContain(row.timeCellText);
    expect(html).toContain(row.scheduleCellText);
    expect(html).toContain(row.lodgingCellText);
    expect(html).toContain('기존 연결 설정');
    expect(html).not.toMatch(/<details[^>]*\bopen(?:=|\s|>)/);
    expect(JSON.stringify(row)).toBe(before);
  });
  it('keeps each day of a multi-day block distinct in the summary and expanded contents', () => {
    const rows=[{...buildEmptyPlanRow(3),mealCellText:'첫날 식사',scheduleCellText:'블록 첫날 본문'},
      {...buildEmptyPlanRow(4),mealCellText:'둘째날 식사',scheduleCellText:'블록 둘째날 본문'}];
    const html=renderToStaticMarkup(<RouteDaySummary dayLabel="3~4일차" destination="연속 일정" rows={rows}>{null}</RouteDaySummary>);
    expect(html).toContain('3일차 · ');
    expect(html).toContain('4일차 · ');
    for(const row of rows) {expect(html).toContain(row.mealCellText);expect(html).toContain(row.scheduleCellText);}
  });
});
