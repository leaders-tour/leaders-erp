import {describe,it,expect} from 'vitest';
import {completeSingleAction,elementSaveReason,requiredActivityKeys,usesFuelDetails} from './element-editor-simplification';
import {ELEMENT_ACTION_TYPES,pruneElementFields} from '@tour/validation';
import {locationLayout} from './element-location-layout';

describe('T02-02 simpler choices without guessing business values',()=>{
 it('selects the only action, leaving multi-choice and existing values unchanged',()=>{
  for(const[type,{actions}]of Object.entries(ELEMENT_ACTION_TYPES)){
   expect(completeSingleAction(type,'')).toBe(Object.keys(actions).length===1?Object.keys(actions)[0]:'');
   for(const action of Object.keys(actions))expect(completeSingleAction(type,action)).toBe(action);
  }
  expect(completeSingleAction('OVERNIGHT','LEGACY')).toBe('LEGACY');
  expect(completeSingleAction('','')).toBe('');
 });
 it('provides only a new-registration reason; retains edit requirements and entered notes',()=>{
  expect(elementSaveReason(false,'  ')).toBe('새 일정요소 등록');
  expect(elementSaveReason(true,'')).toBe('');
  expect(elementSaveReason(true,'요금 변경')).toBe('요금 변경');
  expect(elementSaveReason(false,'직접 남긴 등록 메모')).toBe('직접 남긴 등록 메모');
 });
 it('keeps meal/session/guide requirements distinct from optional extras',()=>{
  for(const[type,action,key]of [['MEAL','LUNCH','mealStyle'],['EXPERIENCE','ATV','sessionMode'],['SIGHTSEEING','GUIDED','guideLanguage'],['OVERNIGHT','STAY','billingBasis']]){
   const required=requiredActivityKeys(type!,action!,{});
   expect(locationLayout(type!,action!,{}).specific.filter(f=>required.has(f.key)).map(f=>f.key)).toContain(key);
   expect(required.has('provision')).toBe(true);
  }
  expect(requiredActivityKeys('EXPERIENCE','ATV',{sessionMode:'ROTATION'}).has('sessionDuration')).toBe(true);
 });
 it('exposes fuel values for retained or referenced rules without deleting them',()=>{
  expect(usesFuelDetails({})).toBe(false);
  const fields={fuelEfficiency:{mode:'FIXED',amount:10,unit:'KM_PER_L'},costMode:'NONE'};
  expect(usesFuelDetails(fields)).toBe(true);
  expect(pruneElementFields('MOVEMENT','VEHICLE',fields)).toEqual(fields);
  expect(usesFuelDetails({operations:{costs:[{quantity:{mode:'FORMULA',formula:{definition:{variables:[{source:{target:'ELEMENT_FIELD',fieldKey:'fuelUnitPrice'}}]}}}}]}})).toBe(true);
 });
});
