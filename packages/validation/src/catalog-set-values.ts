import {z} from 'zod';
import {createElementQuantityEvaluator} from './catalog-element-analysis';
import {convertCatalogUnit} from './catalog-units';
const quantity=z.number().finite().min(0).max(1e12).nullable();
const key=z.string().trim().min(1).max(80);
export const catalogSetApplicationSchema=z.object({
 duration:z.number().finite().min(0).max(10080).nullable().optional(),
 resetFields:z.array(z.enum(['duration','startPlace','endPlace','cost','participants'])).max(5).optional(),
 startPlace:z.object({kind:z.literal('PLACE'),entityId:z.string().min(1).max(191),version:z.number().int().positive()}).strict().nullable().optional(),
 endPlace:z.object({kind:z.literal('PLACE'),entityId:z.string().min(1).max(191),version:z.number().int().positive()}).strict().nullable().optional(),
 cost:z.object({amount:quantity,currency:z.string().regex(/^[A-Z]{3}$/)}).strict().nullable().optional(),
 participants:z.discriminatedUnion('kind',[z.object({kind:z.literal('ALL')}).strict(),z.object({kind:z.literal('COUNT'),count:z.number().int().min(0).max(100000)}).strict(),z.object({kind:z.literal('PARAMETER'),key}).strict()]).nullable().optional(),
 parallelKey:key.optional(),executionKey:key.optional(),sharedCostKey:key.optional(),hidden:z.boolean().optional(),excluded:z.boolean().optional(),
}).strict();
export type CatalogSetApplication=z.infer<typeof catalogSetApplicationSchema>;
export interface SetCalculationNode {path:string[];entityId?:string;version?:number;content:Record<string,unknown>;fields?:Array<{fieldKey:string;value:unknown}>;}
export interface SetCalculation {minutes:number|null;elapsed:number|null;costs:Record<string,number>;costComplete:boolean;leaves:number;hidden:number;issues:string[];}
const own=(v:object,k:string)=>Object.hasOwn(v,k);
export function setSourceMinutes(node:SetCalculationNode):number|null{
 const f=node.fields?.find(f=>f.fieldKey==='DURATION');if(f)return numeric(f.value);
 const definition=node.content.elementDefinition as {fields?:Record<string,unknown>}|undefined;
 if(!definition?.fields)return null;const result=createElementQuantityEvaluator(definition.fields)('duration');if(!['VALUE','ZERO'].includes(result.state)||result.amount===null||!result.unit)return null;try{return convertCatalogUnit(result.amount,result.unit,'MIN');}catch{return null;}
}
function numeric(v:unknown):number|null{if(typeof v==='number'&&Number.isFinite(v)&&v>=0)return v;if(v&&typeof v==='object'){const q=v as {mode?:string;unit?:string;amount?:unknown};if(q.mode==='FIXED'&&(q.unit==='MIN'||q.unit==='HOUR')&&typeof q.amount==='number'&&Number.isFinite(q.amount)&&q.amount>=0)return convertCatalogUnit(q.amount,q.unit,'MIN');}return null;}
export const setPathKey=(path:string[])=>JSON.stringify(path);
// All paths refer to occurrences in one pinned parent tree. Repeated sources stay distinct.
export function calculateSet(nodes:SetCalculationNode[],applications:Record<string,CatalogSetApplication>={}):SetCalculation{
 const issues:string[]=[],costs:Record<string,number>={},charged=new Map<string,string>(),executed=new Map<string,number|null>();let leaves=0,hidden=0,costComplete=true;
 const equal=(a:string[],b:string[])=>setPathKey(a)===setPathKey(b);
 function visit(node:SetCalculationNode,inheritedHidden=false):{minutes:number|null;elapsed:number|null}{
  const app=applications[setPathKey(node.path)]??{};
  if(app.excluded)return {minutes:0,elapsed:0};
  const children=nodes.filter(n=>n.path.length===node.path.length+1&&equal(n.path.slice(0,-1),node.path));
  const isHidden=inheritedHidden||!!app.hidden;
  const isSet=node.content.composition==='SET';
  const totals=children.map(c=>({node:c,value:visit(c,isHidden)}));
  let minutes:number|null=isSet?sum(totals.map(t=>t.value.minutes)):setSourceMinutes(app.resetFields?.includes('duration')?{...node,fields:[]}:node);
  if(own(app,'duration'))minutes=app.duration??null;
  if(!isSet){leaves++;if(isHidden)hidden++;}
  const groups=new Map<string,number|null>();
  for(const t of totals){const a=applications[setPathKey(t.node.path)]??{},k=a.parallelKey?'parallel:'+a.parallelKey:setPathKey(t.node.path);const before=groups.get(k);groups.set(k,before===null||t.value.elapsed===null?null:Math.max(before??0,t.value.elapsed));}
  let elapsed=own(app,'duration')?minutes:isSet?sum([...groups.values()]):minutes;
  if(app.executionKey&&!app.excluded){if(executed.has(app.executionKey)){const prior=executed.get(app.executionKey);if(prior!==minutes){issues.push('동일 실행의 시간이 서로 다릅니다: '+app.executionKey);elapsed=null;}else elapsed=0;}else executed.set(app.executionKey,minutes);}
  // Sets use their children once. Package prices are deliberately not added to child costs.
  if(own(app,'cost')&&isSet){issues.push('세트 패키지 원가는 하위 비용과 함께 합산하지 않습니다.');costComplete=false;}
  if(!isSet){const field=node.fields?.find(f=>f.fieldKey==='COST');const raw=own(app,'cost')?app.cost:field?.value;const parsed=z.object({amount:quantity,currency:z.string().regex(/^[A-Z]{3}$/)}).safeParse(raw);
   if(!parsed.success||parsed.data.amount===null){costComplete=false;}
   else{const cost=parsed.data,signature=JSON.stringify(cost),k=app.sharedCostKey;
    if(k&&charged.has(k)){if(charged.get(k)!==signature){costComplete=false;issues.push('공통 비용의 통화·금액이 다릅니다: '+k);}}
    else{if(k)charged.set(k,signature);costs[cost.currency]=(costs[cost.currency]??0)+cost.amount!;}
   }
  }
  return {minutes,elapsed};
 }
 function sum(values:Array<number|null>):number|null{return values.some(v=>v===null)?null:values.reduce<number>((a,b)=>a+b!,0);}
 const roots=nodes.filter(n=>n.path.length===1),result=roots.map(node=>({node,value:visit(node)}));
 const groups=new Map<string,number|null>();for(const t of result){const a=applications[setPathKey(t.node.path)]??{},k=a.parallelKey?'parallel:'+a.parallelKey:setPathKey(t.node.path),old=groups.get(k);groups.set(k,old===null||t.value.elapsed===null?null:Math.max(old??0,t.value.elapsed));}
 const elapsed=issues.some(i=>i.startsWith('동일 실행'))?null:sum([...groups.values()]);
 return {minutes:sum(result.map(r=>r.value.minutes)),elapsed,costs,costComplete,leaves,hidden,issues};
}
// Closest source supplies defaults; the outer owning set can override a descendant occurrence.
export function setInheritedApplications(nodes:SetCalculationNode[]):Record<string,CatalogSetApplication>{
 const result:Record<string,CatalogSetApplication>={};
 for(const node of [...nodes].sort((a,b)=>b.path.length-a.path.length)){
  const def=node.content.setDefinition as {applications?:Record<string,CatalogSetApplication>}|undefined;
  for(const [key,value]of Object.entries(def?.applications??{})){try{const path=z.array(z.string()).parse(JSON.parse(key));const k=setPathKey([...node.path,...path]),scoped={...value};for(const field of ['parallelKey','executionKey','sharedCostKey']as const)if(scoped[field])scoped[field]=setPathKey(node.path)+':'+scoped[field];result[k]=mergeSetApplication(result[k]??{},scoped);}catch{/* Unknown source metadata is not fabricated. */}}
 }
 return result;
}

export function mergeSetApplication(base:CatalogSetApplication,patch:CatalogSetApplication):CatalogSetApplication{const result={...base,...patch};for(const field of patch.resetFields??[])delete result[field];return result;}
export function effectiveSetApplications(nodes:SetCalculationNode[],own:Record<string,CatalogSetApplication>){const all=setInheritedApplications(nodes);for(const [key,value]of Object.entries(own))all[key]=mergeSetApplication(all[key]??{},value);return all;}
