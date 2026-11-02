import {describe,it,expect} from 'vitest';
import {setApplicationAdjusted,hydrateSetDefinition,pruneSetApplications,newSetDraft,newSetItem,setContentStamp} from './element-set';
import {setPathKey} from '@tour/validation';
describe('set applied draft identity',()=>{
 it('hydrates occurrence paths without merging repeated sources',()=>{const items=[{...newSetItem('same',3,'a'),placementId:'id-a'},{...newSetItem('same',3,'b'),placementId:'id-b'}],def={...newSetDraft(2).definition,applications:{[setPathKey(['id-a','nested'])]:{duration:45},[setPathKey(['id-b'])]:{duration:0}}};expect(hydrateSetDefinition(def,items).applications).toEqual({[setPathKey(['a','nested'])]:{duration:45},[setPathKey(['b'])]:{duration:0}});});
 it('removes only deleted branch values, retaining explicit null and zero',()=>{const d={...newSetDraft(null).definition,applications:{[setPathKey(['a','nested'])]:{duration:0},[setPathKey(['b'])]:{duration:null}}};expect(pruneSetApplications(d,[newSetItem('same',1,'b')]).applications).toEqual({[setPathKey(['b'])]:{duration:null}});});
 it('invalidates save previews on application and grouping changes',()=>{expect(setApplicationAdjusted({duration:60})).toBe(true);expect(setApplicationAdjusted({resetFields:['duration']})).toBe(false);const draft=newSetDraft(null),stamp=setContentStamp(draft);expect(setContentStamp({...draft,definition:{...draft.definition,applications:{[setPathKey(['a'])]:{duration:45}}}})).not.toBe(stamp);expect(setContentStamp({...draft,group:{name:'child',keys:['a','b']}})).not.toBe(stamp);});
});
