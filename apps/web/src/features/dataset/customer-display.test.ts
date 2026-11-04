import {describe,it,expect} from 'vitest';
import {moveDisplayGroup,rebaseSetDraft} from './customer-display';
import {initialDisplay,type DisplayLeaf} from '@tour/validation';
import {newSetDraft,newSetItem} from './element-set';
const leaves:DisplayLeaf[]=[{path:['a'],name:'internal',phrase:'낙타 체험',entityId:'leaf',version:1,participants:'INHERIT',sourceHidden:false,sourceTitle:''},{path:['b'],name:'internal',phrase:'점심식사',entityId:'leaf',version:1,participants:'INHERIT',sourceHidden:false,sourceTitle:''}];
describe('customer display drafts',()=>{
 it('moves display groups without changing member identities or phrases',()=>{const d=initialDisplay(leaves,1),r=moveDisplayGroup(d,'initial-1',-1);expect(r.groups[0]?.items[0]?.path).toEqual(['b']);expect(d.groups[0]?.items[0]?.path).toEqual(['a']);expect(moveDisplayGroup(d,'unknown',1)).toBe(d);});
 it('rebases an unsaved construction draft only across a proven presentation-only save',()=>{const d={...newSetDraft(2),name:'미저장 구성 명칭',items:[newSetItem('element',1,'temp')]};const next=rebaseSetDraft(d,2,3,{name:'original',placementManifest:{placements:[1]}},{name:'original',placementManifest:{placements:[1]},customerDisplay:initialDisplay(leaves,1)});expect(next?.name).toBe('미저장 구성 명칭');expect(next?.items).toEqual(d.items);expect(next?.expectedVersionNumber).toBe(3);});
 it('preserves conflict protection if internal content or the draft basis changed',()=>{expect(rebaseSetDraft(newSetDraft(1),2,3,{duration:60},{duration:60})).toBeNull();expect(rebaseSetDraft(newSetDraft(2),2,3,{duration:60},{duration:45})).toBeNull();expect(rebaseSetDraft({bad:'draft'},2,3,{},{customerDisplay:{}})).toBeNull();});
});
