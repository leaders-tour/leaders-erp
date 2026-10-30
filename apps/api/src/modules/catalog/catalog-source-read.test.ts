import {describe,it,expect} from 'vitest';
import {readBoundedSourceRows} from './catalog-source-read';
describe('bounded PostgREST reads',()=>{
 it('reads beyond the server1000 cap without truncation',async()=>{let calls=0;const rows=Array.from({length:2501},(_,id)=>({id}));const result=await readBoundedSourceRows(()=>({range:(a:number,b:number)=>{calls++;return Promise.resolve({data:rows.slice(a,Math.min(b+1,a+1000)),count:rows.length});}}),4000);expect(result).toEqual(rows);expect(calls).toBe(3);});
 it('rejects oversized reads before treating a partial page as complete',async()=>{await expect(readBoundedSourceRows(()=>({range:()=>Promise.resolve({data:[{id:1}],count:4001})}),4000)).rejects.toMatchObject({code:'LIMIT_EXCEEDED'});});
 it('rejects changed counts between pages',async()=>{let calls=0;await expect(readBoundedSourceRows(()=>({range:()=>Promise.resolve({data:Array.from({length:1000},(_,id)=>({id})),count:++calls===1?2000:1999})}),4000)).rejects.toMatchObject({code:'SOURCE_CHANGED'});});
 it('does not trust a capped page when the count is unavailable',async()=>{await expect(readBoundedSourceRows(()=>({range:()=>Promise.resolve({data:Array.from({length:1000},(_,id)=>({id}))})}),4000)).rejects.toMatchObject({code:'SOURCE_COUNT_UNAVAILABLE'});});
});
