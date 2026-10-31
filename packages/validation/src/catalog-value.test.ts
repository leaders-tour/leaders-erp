import {describe,it,expect} from 'vitest';
import {evaluateCatalogQuantity as evaluate,convertCatalogUnit,catalogValueText} from './catalog-value';
import {analyzeElementDefinition} from './catalog-element-analysis';
const units={MIN:'분',HOUR:'시간'};
const basic={schemaVersion:1,type:'MEETING',action:'START',participation:'INHERIT',note:'',fields:{startLocation:{mode:'DEFERRED'},endLocation:{mode:'SAME_START'},duration:{mode:'DEFERRED'},countryRule:'DEFERRED',timezoneRule:'DEFERRED',provision:'DEFERRED',customerCharge:'DEFERRED',costMode:'DEFERRED',counterpartRole:'GUIDE'}};
describe('P05.3 value states and units',()=>{
 it('keeps unset, deferred, actual zero, missing fixed number and not applicable separate',()=>{
  expect([undefined,{mode:'DEFERRED'},{mode:'FIXED',amount:0,unit:'MIN'},{mode:'FIXED',amount:null,unit:'MIN'},{mode:'NONE'}].map(value=>evaluate(value,{units}).state)).toEqual(['UNSET','DEFERRED','ZERO','MISSING_DATA','NOT_APPLICABLE']);
 });
 it('valid reference rule does not require an actual placement number',()=>{
  expect(evaluate({mode:'REFERENCE',rule:'CONNECTED_END'},{units,rules:{CONNECTED_END:'종료'}}).state).toBe('REFERENCE_CONFIGURED');
  expect(evaluate({mode:'REFERENCE'},{units,rules:{CONNECTED_END:'종료'}}).state).toBe('UNSET');
 });
 it('reference has separate missing, unintegrated, error and zero outcomes',()=>{
  for(const state of ['MISSING_DATA','UNINTEGRATED','CALCULATION_ERROR','VALUE'] as const){const result=evaluate({mode:'REFERENCE',rule:'ROUTE_DURATION'},{units,rules:{ROUTE_DURATION:'경로 시간'},reference:()=>({state,amount:0,unit:'HOUR',origin:{kind:'PINNED_CATALOG',id:'route',version:2},message:'근거'})});expect(result.state).toBe(state==='VALUE'?'ZERO':state);}
 });
 it('converts only registered compatible units with evidence',()=>{
  const result=evaluate({mode:'REFERENCE',rule:'ROUTE_DURATION',unit:'MIN'},{units,rules:{ROUTE_DURATION:'경로'},reference:()=>({state:'VALUE',amount:1.5,unit:'HOUR',origin:{kind:'PINNED_CATALOG',id:'route',version:3,field:'averageTravelHours'},message:'근거'})});
  expect(result.amount).toBe(90);expect(result.conversion).toEqual({fromAmount:1.5,fromUnit:'HOUR',toUnit:'MIN'});expect(result.origin?.version).toBe(3);
  expect(convertCatalogUnit(1,'KM','M')).toBe(1000);
 });
 it('rejects money relabeling, reciprocal fuel units, counts across roles and incompatible dimensions',()=>{for(const [from,to] of [['MNT','USD'],['KM_PER_L','L_PER_100KM'],['PERSON','VEHICLE'],['MIN','KM']])expect(()=>convertCatalogUnit(10,from!,to!)).toThrow();});
 it('does not keep inactive values or invalid units under another method',()=>{
  for(const value of [{mode:'NONE',amount:0},{mode:'DEFERRED',unit:'MIN'},{mode:'FIXED',amount:1,unit:'USD'},{mode:'REFERENCE',rule:'X',unit:'USD'},{mode:'FIXED',amount:-1,unit:'MIN'},{mode:'FIXED',amount:Infinity,unit:'MIN'}])expect(evaluate(value,{units}).state).toBe('CALCULATION_ERROR');
 });
 it('unconnected formulas have an explicit state and never run text',()=>{
  expect(evaluate({mode:'FORMULA',unit:'MIN'},{units}).state).toBe('UNSET');
  expect(evaluate({mode:'FORMULA',unit:'MIN',formula:{ruleId:'formula',version:2}},{units}).state).toBe('UNINTEGRATED');
  expect(evaluate({mode:'FORMULA',unit:'MIN',expression:'process.exit()'},{units}).state).toBe('CALCULATION_ERROR');
 });
 it('does not render a small nonzero number as zero',()=>{const value=evaluate({mode:'FIXED',amount:0.0000001,unit:'MIN'},{units});expect(value.state).toBe('VALUE');expect(catalogValueText(value)).toContain('e-7');});
 it('valid deferred source is ready without actual assignments',()=>{expect(analyzeElementDefinition(basic).ready).toBe(true);});
 it('required duration cannot be bypassed with none, missing number, empty rule or formula',()=>{for(const duration of [{mode:'NONE'},{mode:'FIXED',amount:null,unit:'MIN'},{mode:'REFERENCE'},{mode:'FORMULA',unit:'MIN'}])expect(analyzeElementDefinition({...basic,fields:{...basic.fields,duration}}).ready).toBe(false);});
 it('keeps explicit zero valid and detects inactive distance as not applicable',()=>{
  const result=analyzeElementDefinition({...basic,fields:{...basic.fields,duration:{mode:'FIXED',amount:0,unit:'MIN'}}});expect(result.ready).toBe(true);expect(result.rows.find(row=>row.key==='duration')?.state).toBe('ZERO');expect(result.rows.find(row=>row.key==='distance')?.state).toBe('NOT_APPLICABLE');
 });
 it('explicit no cost is valid without inventing a zero amount',()=>{const result=analyzeElementDefinition({...basic,fields:{...basic.fields,costMode:'NONE'}});expect(result.ready).toBe(true);expect(result.rows.find(row=>row.key==='costMode')?.state).toBe('NOT_APPLICABLE');});
 it('cost reference without an actual definition cannot be treated as a configured rule',()=>{expect(analyzeElementDefinition({...basic,fields:{...basic.fields,costMode:'REFERENCE'}}).ready).toBe(false);});
 it('optional unintegrated sources do not invent amounts and explicit ones block readiness',()=>{const result=analyzeElementDefinition({...basic,fields:{...basic.fields,resources:[{kind:'GUIDE',quantity:{mode:'FIXED',amount:null,unit:'COUNT'}}]}});expect(result.ready).toBe(false);expect(result.rows.find(row=>row.key==='resources.0')?.state).toBe('MISSING_DATA');});
});
