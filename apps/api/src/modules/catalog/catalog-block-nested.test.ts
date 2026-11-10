import {it,expect} from 'vitest';
import {newBlockTime} from '@tour/validation';
import {assertBlockNestedApplications} from './catalog-block-nested';
const id='00000000-0000-4000-8000-000000000001';
const d=(path:string[])=>({...newBlockTime(),events:[{placementKey:'set',executionId:id,start:{mode:'UNSET' as const},end:{mode:'UNSET' as const},durationMinutes:null}],applications:{[JSON.stringify(path)]:{duration:45}}});
it('rejects a path absent from the pinned child',async()=>{await expect(assertBlockNestedApplications({} as never,d(['set','missing']),'set',{nodes:[]})).rejects.toThrow('없는 하위 활동');});
it('protects a fixed timetable under a nested set',async()=>{await expect(assertBlockNestedApplications({} as never,d(['set','inner']),'set',{nodes:[{placementPath:['inner'],content:{composition:'SET'}},{placementPath:['inner','train'],content:{elementDefinition:{type:'MOVEMENT',action:'TRAIN',fields:{departureClock:'12:00'}}}}]})).rejects.toThrow('고정 시간');});
it('accepts an existing child without writing to its source',async()=>{const tree={nodes:[{placementPath:['meal'],content:{name:'meal'}}]},before=structuredClone(tree);await assertBlockNestedApplications({} as never,d(['set','meal']),'set',tree);expect(tree).toEqual(before);});
