import {describe,it,expect} from 'vitest';
import {adoptionSaveOrder,adoptionJobCounts} from './catalog-adoption-job';
describe('selective adoption job graph',()=>{
 it('saves children before parents while keeping independent work',()=>{expect(adoptionSaveOrder(['block','journey','set'],[{parentKey:'block',childKey:'set',placementPath:['p']}])).toEqual(['journey','set','block']);});
 it('rejects missing, cyclic and self dependencies',()=>{expect(()=>adoptionSaveOrder(['a'],[{parentKey:'a',childKey:'missing',placementPath:['p']}])).toThrow();expect(()=>adoptionSaveOrder(['a'],[{parentKey:'a',childKey:'a',placementPath:['p']}])).toThrow();expect(()=>adoptionSaveOrder(['a','b'],[{parentKey:'a',childKey:'b',placementPath:['p']},{parentKey:'b',childKey:'a',placementPath:['p']}])).toThrow();});
 it('distinguishes saved, blocked, failed and uncertain outcomes',()=>{expect(adoptionJobCounts(['SUCCEEDED','UNCHANGED','FAILED','DEPENDENCY_BLOCKED','RESULT_UNKNOWN','PENDING'].map(status=>({status})))).toEqual({total:6,success:2,failed:1,blocked:1,unknown:1,pending:1});});
});
