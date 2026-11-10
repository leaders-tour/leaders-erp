import {describe,it,expect} from 'vitest';
import {newBlockTime,newBlockGroups} from '@tour/validation';
import {blockLocationSummary,matchesBlockActivity} from './block-list-context';
import type {BlockListRow} from './block-list';
import type {ElementUsageRow} from './element-list';
const event=(id:string,key:string,minute:number)=>({executionId:id,placementKey:key,start:{mode:'FIXED' as const,day:1,minute},end:{mode:'UNSET' as const},durationMinutes:60});
const a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002';
const row=():BlockListRow=>({id:'block',name:'block',code:'BL',days:1,legacy:null,source:{currentVersionNumber:2} as BlockListRow['source'],content:{blockTime:{...newBlockTime(),events:[event(a,'one',600),event(b,'two',720)],groups:{...newBlockGroups(),locations:[{executionId:a,startPlaceId:'A',endPlaceId:'B'},{executionId:b,startPlaceId:'B',endPlaceId:'C'}]}}}});
describe('block list evidence',()=>{
 it('uses current execution locations instead of stale label summaries',()=>{const r=row();r.content.fromLabel='old';expect(blockLocationSummary(r,null,new Map([['A','출발'],['C','도착']]))).toMatchObject({start:'출발',end:'도착'});});
 it('does not invent ordering for untimed activities',()=>{const r=row();(r.content.blockTime as any).events[0].start={mode:'UNSET'};expect(blockLocationSummary(r,null,new Map()).start).toContain('순서 확인');});
 it('shows concurrent different endpoints separately',()=>{const r=row();(r.content.blockTime as any).events[1].start.minute=600;expect(blockLocationSummary(r,null,new Map()).start).toContain('조별로 다름');});
 it('filters pinned direct and nested relationships, not latest child version or another parent version',()=>{const r=row(),use={ownerKind:'BLOCK',ownerId:'block',ownerVersion:2,elementId:'x',path:['one','child']} as ElementUsageRow;expect(matchesBlockActivity(r,[use],'x','NESTED')).toBe(true);expect(matchesBlockActivity(r,[use],'x','DIRECT')).toBe(false);expect(matchesBlockActivity(r,[{...use,ownerVersion:1}],'x','ALL')).toBe(false);});
});
