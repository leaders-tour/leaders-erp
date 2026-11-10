import {describe,it,expect} from 'vitest';
import {ELEMENT_FIELDS,pruneElementFields,elementFieldIssues} from './catalog-element-fields';
import {analyzeElementDefinition} from './catalog-element-analysis';
import {newOperations} from './catalog-operations';
const core={startLocation:{mode:'DEFERRED'},endLocation:{mode:'SAME_START'},duration:{mode:'DEFERRED'},countryRule:'DEFERRED',timezoneRule:'DEFERRED',provision:'DEFERRED',customerCharge:'DEFERRED',costMode:'DEFERRED'};
const analyze=(fields:Record<string,unknown>,type='SIGHTSEEING',action='FREE')=>analyzeElementDefinition({schemaVersion:1,type,action,participation:'INHERIT',note:'',fields:{...core,...fields}});
const quantity=(amount:number)=>({mode:'FIXED' as const,amount,unit:'PERSON'});
describe('hidden integration settings and shared participation',()=>{
 it('preserves existing fuel rules when switching cost modes',()=>{
  const fuelCost={mode:'FIXED',amount:25000,unit:'MNT',sourceNote:'기존 유류비'};
  for(const costMode of ['ITEMIZED','NONE','DEFERRED','FORMULA']){
   const fields=pruneElementFields('MOVEMENT','VEHICLE',{costMode,fuelCost});
   expect(fields.fuelCost).toEqual(fuelCost);expect(elementFieldIssues('MOVEMENT','VEHICLE',fields)).toEqual([]);
  }
 });
 it('does not require an unavailable ticket catalog',()=>{expect(analyze({ticketRequired:'YES'}).ready).toBe(true);});
 it('preserves every historical placeholder across type changes without blocking readiness',()=>{
  const fields=Object.fromEntries(ELEMENT_FIELDS.filter(f=>f.kind==='external').map((f,i)=>[f.key,i%2?'DEFERRED':'UNINTEGRATED']));
  const preserved=pruneElementFields('SIGHTSEEING','FREE',{...core,...fields});
  for(const [key,value]of Object.entries(fields))expect(preserved[key]).toEqual(value);
  const result=analyze(preserved);expect(result.issues).toEqual([]);expect(result.ready).toBe(true);
  expect(result.rows.some(row=>Object.hasOwn(fields,row.key))).toBe(false);
 });
 it('still rejects invalid archived values and unresolved real inputs',()=>{
  expect(elementFieldIssues('SIGHTSEEING','FREE',{menu:'invented'})).not.toEqual([]);
  expect(analyze({duration:{mode:'UNSET'}}).ready).toBe(false);
  expect(analyze({startLocation:{mode:'FIXED',id:'missing'}}).ready).toBe(false);
  expect(analyze({operations:{...newOperations(),mode:'REFERENCE',externalGate:'START_PLACE'}}).ready).toBe(false);
 });
 const rotation={locationShape:'FIXED',sessionMode:'ROTATION',sessionDuration:{mode:'FIXED',amount:20,unit:'MIN'}};
 it('accepts the single operating capacity for rotation and does not invent a second requirement',()=>{
  const result=analyze({...rotation,operations:{...newOperations(),mode:'UNRESTRICTED',capacity:quantity(5)}},'EXPERIENCE','ATV');expect(result.issues).toEqual([]);expect(result.ready).toBe(true);
 });
 it('still blocks absent capacity and inconsistent existing capacities',()=>{
  expect(analyze(rotation,'EXPERIENCE','ATV').ready).toBe(false);
  expect(analyze({...rotation,capacity:quantity(4),operations:{...newOperations(),mode:'UNRESTRICTED',capacity:quantity(5)}},'EXPERIENCE','ATV').ready).toBe(false);
 });
});
