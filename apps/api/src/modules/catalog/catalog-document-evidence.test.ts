import {describe,it,expect} from 'vitest';
import {documentCustomerEvidence} from './catalog-usage.service';
describe('issued document evidence',()=>{
 it('reads only stored schedule prose, never current source or personal details',()=>{
  expect(documentCustomerEvidence({customerText:'14:00–14:45 낙타 체험',appendixPlanStops:[{scheduleCellText:'ATV 15:00'},{mealCellText:'미포함'},null],travelers:[{name:'private'}],source:{customerText:'new'}})).toEqual({customerTextState:'RECORDED',storedCustomerText:['14:00–14:45 낙타 체험','ATV 15:00']});
 });
 it('distinguishes absent from explicit empty stored prose',()=>{
  expect(documentCustomerEvidence({source:{customerText:'new'}}).customerTextState).toBe('UNAVAILABLE');
  expect(documentCustomerEvidence({customerText:''})).toEqual({customerTextState:'RECORDED',storedCustomerText:['']});
 });
});
