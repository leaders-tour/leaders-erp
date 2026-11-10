import {describe,it,expect} from 'vitest';
import {confirmedPlaceLocale,elementLocaleValue,withElementLocaleDefaults} from './catalog-element-locale';
import {analyzeElementDefinition} from './catalog-element-analysis';

describe('element country and timezone',()=>{
 const fields={...withElementLocaleDefaults({}),startLocation:{mode:'FIXED',id:'place-1'}};
 const positions={startLocation:{exists:true,id:'place-1',version:2,name:'출발 장소',country:'Mongolia',timezone:null}};
 it('fills only absent rules; preserves explicit deferred, fixed, and historical values',()=>{
  expect(withElementLocaleDefaults({})).toEqual({countryRule:'AUTO',timezoneRule:'AUTO'});
  for(const timezoneRule of ['SEOUL','DEFERRED','PLACE','UTC','HOVD']){
   const old={countryRule:'REGION',timezoneRule,duration:{mode:'FIXED',amount:0,unit:'MIN'}};
   expect(withElementLocaleDefaults(old)).toEqual(old);
  }
  expect(withElementLocaleDefaults({countryRule:'',timezoneRule:null})).toEqual({countryRule:'',timezoneRule:null});
 });
 it('rejects implicit country defaults and invalid inheritance',()=>{
  for(const countryOrigin of [undefined,'UNKNOWN','CLEARED','PARENT'])expect(confirmedPlaceLocale({country:'Mongolia',countryOrigin}).country).toBeNull();
  expect(confirmedPlaceLocale({country:' Mongolia ',countryOrigin:'DIRECT'}).country).toBe('Mongolia');
  expect(confirmedPlaceLocale({country:'Mongolia',countryOrigin:'PARENT',countryParent:{id:'parent',version:3}}).country).toBe('Mongolia');
 });
 it('never infers timezones and only accepts a verified valid zone',()=>{
  expect(confirmedPlaceLocale({country:'Mongolia',countryOrigin:'DIRECT',longitude:106.9})).toEqual({country:'Mongolia',timezone:null});
  for(const timezoneOrigin of [undefined,'UNKNOWN','CLEARED'])expect(confirmedPlaceLocale({timezone:'Asia/Seoul',timezoneOrigin}).timezone).toBeNull();
  expect(confirmedPlaceLocale({timezone:'bad/zone',timezoneOrigin:'DIRECT'}).timezone).toBeNull();
  expect(confirmedPlaceLocale({timezone:'Asia/Hovd',timezoneOrigin:'DIRECT'}).timezone).toBe('Asia/Hovd');
 });
 it('uses the provided pinned source and marks missing metadata as deferred',()=>{
  expect(elementLocaleValue('countryRule',fields,positions)).toMatchObject({state:'VALUE',textValue:'Mongolia',origin:{id:'place-1',version:2,field:'country'}});
  expect(elementLocaleValue('timezoneRule',fields,positions)).toMatchObject({state:'DEFERRED'});
  expect(elementLocaleValue('countryRule',fields,{})).toMatchObject({state:'DEFERRED'});
  expect(elementLocaleValue('countryRule',{...fields,startLocation:{mode:'DEFERRED'}},positions)).toMatchObject({state:'DEFERRED'});
 });
 it('keeps manual settings even when a place has different values',()=>{
  expect(elementLocaleValue('timezoneRule',{...fields,timezoneRule:'SEOUL'},positions)).toMatchObject({state:'VALUE',textValue:'Asia/Seoul',origin:{kind:'DIRECT'}});
  expect(elementLocaleValue('countryRule',{...fields,countryRule:'DEFERRED'},positions)).toMatchObject({state:'DEFERRED',textValue:undefined});
  expect(elementLocaleValue('countryRule',{...fields,countryRule:'REGION'},{...positions,regionCondition:{exists:true,id:'region',version:1,country:'Korea'}})).toMatchObject({state:'VALUE',textValue:'Korea',origin:{id:'region'}});
 });
 it('does not block readiness for unknown locale and never reports unverified PLACE as known',()=>{
  const definition={schemaVersion:1,type:'MEETING',action:'START',participation:'INHERIT',note:'',fields:{...withElementLocaleDefaults({}),startLocation:{mode:'DEFERRED'},endLocation:{mode:'SAME_START'},duration:{mode:'DEFERRED'},provision:'DEFERRED',counterpartRole:'GUIDE'}};
  expect(analyzeElementDefinition(definition).ready).toBe(true);
  const row=analyzeElementDefinition({...definition,fields:{...definition.fields,...fields,timezoneRule:'PLACE'}},{positions}).rows.find(r=>r.key==='timezoneRule');
  expect(row?.state).toBe('DEFERRED');
 });
});
