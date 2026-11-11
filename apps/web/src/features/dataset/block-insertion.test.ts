import {it,expect} from 'vitest';
import {newBlockDraft,addBlockElement} from './block-time';
import {insertTimelineActivity} from './block-insertion';
import {resolveBlockTime} from '@tour/validation';
function fixture(){let d=newBlockDraft();for(let i=0;i<3;i++)d=addBlockElement(d,'same',1,60);d.definition.events=d.definition.events.map((e,i)=>({...e,start:{mode:'FIXED' as const,day:1,minute:540+i*60}}));return d.definition;}
it('inserts C between A and B preserving ids, duration and source',()=>{const d=fixture(),n=insertTimelineActivity(d,d.events[2]!.executionId,600);expect(resolveBlockTime(n).map(r=>r.start)).toEqual([540,660,600]);expect(n.events.map(e=>e.executionId)).toEqual(d.events.map(e=>e.executionId));expect(n.events.map(e=>e.durationMinutes)).toEqual([60,60,60]);expect(resolveBlockTime(d).map(r=>r.start)).toEqual([540,600,660]);});
it('does not push fixed following activities or insert inside an existing activity',()=>{const d=fixture();expect(()=>insertTimelineActivity(d,d.events[2]!.executionId,600,new Set([d.events[1]!.placementKey]))).toThrow('고정');expect(()=>insertTimelineActivity(d,d.events[2]!.executionId,570)).toThrow('경계');});
it('keeps existing parallel activities together when pushing them',()=>{const d=fixture();d.events[0]!.start={mode:'FIXED',day:1,minute:600};const n=insertTimelineActivity(d,d.events[2]!.executionId,600);expect(resolveBlockTime(n).map(r=>r.start)).toEqual([660,660,600]);});
