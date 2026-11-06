import {describe,it,expect} from 'vitest';
import {historyDateRange,historyFilterSchema,historyDifferences,restoreInputSchema} from './catalog-history';
describe('history and restoration boundaries',()=>{
 it('uses exclusive next-day timezone boundary',()=>{const r=historyDateRange('2026-11-06','2026-11-06','Asia/Ulaanbaatar');expect(r.gte?.toISOString()).toBe('2026-11-05T16:00:00.000Z');expect(r.lt?.toISOString()).toBe('2026-11-06T16:00:00.000Z');});
 it('distinguishes zero, null, arrays and nested rules',()=>{expect(historyDifferences({n:null},{n:0})).toEqual([{path:'n',before:null,after:0}]);expect(historyDifferences({rows:['a']},{rows:[]})).toHaveLength(1);expect(historyDifferences({n:0},{n:0})).toHaveLength(0);});
 it('rejects invalid dates and inverted period without throwing',()=>{for(const v of [{from:'2026-02-30'},{from:'9999-99-99'},{from:'2026-11-07',to:'2026-11-06'}])expect(historyFilterSchema.safeParse(v).success).toBe(false);});
 it('requires current revision, explicit fields and reason',()=>{const v={kind:'ELEMENT',entityId:'e',expectedVersionNumber:4,expectedRevision:5,historicalVersion:3,fields:['elementDefinition.fields.duration'],reason:'현장 기준 재확인'};expect(restoreInputSchema.safeParse(v).success).toBe(true);for(const p of [{fields:[]},{fields:['name','name']},{expectedRevision:0},{reason:' '},{usageStatus:'ACTIVE'}])expect(restoreInputSchema.safeParse({...v,...p}).success).toBe(false);});
});
