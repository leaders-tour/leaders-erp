import {z} from 'zod';
import {catalogElementDefinitionSchema,createElementQuantityEvaluator,VALUE_STATE_LABEL,CATALOG_UNITS} from '@tour/validation';
import type {ElementWorkspaceRow} from './element-workspace';
export interface ElementUsageRow {key:string;ownerKind:string;ownerId:string;ownerName:string;ownerVersion:number;parentKind:string;parentId:string;parentVersion:number;placementId:string;path:string[];pathLabels:string[];elementId:string;version:number;latestVersion:number|null;differentVersion:boolean;hasOverride:boolean;fields:Array<{key:string;hasOverride:boolean;value:unknown;state:string;adoptedVersion:number|null}>;content:ElementWorkspaceRow['content']}
export interface ElementListContext {scope:string;valueStates?:Array<{elementId:string;version:number;rows:Array<{key:string;state:string;amount:number|null;unit:string|null;message:string}>}>;unresolvedOwners?:Array<{kind:string;id:string;name:string}>;usages:ElementUsageRow[];locations:Array<{elementId:string;elementVersion?:number;placeId:string;name:string;country:string|null;regionIds:string[];version:number|null}>;heads:Array<{kind:string;id:string;name:string;version:number;updatedAt:string}>}
export const listColumns=['type','place','duration','cost','text','usages','status','settings','operations','updated'] as const;
export type ListColumn=typeof listColumns[number];
export const listColumnLabels:Record<ListColumn,string>={type:'유형',place:'기본 위치',duration:'기본 시간',cost:'비용 규칙',text:'고객 기본문구',usages:'사용처',status:'사용 상태',settings:'값 설정 상태',operations:'운영조건',updated:'수정일'};
export const elementListStateSchema=z.object({tab:z.enum(['SOURCES','USES']).default('SOURCES'),search:z.string().max(500).default(''),type:z.string().default(''),status:z.string().default(''),review:z.string().default(''),composition:z.string().default(''),place:z.string().default(''),country:z.string().default(''),region:z.string().default(''),field:z.enum(['duration','distance','fuelCost','capacity']).default('duration'),mode:z.string().default(''),valueState:z.string().default(''),min:z.string().default(''),max:z.string().default(''),costUnit:z.string().default(''),condition:z.string().default(''),weekday:z.string().default(''),usage:z.string().default(''),owner:z.string().default(''),difference:z.string().default(''),override:z.string().default(''),sort:z.enum(['name','code','duration','usage','version','updated']).default('name'),descending:z.boolean().default(false),page:z.number().int().min(1).default(1),size:z.union([z.literal(20),z.literal(50),z.literal(100)]).default(20),columns:z.array(z.enum(listColumns)).default(['type','place','duration','cost','text','usages','status','settings']),scroll:z.number().nonnegative().default(0)});
export type ElementListState=z.infer<typeof elementListStateSchema>;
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
export function filterElementList(rows:ElementWorkspaceRow[],context:ElementListContext,state:ElementListState){
 const query=state.search.trim().toLocaleLowerCase();
 return rows.filter(row=>{
  const view=elementOverview(row.content),value=view.label(state.field),location=context.locations.find(l=>l.elementId===row.id&&(l.elementVersion===undefined||l.elementVersion===row.currentVersionNumber)),uses=context.usages.filter(u=>u.elementId===row.id);
  const confirmed=context.valueStates?.find(v=>v.elementId===row.id&&v.version===row.currentVersionNumber)?.rows.find(v=>v.key===state.field);
  const count=new Set(uses.map(u=>`${u.ownerKind}:${u.ownerId}`)).size;
  return (!query||[row.id,row.code,row.content.name,row.content.customerText].join(' ').toLocaleLowerCase().includes(query))&&(!state.type||view.def?.type===state.type)&&(!state.status||row.usageStatus===state.status)&&(!state.review||row.classification===state.review)&&(!state.composition||row.composition===state.composition)&&(!state.place||(state.place==='DEFERRED'?view.placeMode==='DEFERRED':state.place==='UNSET'?view.placeMode==='UNSET':view.placeId===state.place))&&(!state.country||location?.country===state.country)&&(!state.region||location?.regionIds.includes(state.region))&&(!state.mode||value.mode===state.mode)&&(!state.valueState||(confirmed?.state??value.state)===state.valueState)&&(!state.min||view.fixedMinutes!==null&&Number.isFinite(Number(state.min))&&view.fixedMinutes>=Number(state.min))&&(!state.max||view.fixedMinutes!==null&&Number.isFinite(Number(state.max))&&view.fixedMinutes<=Number(state.max))&&(!state.costUnit||view.units.includes(state.costUnit))&&(!state.condition||(state.condition==='NONE'?!view.ops:state.condition==='RESERVATION'?view.fields.reservationRequired==='YES':view.ops?.mode===state.condition))&&(!state.weekday||view.ops?.schedule?.weekdays?.includes(Number(state.weekday)))&&(!state.usage||(state.usage==='NONE'?count===0:count>0))&&(!state.owner||uses.some(u=>u.ownerId===state.owner));
 }).sort((a,b)=>{
  const val=(r:ElementWorkspaceRow)=>state.sort==='duration'?elementOverview(r.content).fixedMinutes:state.sort==='version'?r.currentVersionNumber:state.sort==='usage'?new Set(context.usages.filter(u=>u.elementId===r.id).map(u=>`${u.ownerKind}:${u.ownerId}`)).size:state.sort==='updated'?context.heads.find(h=>h.kind==='ELEMENT'&&h.id===r.id)?.updatedAt:state.sort==='code'?r.code:r.content.name;
  const av=val(a),bv=val(b);if(av==null&&bv!=null)return 1;if(av!=null&&bv==null)return -1;
  const cmp=typeof av==='number'&&typeof bv==='number'?av-bv:String(av??'').localeCompare(String(bv??''),'ko',{numeric:true});return (state.descending?-cmp:cmp)||a.id.localeCompare(b.id);
 });
}
export function filterElementUses(rows:ElementWorkspaceRow[],context:ElementListContext,state:ElementListState){
 const sources=new Map(rows.map(r=>[r.id,r]));
 return context.usages.filter(use=>{
  const source=sources.get(use.elementId);if(!source)return false;
  // Type/value/text filters in this tab inspect the pinned use content, not today's source.
  const pseudo={...source,content:use.content,currentVersionNumber:use.version};
  return filterElementList([pseudo],context,{...state,owner:'',usage:''}).length>0&&(!state.owner||use.ownerId===state.owner)&&(!state.difference||(state.difference==='YES')===use.differentVersion)&&(!state.override||(state.override==='YES')===use.hasOverride)&&(!state.usage||state.usage==='USED');
 }).sort((a,b)=>{
  const val=(u:ElementUsageRow)=>state.sort==='version'?u.version:state.sort==='duration'?elementOverview(u.content).fixedMinutes:state.sort==='usage'?new Set(context.usages.filter(v=>v.elementId===u.elementId).map(v=>`${v.ownerKind}:${v.ownerId}`)).size:state.sort==='updated'?context.heads.find(h=>h.kind===u.ownerKind&&h.id===u.ownerId)?.updatedAt:state.sort==='code'?sources.get(u.elementId)?.code:u.content.name;
  const av=val(a),bv=val(b);if(av==null&&bv!=null)return 1;if(av!=null&&bv==null)return -1;
  const compared=typeof av==='number'&&typeof bv==='number'?av-bv:String(av??'').localeCompare(String(bv??''),'ko',{numeric:true});return (state.descending?-compared:compared)||a.ownerName.localeCompare(b.ownerName,'ko')||a.key.localeCompare(b.key);
 });
}
