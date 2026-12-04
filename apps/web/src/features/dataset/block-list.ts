import {z} from 'zod';
import {blockTimeSchema,resolveBlockTime,blockCivilMinute,blockClock,type BlockTimeResult} from '@tour/validation';
import type {SourceSummary} from './catalog-workspace-hooks';
import type {CatalogBlockRow} from './hooks';

export const blockListStateSchema=z.object({
 detailKey:z.string().optional(),
 activity:z.string().default(''),relation:z.enum(['ALL','DIRECT','NESTED']).default('ALL'),descending:z.boolean().default(false),search:z.string().max(500),days:z.enum(['ALL','ONE','MULTI']),status:z.enum(['ALL','ACTIVE','INACTIVE','LEGACY']),legacyOnly:z.boolean().default(false),
 sort:z.enum(['name','days','code']),page:z.number().int().positive(),size:z.union([z.literal(20),z.literal(50),z.literal(100)]),
 expanded:z.array(z.string()).max(200),selected:z.array(z.string()).max(200),scroll:z.number().nonnegative(),
}).transform(s => ({...s, status: s.status === 'LEGACY' ? 'ALL' as const : s.status, legacyOnly: s.legacyOnly || s.status === 'LEGACY'}));
export type BlockListState=z.infer<typeof blockListStateSchema>;
export const initialBlockList=():BlockListState=>({activity:'',relation:'ALL',descending:false,search:'',days:'ALL',status:'ALL',legacyOnly:false,sort:'code',page:1,size:20,expanded:[],selected:[],scroll:0});
export interface BlockListRow {id:string;name:string;code:string;days:number|null;source:SourceSummary|null;content:Record<string,unknown>;legacy:CatalogBlockRow|null;}
const dayCount=(v:unknown)=>typeof v==='number'&&Number.isInteger(v)&&v>=1&&v<=30?v:null;
export function blockListRows(native:CatalogBlockRow[],sources:SourceSummary[]):BlockListRow[]{
 const byId=new Map(sources.map(s=>[s.entityId,s])),legacy=new Map(native.map(r=>[r.id,r]));
 return [...new Set([...native.map(r=>r.id),...sources.map(s=>s.entityId)])].map(id=>{
  const source=byId.get(id)??null,old=legacy.get(id)??null,content=source?.content??(old as unknown as Record<string,unknown>),time=blockTimeSchema.safeParse(content.blockTime);
  return {id,name:String(content.name??'이름 미정'),code:String(content.code??old?.code??'ID 미지정'),days:time.success?time.data.dayCount:dayCount(content.dayCount),source,content,legacy:old};
 });
}
export function filterBlocks(rows:BlockListRow[],state:BlockListState){
 const search=state.search.trim().toLocaleLowerCase();
 return rows.filter(r=>[r.name,r.code,r.id].join(' ').toLocaleLowerCase().includes(search))
 .filter(r=>state.days==='ALL'||state.days==='ONE'&&r.days===1||state.days==='MULTI'&&r.days!==null&&r.days>1)
 .filter(r=>(state.status==='ALL'||r.source?.usageStatus===state.status)&&(!state.legacyOnly||!r.source||!r.content.blockTime))
 .sort((a,b)=>state.sort==='days'?(a.days??Infinity)-(b.days??Infinity)||a.name.localeCompare(b.name,'ko'):String(state.sort==='name'?a.name:a.code).localeCompare(String(state.sort==='name'?b.name:b.code),'ko',{numeric:true}));
}
export function blockComposition(row:BlockListRow){
 const manifest=row.content.placementManifest as {placements?:unknown[]}|undefined;
 if(Array.isArray(manifest?.placements))return `활동 배치 ${manifest.placements.length}개`;
 const time=blockTimeSchema.safeParse(row.content.blockTime);if(time.success)return `활동 배치 ${time.data.events.length}개`;
 if(row.content.shape==='SET')return '기존 블록 세트';
 if(typeof row.content.compositionText==='string'&&row.content.compositionText.trim())return row.content.compositionText;
 if(Array.isArray(row.content.placements))return `기존 배치 ${row.content.placements.length}개`;
 return '구성 확인 필요';
}
export function blockTimeOverview(content:Record<string,unknown>){
 const parsed=blockTimeSchema.safeParse(content.blockTime);
 if(!parsed.success)return {label:content.blockTime?'시간 설정 확인 필요':'시간표 확인 필요',note:'편집 화면에서 확인'};
 const rows=resolveBlockTime(parsed.data);
 if(!rows.length)return {label:'아직 배치 없음',note:'빈 날짜 포함'};
 if(rows.some(r=>r.status==='INVALID'||r.status==='REVIEW_REQUIRED'))return {label:'시간 설정 확인 필요',note:'시각·연결 기준 확인'};
 if(rows.some(r=>r.status!=='RESOLVED'))return {label:'시간 미정',note:`${rows.filter(r=>r.status!=='RESOLVED').length}개 배치 확인 필요`};
 const first=rows.reduce((a,b)=>a.start!<=b.start!?a:b),last=rows.reduce((a,b)=>a.end!>=b.end!?a:b);
 return {label:`${first.startLabel} → ${last.endLabel}`,note:'첫 시작~마지막 종료 · 이동시간 아님'};
}
export interface BlockDayEntry {row:BlockTimeResult;label:string;continued:boolean;}
export function blockDaySummaries(raw:unknown){
 const parsed=blockTimeSchema.safeParse(raw);if(!parsed.success)return null;
 const definition=parsed.data,rows=resolveBlockTime(definition);
 const fixedDay=(r:BlockTimeResult)=>{const event=definition.events.find(e=>e.executionId===r.executionId)!;return event.start.mode==='FIXED'?event.start.day:null;};
 const unassigned=rows.filter(r=>r.startDay===null&&fixedDay(r)===null);
 const days=Array.from({length:definition.dayCount},(_,i)=>{
  const day=i+1,low=i*1440,high=day*1440;
  const entries:BlockDayEntry[]=rows.flatMap(row=>{
   if(row.status==='INVALID'||row.status==='REVIEW_REQUIRED')return (row.startDay??fixedDay(row))===day?[{row,label:'시간 설정 확인 필요',continued:false}]:[];
   const start=row.start===null?null:blockCivilMinute(definition,row.start),end=row.end===null?null:blockCivilMinute(definition,row.end);
   if(start===null)return fixedDay(row)===day?[{row,label:'시각 미정',continued:false}]:[];
   if(end===null)return row.startDay===day?[{row,label:`${blockClock(start-low)} → 종료 미정`,continued:false}]:[];
   if(!(start<high&&end>low||start===end&&start>=low&&start<high))return [];
   return [{row,label:`${blockClock(Math.max(start,low)-low)} → ${blockClock(Math.min(end,high)-low)}`,continued:start<low}];
  });
  entries.sort((a,b)=>(a.row.start??Infinity)-(b.row.start??Infinity));
  return {day,entries};
 });
 return {days,unassigned};
}
