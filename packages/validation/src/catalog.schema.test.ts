import { describe, expect, it } from 'vitest';
import { catalogPlaceCreateSchema, catalogPlaceUpdateSchema } from './catalog.schema';

describe('catalog place visit judgment', () => {
  it('keeps stay minutes for stay-type places', () => {
    const result = catalogPlaceCreateSchema.safeParse({
      name: 'A캠프',
      placeType: 'LODGING',
      visitJudgmentType: 'STAY',
      visitRadiusM: 50,
      visitMinStayMinutes: 3,
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.visitJudgmentType).toBe('STAY');
      expect(result.data.visitRadiusM).toBe(50);
      expect(result.data.visitMinStayMinutes).toBe(3);
    }
  });

  it('drops stay minutes when the place is pass-type', () => {
    const result = catalogPlaceCreateSchema.safeParse({
      name: 'A캠프 출입구',
      placeType: 'GATE',
      visitJudgmentType: 'PASS',
      visitRadiusM: 35,
      visitMinStayMinutes: 3,
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.visitJudgmentType).toBe('PASS');
      expect(result.data.visitRadiusM).toBe(35);
      expect(result.data.visitMinStayMinutes).toBeNull();
    }
  });

  it('allows restaurants to link an accommodation', () => {
    const result = catalogPlaceCreateSchema.safeParse({
      name: 'A캠프 식당',
      placeType: 'RESTAURANT',
      accommodationId: 'acc-1',
    });
    expect(result.success).toBe(true);
  });

  it('rejects accommodation links on experience places', () => {
    const result = catalogPlaceCreateSchema.safeParse({
      name: 'ATV',
      placeType: 'EXPERIENCE',
      accommodationId: 'acc-1',
    });
    expect(result.success).toBe(false);
  });

  it('requires a label when the place type is other', () => {
    const missing = catalogPlaceCreateSchema.safeParse({
      name: '우체국',
      placeType: 'OTHER',
    });
    expect(missing.success).toBe(false);

    const ok = catalogPlaceCreateSchema.safeParse({
      name: '우체국',
      placeType: 'OTHER',
      otherTypeLabel: '우체국',
    });
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data.otherTypeLabel).toBe('우체국');
  });

  it('clears other labels when the place type is not other', () => {
    const result = catalogPlaceCreateSchema.safeParse({
      name: 'CU',
      placeType: 'MART',
      otherTypeLabel: '편의점',
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.otherTypeLabel).toBeNull();
  });

  it('keeps multiple region ids and uses the first as the primary region', () => {
    const result = catalogPlaceCreateSchema.safeParse({
      name: '옹기사원',
      placeType: 'EXPERIENCE',
      regionIds: ['gobi', 'central', 'gobi'],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.regionIds).toEqual(['gobi', 'central']);
      expect(result.data.regionId).toBe('gobi');
    }
  });

  it('rejects a zero visit radius', () => {
    const result = catalogPlaceUpdateSchema.safeParse({
      visitRadiusM: 0,
    });

    expect(result.success).toBe(false);
  });
});

describe('coordinate boundaries', () => {
  it('rejects an out-of-range or unpaired coordinate at creation', () => {
    for (const coords of [{latitude:999}, {latitude:1}, {latitude:null,longitude:1}, {latitude:0,longitude:181}]) {
      expect(catalogPlaceCreateSchema.safeParse({name:'test',placeType:'AREA',...coords}).success).toBe(false);
    }
  });
  it('accepts boundary pairs and leaves partial pair validation to the merged service state', () => {
    expect(catalogPlaceCreateSchema.safeParse({name:'test',placeType:'AREA',latitude:-90,longitude:180}).success).toBe(true);
    expect(catalogPlaceUpdateSchema.safeParse({latitude:20}).success).toBe(true);
    expect(catalogPlaceUpdateSchema.safeParse({latitude:Infinity}).success).toBe(false);
  });
});
