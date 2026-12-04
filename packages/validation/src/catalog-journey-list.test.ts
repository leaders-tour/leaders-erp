import {describe,it,expect} from 'vitest';
import {journeyRepresentatives,filterJourneyList,journeyListStateSchema,type JourneyDayValue,type JourneyListRow} from './catalog-journey-list';
const days:JourneyDayValue[]=[{day:1,needed:600,available:600,saturation:100,fatigue:.3,people:6,model:'m1',reason:'',paths:[]},{day:2,needed:900,available:300,saturation:300,fatigue:.7,people:6,model:'m1',reason:'',paths:[]}];
function row(id:string):JourneyListRow{return {id,code:id,name:id,version:1,nightCount:1,dayCount:2,usageStatus:'ACTIVE',draftCompleteness:'READY',updatedAt:'2026-11-04',uses:0,countries:['몽골'],regions:[{id:'region',name:'중부'}],includes:[{kind:'BLOCK',id:'b',name:'블록',depth:1,version:1},{kind:'ELEMENT',id:'leaf',name:'하위 체험',depth:3,version:2}],groups:false,reservation:true,overrides:false,difference:false,temporary:false,complete:true,summary:journeyRepresentatives(days,{saturation:'NEEDED_OVER_AVAILABLE',fatigue:'DAILY_MEAN'})};}
describe('journey representative values',()=>{
 it('distinguishes weighted availability and equal-day means without capping excess days',()=>{const total=journeyRepresentatives(days,{saturation:'NEEDED_OVER_AVAILABLE',fatigue:'DAILY_MEAN'}),mean=journeyRepresentatives(days,{saturation:'DAILY_MEAN',fatigue:'DAILY_MEAN'});expect(total.saturation).toBeCloseTo(1500/900*100);expect(mean.saturation).toBe(200);expect(total.fatigue).toBe(.5);expect(total.excess).toEqual([{day:2,value:300}]);});
 it('requires an explicit aggregate model and all days, retaining partial coverage',()=>{expect(journeyRepresentatives(days,{saturation:'UNSET',fatigue:'UNSET'}).saturation).toBeNull();const r=journeyRepresentatives([...days,{...days[0]!,day:3,needed:null,available:null,saturation:null,fatigue:null,model:null}],{saturation:'DAILY_MEAN',fatigue:'DAILY_MEAN'});expect(r.saturation).toBeNull();expect(r.fatigue).toBeNull();expect(r.saturationDays).toBe(2);expect(r.totalDays).toBe(3);});
 it('does not average incompatible fatigue models',()=>{const r=journeyRepresentatives([days[0]!,{...days[1]!,model:'m2'}],{saturation:'DAILY_MEAN',fatigue:'DAILY_MEAN'});expect(r.fatigue).toBeNull();});
 it('preserves known zero while missing is never treated as zero',()=>{const r=journeyRepresentatives([{...days[0]!,needed:0,saturation:0,fatigue:0}],{saturation:'DAILY_MEAN',fatigue:'DAILY_MEAN'});expect(r.saturation).toBe(0);expect(r.fatigue).toBe(0);});
});
describe('journey list filters',()=>{
 const base=journeyListStateSchema.parse({});
 it('distinguishes a nested element from direct inclusion and filters by ID',()=>{expect(filterJourneyList([row('one')],{...base,includeKind:'ELEMENT',includeId:'leaf',relation:'NESTED'})).toHaveLength(1);expect(filterJourneyList([row('one')],{...base,includeKind:'ELEMENT',includeId:'leaf',relation:'DIRECT'})).toHaveLength(0);});
 it('restores the saved draft filter and combines it with usage status',()=>{
  const saved=journeyListStateSchema.parse({status:'INCOMPLETE'});
  expect(saved).toMatchObject({status:'',draftOnly:true});
  const rows=[{...row('active draft'),usageStatus:'ACTIVE',draftCompleteness:'INCOMPLETE'},
   {...row('ready'),usageStatus:'ACTIVE',draftCompleteness:'READY'},
   {...row('inactive draft'),usageStatus:'INACTIVE',draftCompleteness:'INCOMPLETE'}];
  expect(filterJourneyList(rows,{...saved,status:'ACTIVE'}).map(r=>r.id)).toEqual(['active draft']);
 });
 it('filters country/region/period/status and reservation independently',()=>{expect(filterJourneyList([row('one')],{...base,country:'몽골',region:'region',minDays:'2',maxDays:'2',condition:'RESERVATION'})).toHaveLength(1);expect(filterJourneyList([row('one')],{...base,status:'INACTIVE'})).toHaveLength(0);});
 it('keeps unknown averages out of numeric filters and at the end of both sort directions',()=>{const known=row('known'),unknown={...row('unknown'),summary:journeyRepresentatives([],{saturation:'DAILY_MEAN',fatigue:'DAILY_MEAN'})};expect(filterJourneyList([unknown,known],{...base,minSaturation:'0'}).map(r=>r.id)).toEqual(['known']);for(const descending of [true,false])expect(filterJourneyList([unknown,known],{...base,sort:'saturation',descending}).at(-1)!.id).toBe('unknown');});
 it('separates an excessive day from whole-average filters',()=>{const r=row('one');r.summary.saturation=50;expect(filterJourneyList([r],{...base,dayExcess:true,maxSaturation:'60'})).toHaveLength(1);});
});
