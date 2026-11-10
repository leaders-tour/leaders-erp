import {describe,it,expect} from 'vitest';
import {analyzeElementDefinition} from './catalog-element-analysis';
import {newOperations,newOperatingSchedule,operationDefinitionIssues,previewOperations,operationTrialExample,type OperationCost} from './catalog-operations';
const base={startLocation:{mode:'DEFERRED'},endLocation:{mode:'SAME_START'},duration:{mode:'DEFERRED'},countryRule:'DEFERRED',timezoneRule:'DEFERRED',provision:'DEFERRED'};
const cost:OperationCost={id:'meal',name:'식사비',handling:'OWN',quantity:{mode:'FIXED',amount:10000,unit:'MNT'},billing:'ONCE',includedInId:null,allocation:'UNALLOCATED',weights:[]};
const analyze=(type:string,action:string,fields:Record<string,unknown>)=>analyzeElementDefinition({schemaVersion:1,type,action,participation:'INHERIT',note:'',fields:{...base,...fields}});
const hidden=[['MEETING','START',{counterpartRole:'GUIDE'}],['BOARDING','BOARD',{transport:'VEHICLE'}],['LODGING_PROCEDURE','CHECK_IN',{lodgingMode:'DEFERRED',procedureTime:'DEFERRED'}],['FREE_REST','REST',{endMode:'DURATION',rejoinRequired:'DEFERRED'}],['WAITING','DEPARTURE',{endMode:'DURATION'}]] as const;
describe('cost entry and time policy readiness separation',()=>{
 for(const[type,action,fields]of hidden)it(`${type} requires no new cost input and preserves existing costs`,()=>{
  const empty=analyze(type,action,fields);expect(empty.issues).toEqual([]);expect(empty.ready).toBe(true);expect(empty.requiredKeys).not.toContain('costMode');expect(empty.requiredKeys).not.toContain('customerCharge');
  const saved={...fields,customerCharge:'EXTRA',costMode:'ITEMIZED',operations:{...newOperations(),costs:[cost]}};
  const snapshot=structuredClone(saved);expect(analyze(type,action,saved).ready).toBe(true);expect(saved).toEqual(snapshot);
  expect(previewOperations(saved,operationTrialExample()).totals[0]?.amount).toBe(10000);
 });
 it('still requires cost decisions on the five cost-entry types',()=>{
  for(const type of ['MOVEMENT','MEAL','SIGHTSEEING','EXPERIENCE','OVERNIGHT']){
   const result=analyze(type,({MOVEMENT:'VEHICLE',MEAL:'LUNCH',SIGHTSEEING:'FREE',EXPERIENCE:'ATV',OVERNIGHT:'STAY'} as Record<string,string>)[type]!,{});
   expect(result.requiredKeys).toContain('costMode');expect(result.requiredKeys).toContain('customerCharge');
  }
 });
 it('accepts cost-only setup without rewriting it as unrestricted hours',()=>{
  const fields={mealStyle:'LOCAL',mealExecution:'INDEPENDENT',customerCharge:'INCLUDED',costMode:'ITEMIZED',operations:{...newOperations(),costs:[cost]}};
  const snapshot=structuredClone(fields);expect(analyze('MEAL','LUNCH',fields).issues).toEqual([]);expect(fields).toEqual(snapshot);
  const trial=previewOperations(fields,operationTrialExample());expect(trial.checks.find(c=>c.key==='schedule')?.status).toBe('UNKNOWN');expect(trial.totals[0]?.amount).toBe(10000);
 });
 it('does not let costs bypass started, incomplete or unresolved time policies',()=>{
  for(const change of [{schedule:newOperatingSchedule()},{mode:'CUSTOM',schedule:newOperatingSchedule()},{mode:'CUSTOM'},{externalGate:'START_PLACE'},{mode:'REFERENCE'}])expect(operationDefinitionIssues({...newOperations(),costs:[cost],...change},{costMode:'ITEMIZED'},true).length).toBeGreaterThan(0);
  expect(operationDefinitionIssues(newOperations(),{},true).length).toBeGreaterThan(0);
 });
 it('still rejects incomplete costs, invalid rules and capacity constraints',()=>{
  for(const change of [{costs:[{...cost,quantity:{mode:'UNSET'}}]},{costs:[{...cost,quantity:{mode:'FIXED',amount:-1,unit:'MNT'}}]},{costs:[{...cost,handling:'INCLUDED_OTHER',includedInId:'missing'}]},{capacity:{mode:'FIXED',amount:2,unit:'PERSON'},minimum:{mode:'FIXED',amount:3,unit:'PERSON'}}]){
   const fields={counterpartRole:'GUIDE',costMode:'ITEMIZED',operations:{...newOperations(),costs:[cost],...change}};expect(analyze('MEETING','START',fields).ready).toBe(false);
  }
 });
});
