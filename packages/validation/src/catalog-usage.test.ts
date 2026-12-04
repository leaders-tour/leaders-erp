import {describe,it,expect} from 'vitest';
import {usageCompositionDifference,usageCanonical,usageContentDifferences,usageDifference,usageValue,usageCounts,usageSelectionKey,type UsageOwner} from './catalog-usage';
describe('usage comparison preserves origin and absence',()=>{
 it('separates reference version from equal explicit value',()=>{const v={present:true,value:45};const d=usageDifference('duration',v,v,v,'OVERRIDE',3,4);expect(d.versionDifferent).toBe(true);expect(d.valueDifferent).toBe(false);expect(d.origin).toBe('OVERRIDE');});
 it('never equates absent, null and zero',()=>{const c={a:null,b:0};expect(usageValue(c,'a')).not.toEqual(usageValue(c,'missing'));expect(usageValue(c,'a')).not.toEqual(usageValue(c,'b'));expect(usageContentDifferences({a:null},{a:0})).toHaveLength(1);});
 it('unknown current value stays unresolved',()=>{expect(usageDifference('a',{present:false,value:null},{present:false,value:null},{present:true,value:0},'UNRESOLVED').valueDifferent).toBeNull();});
 it('compares units, input modes, references and formulas',()=>{const a={fields:{duration:{mode:'FORMULA',expression:'x',unit:'MINUTE',reference:'a'}}};const b={fields:{duration:{mode:'FIXED',expression:'y',unit:'HOUR',reference:'b'}}};expect(usageContentDifferences(a,b).map(x=>x.path)).toEqual(['fields.duration.expression','fields.duration.mode','fields.duration.reference','fields.duration.unit']);});
 it('object order is not a semantic change and content manifests are excluded',()=>{expect(usageCanonical({x:1,y:2})).toBe(usageCanonical({y:2,x:1}));expect(usageContentDifferences({placementManifest:{a:1}},{placementManifest:{a:2}})).toEqual([]);});
 it('counts only placements whose saved content changed',()=>{
   const before={schemaVersion:1,placements:[{placementId:'a',day:1},{placementId:'b',day:1}]};
   expect(usageCompositionDifference(before,structuredClone(before))).toEqual({});
   const after={schemaVersion:1,placements:[{placementId:'a',day:2},{placementId:'c',day:1}]};
   expect(usageCompositionDifference(before,after).composition).toEqual({added:1,removed:1,changed:1});
 });
 it('counts one owner with two distinct placements and keeps scope keys separate',()=>{const o={key:'root',occurrences:[{key:'a',versionDifferent:true,valueDifferent:false,hasOverride:true},{key:'b',versionDifferent:true,valueDifferent:false,hasOverride:false}]} as UsageOwner;expect(usageCounts([o])).toEqual({owners:1,placements:2,versionDifferent:1,valueDifferent:0,overrides:1});expect(usageSelectionKey('root','a')).not.toBe(usageSelectionKey('root','b'));});
});
