import {describe,it,expect} from 'vitest';
import {filterUsageOwners,selectedUsage,defaultUsageFilters} from './catalog-usage';
import {usageSelectionKey,type UsageOwner} from '@tour/validation';
const owners=[{key:'a',id:'a',name:'두 번 쓰는 여정',scope:'SOURCE',kind:'JOURNEY',occurrences:[{key:'a1',direct:false,versionDifferent:true,valueDifferent:false,hasOverride:true,labels:['낙타']},{key:'a2',direct:false,versionDifferent:true,valueDifferent:true,hasOverride:false,labels:['낙타']}]},{key:'b',id:'b',name:'직접 사용 세트',scope:'SOURCE',kind:'ELEMENT',occurrences:[{key:'b1',direct:true,versionDifferent:false,valueDifferent:false,hasOverride:false,labels:['낙타']}]}] as UsageOwner[];
describe('usage scope selection',()=>{
 it('filters view without modifying hidden selections',()=>{const selected=[usageSelectionKey('a','a1'),usageSelectionKey('b','b1')];const f={...defaultUsageFilters,selected,search:'여정'};expect(filterUsageOwners(owners,f)).toHaveLength(1);expect(selectedUsage(owners,selected)).toHaveLength(2);expect(f.selected).toHaveLength(2);});
 it('keeps direct, version difference and actual difference separate',()=>{expect(filterUsageOwners(owners,{...defaultUsageFilters,connection:'DIRECT'})[0]?.id).toBe('b');expect(filterUsageOwners(owners,{...defaultUsageFilters,difference:'VALUE'})[0]?.occurrences.map(x=>x.key)).toEqual(['a2']);expect(filterUsageOwners(owners,{...defaultUsageFilters,difference:'VERSION'})[0]?.occurrences).toHaveLength(2);});
 it('selected-only never includes an ancestor automatically',()=>{const selected=[usageSelectionKey('a','a1')];expect(filterUsageOwners(owners,{...defaultUsageFilters,selected,selectedOnly:true})).toHaveLength(1);expect(selectedUsage(owners,selected)[0]?.occurrence.key).toBe('a1');});
});
