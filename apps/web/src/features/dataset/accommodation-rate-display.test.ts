import {describe,it,expect} from 'vitest';
import {accommodationRateAmount,accommodationRateUnit} from './accommodation-rate-display';
describe('accommodation rate evidence display',()=>{
    it('retains a genuine zero in its original currency',()=>{expect(accommodationRateAmount({priceState:'VALUE_PRESENT',price:0,currency:'MNT'})).toBe('0 MNT');});
    it('never turns an absent price into zero',()=>{expect(accommodationRateAmount({priceState:'VALUE_MISSING',price:null,currency:'USD'})).toBe('요금 미등록');});
    it('does not present raw source prices as applicable to unsupported conditions',()=>{expect(accommodationRateAmount({priceState:'UNSUPPORTED_FILTER',price:120000,currency:'MNT'})).toBe('적용 요금 확인 필요');});
    it('requires a season before presenting an applicable amount',()=>{expect(accommodationRateAmount({priceState:'SEASON_NOT_SELECTED',price:0,currency:'USD'})).toBe('시즌을 선택해주세요');});
    it('distinguishes malformed evidence and unspecified billing units',()=>{expect(accommodationRateAmount({priceState:'VALUE_PRESENT',price:null,currency:'MNT'})).toBe('요금 상태 확인 필요');expect(accommodationRateUnit(null)).toBe('단위 미지정');expect(accommodationRateUnit('PER_ROOM')).toBe('객실당');expect(accommodationRateUnit('PER_PERSON')).toBe('인당');expect(accommodationRateUnit('UNKNOWN')).toBe('단위 확인 필요');});
});
