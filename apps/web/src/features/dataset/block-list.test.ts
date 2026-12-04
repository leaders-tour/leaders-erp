import {describe,it,expect} from 'vitest';
import {blockListRows,filterBlocks,initialBlockList,blockListStateSchema,blockComposition,blockDaySummaries,blockTimeOverview} from './block-list';
import type {SourceSummary} from './catalog-workspace-hooks';
import type {CatalogBlockRow} from './hooks';
const event=(i:number,start:unknown,end:unknown,durationMinutes:number|null)=>({executionId:`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`,placementKey:`p${i}`,start,end,durationMinutes});
const fixed=(day:number,minute:number)=>({mode:'FIXED',day,minute});
const unset={mode:'UNSET'};
const time=(events:unknown[],dayCount=3)=>({schemaVersion:1,dayCount,timezone:'Asia/Ulaanbaatar',baseDate:null,events});
const source=(id:string,content:Record<string,unknown>):SourceSummary=>({kind:'BLOCK',entityId:id,currentVersionNumber:2,revision:2,usageStatus:'ACTIVE',draftCompleteness:'READY',temporaryApproval:'NONE',content});
describe('block list version and day semantics',()=>{
 it('restores saved legacy review independently of usage status',()=>{
  const saved=blockListStateSchema.parse({...initialBlockList(),status:'LEGACY'});
  expect(saved).toMatchObject({status:'ALL',legacyOnly:true});
  const rows=blockListRows([],[source('active-old',{}),source('active-current',{blockTime:time([])}),
    {...source('inactive-old',{}),usageStatus:'INACTIVE'}]);
  expect(filterBlocks(rows,{...saved,status:'ACTIVE'}).map(r=>r.id)).toEqual(['active-old']);
 });
 it('uses the current source, never legacy metrics or locations from a different version',()=>{
  const old={id:'a',name:'old',code:'BL-001',dayCount:9,fromLabel:'old place',compositionText:'old composition'} as CatalogBlockRow;
  const current=source('a',{name:'new',dayCount:9,blockTime:time([],2)});
  const rows=blockListRows([old],[current]);expect(rows).toHaveLength(1);expect(rows[0]!.days).toBe(2);expect(rows[0]!.name).toBe('new');expect(rows[0]!.content.fromLabel).toBeUndefined();expect(blockComposition(rows[0]!)).toBe('활동 배치 0개');
 });
 it('counts midnight activity once but shows both day portions and preserves an empty day',()=>{
  const raw=time([event(1,fixed(1,1320),fixed(2,360),480)]);
  const days=blockDaySummaries(raw)!;expect(days.days.map(d=>d.entries.length)).toEqual([1,1,0]);expect(days.days[0]!.entries[0]!.label).toBe('22:00 → 24:00');expect(days.days[1]!.entries[0]!.label).toBe('00:00 → 06:00');expect(days.days[1]!.entries[0]!.continued).toBe(true);
  const row=blockListRows([],[source('a',{name:'night',blockTime:raw})])[0]!;expect(blockComposition(row)).toBe('활동 배치 1개');expect(blockTimeOverview(row.content).label).toBe('1일차 22:00 → 2일차 06:00');
 });
 it('does not add a day portion for an activity ending exactly at midnight; preserves zero minute events',()=>{
  const days=blockDaySummaries(time([event(1,fixed(1,1380),fixed(2,0),60),event(2,fixed(2,0),fixed(2,0),0)]))!;
  expect(days.days[0]!.entries).toHaveLength(1);expect(days.days[1]!.entries).toHaveLength(1);expect(days.days[1]!.entries[0]!.row.placementKey).toBe('p2');
 });
 it('does not treat unknown times as zero or assign them to the first day',()=>{
  const raw=time([event(1,unset,unset,null),event(2,fixed(2,600),unset,null)]);const summary=blockDaySummaries(raw)!;
  expect(summary.unassigned).toHaveLength(1);expect(summary.days[0]!.entries).toHaveLength(0);expect(summary.days[1]!.entries[0]!.label).toContain('종료 미정');expect(blockTimeOverview({blockTime:raw}).label).toBe('시간 미정');
 });
 it('keeps a known day even when its clock is not decided',()=>{
  const days=blockDaySummaries(time([event(1,{mode:'FIXED',day:2,minute:null},unset,null)]))!;
  expect(days.unassigned).toHaveLength(0);expect(days.days[1]!.entries[0]!.label).toBe('시각 미정');
 });
 it('reports invalid time definitions and reversed times instead of presenting normal durations',()=>{
  expect(blockDaySummaries({events:[]})).toBeNull();expect(blockTimeOverview({blockTime:{events:[]}}).label).toBe('시간 설정 확인 필요');
  expect(blockTimeOverview({blockTime:time([event(1,fixed(1,600),fixed(1,500),null)])}).label).toBe('시간 설정 확인 필요');
 });
 it('filters and sorts parent blocks only without mutating saved content',()=>{
  const sources=[source('a',{name:'야간',code:'BL-010',blockTime:time([],2)}),source('b',{name:'식사',code:'BL-002',blockTime:time([],1)})],before=JSON.stringify(sources),rows=blockListRows([],sources);
  expect(filterBlocks(rows,initialBlockList()).map(r=>r.id)).toEqual(['b','a']);expect(filterBlocks(rows,{...initialBlockList(),days:'MULTI'}).map(r=>r.id)).toEqual(['a']);expect(filterBlocks(rows,{...initialBlockList(),status:'INACTIVE'})).toHaveLength(0);expect(filterBlocks(rows,{...initialBlockList(),search:'BL-010'})).toHaveLength(1);expect(JSON.stringify(sources)).toBe(before);
 });
});
