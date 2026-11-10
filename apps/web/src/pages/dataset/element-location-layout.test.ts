import {describe,it,expect} from 'vitest';
import {elementFieldIssues,pruneElementFields} from '@tour/validation';
import {locationLayout} from './element-location-layout';

describe('activity locations preserve saved meaning',()=>{
 it('keeps a separate old endpoint visible until explicitly changed',()=>{
  const fields={startLocation:{mode:'FIXED',id:'restaurant'},endLocation:{mode:'FIXED',id:'other'}};
  const result=locationLayout('MEAL','LUNCH',fields);
  expect(result.main.some(f=>f.key==='endLocation')).toBe(false);
  expect(result.legacy.map(f=>f.key)).toContain('endLocation');
  expect(fields.endLocation.id).toBe('other');
 });
 it('retains old duration and location for overnight review',()=>{
  const result=locationLayout('OVERNIGHT','STAY',{startLocation:{mode:'FIXED',id:'hotel'},duration:{mode:'FIXED',amount:12,unit:'HOUR'}});
  expect(result.legacy.map(f=>f.key)).toEqual(expect.arrayContaining(['startLocation','duration']));
  expect(result.main.map(f=>f.key)).toContain('nights');
 });
 it('accepts and preserves sightseeing course distance, including a round trip',()=>{
  const fields={locationShape:'PATH',startLocation:{mode:'FIXED',id:'start'},endLocation:{mode:'SAME_START'},distance:{mode:'FIXED',amount:3,unit:'KM'}};
  expect(elementFieldIssues('SIGHTSEEING','FREE',fields)).toEqual([]);
  expect(pruneElementFields('SIGHTSEEING','FREE',fields)).toEqual(fields);
  expect(locationLayout('SIGHTSEEING','FREE',fields).main.map(f=>f.key)).toEqual(expect.arrayContaining(['distance','endLocation']));
 });
});
