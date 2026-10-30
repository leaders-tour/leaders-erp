import {describe,it,expect}from'vitest';
import {rawTransferPairs,displayTransferPoints}from'./RawTransferReview';
import type{Occurrence}from'./types';
import type{TelemetryPoint}from'@tour/domain';
const visit=(id:string,start:number,end:number,user='guide',projectId='project')=>({id,projectId,context:{vehicle:null,memberScope:null,resourceScope:null,rootUseId:null},evidence:{events:[{source:'leadersteps.place_visits',sourceUserId:user,startedAt:start,endedAt:end}]} }as Occurrence);
describe('raw transfer previews',()=>{
 it('pairs only consecutive visits of the same source person/project',()=>{const rows=[visit('a',0,10),visit('c',40,50),visit('b',20,30),visit('other-user',12,17,'other'),visit('other-project',13,18,'guide','other')];expect(rawTransferPairs(rows).map(p=>[p.from.id,p.to.id])).toEqual([['a','b'],['b','c']]);});
 it('does not turn overlapping visits or synthetic sources into trips',()=>{const a=visit('a',0,25),b=visit('b',20,30),synthetic=visit('s',40,50);synthetic.evidence!.events[0]!.source='SYNTHETIC_TEST';expect(rawTransferPairs([a,b,synthetic])).toEqual([]);});
 it('keeps both ends of gaps and missing coordinates when thinning',()=>{const points=Array.from({length:1000},(_,i)=>({eventId:String(i),at:i*1000+(i>=500?3600000:0),lat:1,lng:1,accuracyM:1,deviceId:null,sourceUserId:'guide'})) as TelemetryPoint[];points[701]!.lat=null;const shown=displayTransferPoints(points,10);expect(shown.length).toBeLessThan(400);for(const id of ['0','499','500','700','701','702','999'])expect(shown.some(p=>p.eventId===id)).toBe(true);});
});
