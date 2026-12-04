import {z} from 'zod';
import {catalogElementDefinitionSchema,createElementQuantityEvaluator,VALUE_STATE_LABEL,CATALOG_UNITS} from '@tour/validation';
import type {ElementWorkspaceRow} from './element-workspace';
export interface ElementUsageRow {key:string;ownerKind:'ELEMENT'|'BLOCK'|'JOURNEY';ownerId:string;ownerName:string;ownerVersion:number;parentKind:string;parentId:string;parentVersion:number;placementId:string;path:string[];pathLabels:string[];elementId:string;version:number;latestVersion:number|null;differentVersion:boolean;hasOverride:boolean;fields:Array<{key:string;hasOverride:boolean;value:unknown;state:string;adoptedVersion:number|null}>;content:ElementWorkspaceRow['content']}
export interface ElementListContext {scope:string;valueStates?:Array<{elementId:string;version:number;rows:Array<{key:string;state:string;amount:number|null;unit:string|null;message:string}>}>;unresolvedOwners?:Array<{kind:string;id:string;name:string}>;usages:ElementUsageRow[];locations:Array<{elementId:string;elementVersion?:number;placeId:string;name:string;country:string|null;regionIds:string[];version:number|null}>;heads:Array<{kind:string;id:string;name:string;version:number;updatedAt:string}>}
export const listColumns=['code','version','type','place','duration','cost','text','usages','status','settings','operations','updated'] as const;
export type ListColumn=typeof listColumns[number];
export const listColumnLabels:Record<ListColumn,string>={code:'코드',version:'버전',type:'유형',place:'기본 위치',duration:'기본 시간',cost:'비용 규칙',text:'고객 기본문구',usages:'사용처',status:'사용 상태',settings:'값 설정 상태',operations:'운영조건',updated:'수정일'};
export const elementListStateSchema=z.object({detailKey:z.string().optional(),tab:z.enum(['SOURCES','USES']).default('SOURCES'),search:z.string().max(500).default(''),type:z.string().default(''),status:z.string().default(''),review:z.string().default(''),composition:z.string().default(''),place:z.string().default(''),country:z.string().default(''),region:z.string().default(''),field:z.enum(['duration','distance','fuelCost','capacity']).default('duration'),mode:z.string().default(''),valueState:z.string().default(''),min:z.string().default(''),max:z.string().default(''),costUnit:z.string().default(''),condition:z.string().default(''),weekday:z.string().default(''),usage:z.string().default(''),owner:z.string().default(''),difference:z.string().default(''),override:z.string().default(''),sort:z.enum(['name','code','duration','usage','version','updated']).default('name'),descending:z.boolean().default(false),page:z.number().int().min(1).default(1),size:z.union([z.literal(20),z.literal(50),z.literal(100)]).default(20),columns:z.array(z.enum(listColumns)).default(['type','place','duration','cost','text','usages','status','settings']),scroll:z.number().nonnegative().default(0)});
export type ElementListState=z.infer<typeof elementListStateSchema>;
export const elementListSelectionSchema=z.array(z.object({id:z.string().min(1).max(191),version:z.number().int().positive()})).max(200);
export const initialElementList=()=>elementListStateSchema.parse({});
export function elementOverview(content:ElementWorkspaceRow['content']){
 const parsed=catalogElementDefinitionSchema.safeParse(content.elementDefinition),def=parsed.success?parsed.data:null,fields=def?.fields??(content.elementDefinition?.fields&&typeof content.elementDefinition.fields==='object'&&!Array.isArray(content.elementDefinition.fields)?content.elementDefinition.fields:{}),evaluate=createElementQuantityEvaluator(fields),duration=evaluate('duration');
 const q=fields.duration as {mode?:string;amount?:number;unit?:string}|undefined;
 const fixedMinutes=q?.mode==='FIXED'&&(duration.state==='VALUE'||duration.state==='ZERO')?q.amount!*(q.unit==='HOUR'?60:1):null;
 const modeLabel:Record<string,string>={FIXED:'고정값',REFERENCE:'다른 데이터 참조',FORMULA:'계산식',UNSET:'미설정',NONE:'해당 없음',DEFERRED:'배치 후 결정'};
 const label=(key:string)=>{const value=evaluate(key),mode=String((fields[key] as {mode?:string})?.mode??'UNSET');return {mode,state:value.state,text:value.amount!==null&&mode==='FIXED'?`${value.amount} ${CATALOG_UNITS[value.unit as keyof typeof CATALOG_UNITS]?.label??value.unit??''}`:mode==='FORMULA'?'계산식 · 배치에서 계산':mode==='REFERENCE'?'참조 규칙 · 배치에서 결정':VALUE_STATE_LABEL[value.state],modeLabel:modeLabel[mode]??mode};};
 const ops=fields.operations as {mode?:string;schedule?:{weekdays?:number[]};costs?:Array<{handling:string;billing:string;quantity?:{unit?:string}}> }|undefined;
 const costLabel:Record<string,string>={NONE:'원가 없음',DEFERRED:'배치 후 결정',ITEMIZED:'항목별 원가',FORMULA:'계산식 규칙',REFERENCE:'단가 참조 규칙'};
 const units=[...(ops?.costs??[]).filter(c=>c.handling==='OWN').flatMap(c=>[c.billing,...(c.quantity?.unit?[c.quantity.unit]:[])]),...((fields.fuelCost as {unit?:string})?.unit?[(fields.fuelCost as {unit:string}).unit]:[])];
 const cost=fields.costMode==='ITEMIZED'?`항목별 ${(ops?.costs??[]).length}개 · 조건별 계산`:costLabel[String(fields.costMode)]??'미설정';
 const position=fields.startLocation as {mode?:string;id?:string}|undefined;
 return {def,fields,label,fixedMinutes,cost,units,ops,placeMode:position?.mode??(content.defaultPlaceId?'FIXED':'UNSET'),placeId:position?.mode==='FIXED'?position.id:content.defaultPlaceId};
}
export function elementListLookups(context:ElementListContext){
 const usages=new Map<string,ElementUsageRow[]>(),owners=new Map<string,Set<string>>();
 for(const use of context.usages){
  if(!usages.has(use.elementId))usages.set(use.elementId,[]);
  if(!owners.has(use.elementId))owners.set(use.elementId,new Set());
  usages.get(use.elementId)!.push(use);
  owners.get(use.elementId)!.add(`${use.ownerKind}:${use.ownerId}`);
 }
 return {
  usages,
  usageCount:(id:string)=>owners.get(id)?.size??0,
  locations:new Map(context.locations.map(l=>[JSON.stringify([l.elementId,l.elementVersion]),l])),
  valueStates:new Map(context.valueStates?.map(v=>[JSON.stringify([v.elementId,v.version]),v.rows])),
  heads:new Map(context.heads.map(h=>[`${h.kind}:${h.id}`,h])),
 };
}
type ListLookups=ReturnType<typeof elementListLookups>;
type Overview=ReturnType<typeof elementOverview>;
function matchesElement(row:ElementWorkspaceRow,view:Overview,state:ElementListState,query:string,index:ListLookups){
 const key=JSON.stringify([row.id,row.currentVersionNumber]);
 const location=index.locations.get(key)??index.locations.get(JSON.stringify([row.id,undefined]));
 const value=state.mode||state.valueState?view.label(state.field):undefined;
 const confirmed=state.valueState?index.valueStates.get(key)?.find(v=>v.key===state.field):undefined;
 return (!query||[row.id,row.code,row.content.name,row.content.customerText].join(' ').toLocaleLowerCase().includes(query))&&(!state.type||view.def?.type===state.type)&&(!state.status||row.usageStatus===state.status)&&(!state.review||row.classification===state.review)&&(!state.composition||row.composition===state.composition)&&(!state.place||(state.place==='DEFERRED'?view.placeMode==='DEFERRED':state.place==='UNSET'?view.placeMode==='UNSET':view.placeId===state.place))&&(!state.country||location?.country===state.country)&&(!state.region||location?.regionIds.includes(state.region))&&(!state.mode||value?.mode===state.mode)&&(!state.valueState||(confirmed?.state??value?.state)===state.valueState)&&(!state.min||view.fixedMinutes!==null&&Number.isFinite(Number(state.min))&&view.fixedMinutes>=Number(state.min))&&(!state.max||view.fixedMinutes!==null&&Number.isFinite(Number(state.max))&&view.fixedMinutes<=Number(state.max))&&(!state.costUnit||view.units.includes(state.costUnit))&&(!state.condition||(state.condition==='NONE'?!view.ops:state.condition==='RESERVATION'?view.fields.reservationRequired==='YES':view.ops?.mode===state.condition))&&(!state.weekday||view.ops?.schedule?.weekdays?.includes(Number(state.weekday)))&&(!state.usage||(state.usage==='NONE'?index.usageCount(row.id)===0:index.usageCount(row.id)>0))&&(!state.owner||index.usages.get(row.id)?.some(u=>u.ownerId===state.owner));
}
function compareListValue(a:unknown,b:unknown,descending:boolean){
 if(a==null&&b!=null)return 1;
 if(a!=null&&b==null)return -1;
 const cmp=typeof a==='number'&&typeof b==='number'?a-b:String(a??'').localeCompare(String(b??''),'ko',{numeric:true});
 return descending?-cmp:cmp;
}
export function filterElementList(rows:ElementWorkspaceRow[],context:ElementListContext,state:ElementListState,index=elementListLookups(context)){
 const query=state.search.trim().toLocaleLowerCase();
 return rows.flatMap(row=>{
  const view=elementOverview(row.content);
  if(!matchesElement(row,view,state,query,index))return [];
  const value=state.sort==='duration'?view.fixedMinutes:state.sort==='version'?row.currentVersionNumber:state.sort==='usage'?index.usageCount(row.id):state.sort==='updated'?index.heads.get(`ELEMENT:${row.id}`)?.updatedAt:state.sort==='code'?row.code:row.content.name;
  return [{row,value}];
 }).sort((a,b)=>compareListValue(a.value,b.value,state.descending)||a.row.id.localeCompare(b.row.id)).map(({row})=>row);
}
export function filterElementUses(rows:ElementWorkspaceRow[],context:ElementListContext,state:ElementListState,index=elementListLookups(context)){
 const sources=new Map(rows.map(r=>[r.id,r]));
 const query=state.search.trim().toLocaleLowerCase(),filter={...state,owner:'',usage:''};
 const views=new Map<string,Overview>();
 return context.usages.flatMap(use=>{
  const source=sources.get(use.elementId);
  if(!source||state.owner&&use.ownerId!==state.owner||state.difference&&(state.difference==='YES')!==use.differentVersion||state.override&&(state.override==='YES')!==use.hasOverride||state.usage&&state.usage!=='USED')return [];
  // Use the pinned definition for the path, including when the source has since changed.
  const key=JSON.stringify([use.elementId,use.version]);
  let view=views.get(key);
  if(!view){view=elementOverview(use.content);views.set(key,view);}
  if(!matchesElement({...source,content:use.content,currentVersionNumber:use.version},view,filter,query,index))return [];
  const value=state.sort==='version'?use.version:state.sort==='duration'?view.fixedMinutes:state.sort==='usage'?index.usageCount(use.elementId):state.sort==='updated'?index.heads.get(`${use.ownerKind}:${use.ownerId}`)?.updatedAt:state.sort==='code'?source.code:use.content.name;
  return [{use,value}];
 }).sort((a,b)=>compareListValue(a.value,b.value,state.descending)||a.use.ownerName.localeCompare(b.use.ownerName,'ko')||a.use.key.localeCompare(b.use.key)).map(({use})=>use);
}
