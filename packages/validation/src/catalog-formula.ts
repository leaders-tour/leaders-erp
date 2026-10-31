import {z} from 'zod';
import {CATALOG_UNITS,convertCatalogUnit} from './catalog-units';
import type {ReferenceValue} from './catalog-value';
const id=z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,39}$/);
const unit=z.string().refine(v=>Object.hasOwn(CATALOG_UNITS,v),'등록된 단위를 선택해주세요.');
export const FORMULA_FIELD_LABELS:Record<string,string>={duration:'예상 소요시간',distance:'예상 거리',vehicleCount:'차량 수',fuelEfficiency:'연비',fuelUnitPrice:'유류 단가',fuelCost:'유류비',capacity:'동시 참여 정원',sessionDuration:'회차 소요시간',experienceAmount:'체험량',roomCapacity:'객실 수용인원',nights:'과금 박수',rooms:'객실 수',guests:'투숙 인원',delayThreshold:'초과 확인 기준',departureDay:'출발 상대 일차',arrivalDay:'도착 상대 일차',stayStartDay:'이용 시작 일차',stayEndDay:'이용 종료 일차'};
export const formulaBindingSchema=z.discriminatedUnion('mode',[
 z.object({mode:z.literal('FIXED'),amount:z.number().finite().nullable()}).strict(),
 z.object({mode:z.literal('REFERENCE'),target:z.enum(['ELEMENT_FIELD','PARTICIPANT_COUNT']),fieldKey:z.string().max(40).optional()}).strict()
]);
export const formulaTokenSchema=z.union([z.object({variable:id}).strict(),z.enum(['+','-','*','/','(',')'])]);
export type FormulaToken=z.infer<typeof formulaTokenSchema>;
export const formulaDefinitionSchema=z.object({
 schemaVersion:z.literal(1),tokens:z.array(formulaTokenSchema).max(128),
 variables:z.array(z.object({id,label:z.string().trim().min(1).max(80),unit,min:z.number().finite().optional(),max:z.number().finite().optional(),integer:z.boolean(),source:formulaBindingSchema}).strict()).max(24),
 outputUnit:unit,scope:z.enum(['OCCURRENCE','SAME_CONDITION_VEHICLES','PER_PERSON','PER_ROOM']),missing:z.literal('WAIT'),
 condition:z.object({variableId:id,operator:z.enum(['GT','GTE','LT','LTE','EQ','NE']),amount:z.number().finite(),unit,otherwise:z.object({amount:z.number().finite(),unit}).strict()}).strict().nullable(),
 policy:z.object({id:z.string().min(1).max(100),version:z.number().int().positive(),rounding:z.enum(['NONE','HALF_UP','FLOOR','CEIL']),increment:z.number().finite().positive().max(1000000)}).strict(),
 exchange:z.object({id:z.string().min(1).max(100),version:z.number().int().positive(),from:z.enum(['MNT','USD','KRW']),to:z.enum(['MNT','USD','KRW']),rate:z.number().finite().positive(),asOf:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),source:z.string().trim().min(1).max(300)}).strict().nullable(),
}).strict();
export const formulaRuleSchema=z.object({ruleId:z.string().min(1).max(100),version:z.number().int().positive(),definition:formulaDefinitionSchema.optional()}).strict();
export type FormulaRule=z.infer<typeof formulaRuleSchema>;
export type FormulaDefinition=z.infer<typeof formulaDefinitionSchema>;
export type FormulaVariable=FormulaDefinition['variables'][number];
export type FormulaBinding=z.infer<typeof formulaBindingSchema>;
export type FormulaReference=(binding:Extract<FormulaBinding,{mode:'REFERENCE'}>)=>ReferenceValue;
export interface FormulaSample {amount:number|null;unit:string;origin:string}
export interface FormulaResult {state:'VALUE'|'ZERO'|'REFERENCE_CONFIGURED'|'UNINTEGRATED'|'MISSING_DATA'|'CALCULATION_ERROR';amount:number|null;unit:string|null;message:string;issues:string[];steps:Array<{expression:string;amount:number;unit:string}>;inputs:Array<{id:string;label:string;state:string;amount:number|null;unit:string;origin:string}>;policy:string;calculatedAt?:string}
type Dimension=Record<string,number>;
type Node={variable:string}|{operator:string;left:Node;right:Node};
const countUnits=new Set(['PERSON','VEHICLE','ROOM','NIGHT','COUNT']);
function dimension(name:string):Dimension{
 const special:Record<string,Dimension>={COUNT_PER_PERSON:{COUNT:1,PERSON:-1},KM:{distance:1},M:{distance:1},MIN:{time:1},HOUR:{time:1},L:{fuel:1},KM_PER_L:{distance:1,fuel:-1},L_PER_100KM:{fuel:1,distance:-1},MNT_PER_L:{MNT:1,fuel:-1},USD_PER_L:{USD:1,fuel:-1},MNT:{MNT:1},USD:{USD:1},KRW:{KRW:1},ONE:{}};
 return special[name]??{[name]:1};
}
function same(a:Dimension,b:Dimension){return JSON.stringify(Object.entries(a).filter(([,n])=>n).sort())===JSON.stringify(Object.entries(b).filter(([,n])=>n).sort());}
function combine(a:Dimension,b:Dimension,sign:number){const result={...a};for(const [key,value]of Object.entries(b))result[key]=(result[key]??0)+value*sign;return Object.fromEntries(Object.entries(result).filter(([,n])=>n));}
function label(d:Dimension){const known=['L','MNT','USD','KRW','MIN','M','VEHICLE','PERSON','ROOM','NIGHT','COUNT','ONE'].find(u=>same(d,dimension(u)));return known??Object.entries(d).map(([k,n])=>`${k}^${n}`).join('·');}
function parse(tokens:FormulaToken[]):Node{
 let cursor=0;
 function primary():Node{const token=tokens[cursor++];if(token==='('){const node=expression(0);if(tokens[cursor++]!==')')throw Error(`${cursor}번 위치: 닫는 괄호가 필요합니다.`);return node;}if(token&&typeof token==='object')return token;throw Error(`${cursor}번 위치: 변수를 선택해주세요.`);}
 function expression(min:number):Node{let left=primary();while(cursor<tokens.length){const op=tokens[cursor];const priority=op==='+'||op==='-'?1:op==='*'||op==='/'?2:0;if(!priority||priority<min)break;cursor++;left={operator:op as string,left,right:expression(priority+1)};}return left;}
 if(!tokens.length)throw Error('수식에 변수를 추가해주세요.');const result=expression(0);if(cursor!==tokens.length)throw Error(`${cursor+1}번 위치: 연산자 또는 괄호를 확인해주세요.`);return result;
}
function nodeDimension(node:Node,variables:Map<string,FormulaVariable>):Dimension{
 if('variable'in node){const variable=variables.get(node.variable);if(!variable)throw Error(`변수 ${node.variable}: 연결 정의가 없습니다.`);return dimension(variable.unit);}
 const a=nodeDimension(node.left,variables),b=nodeDimension(node.right,variables);
 if(node.operator==='+'||node.operator==='-'){if(!same(a,b))throw Error('더하기·빼기의 단위가 호환되지 않습니다.');return a;}
 // Count multipliers apply to the explicitly declared occurrence scope, not a new physical dimension.
 const count=(d:Dimension)=>Object.entries(d).length===1&&Object.values(d)[0]===1&&countUnits.has(Object.keys(d)[0]!);
 const ratio=(d:Dimension)=>Object.entries(d).some(([key,power])=>countUnits.has(key)&&power<0);if(count(a)&&ratio(b)||count(b)&&ratio(a))return combine(a,b,node.operator==='/'?-1:1);
 if(count(a)&&count(b)&&!same(a,b))throw Error('서로 다른 개수 단위끼리 곱하거나 나눌 수 없습니다.');
 if(count(b))return node.operator==='/'&&count(a)?{}:a;
 if(count(a)&&node.operator==='*')return b;
 return combine(a,b,node.operator==='/'?-1:1);
}
function checked(raw:unknown){const parsed=formulaDefinitionSchema.safeParse(raw);if(!parsed.success)throw Error('변수·단위·출력·정책 정의를 확인해주세요.');const d=parsed.data,variables=new Map(d.variables.map(v=>[v.id,v]));
 if(variables.size!==d.variables.length)throw Error('변수 식별자가 중복되었습니다.');
 for(const variable of d.variables){if(variable.min!==undefined&&variable.max!==undefined&&variable.min>variable.max)throw Error(`${variable.id}: 최소값이 최대값보다 큽니다.`);if(variable.source.mode==='REFERENCE'){if(variable.source.target==='ELEMENT_FIELD'&&!Object.hasOwn(FORMULA_FIELD_LABELS,variable.source.fieldKey??''))throw Error(`${variable.id}: 참조 항목을 선택해주세요.`);if(variable.source.target==='PARTICIPANT_COUNT'&&variable.unit!=='PERSON')throw Error(`${variable.id}: 참여 인원의 기대 단위는 명이어야 합니다.`);if(variable.source.target==='PARTICIPANT_COUNT'&&variable.source.fieldKey!==undefined)throw Error(`${variable.id}: 참여 인원 참조에 다른 필드를 함께 둘 수 없습니다.`);}if(variable.source.mode==='FIXED'&&variable.source.amount!==null)range(variable,variable.source.amount);}
 const ast=parse(d.tokens),output=nodeDimension(ast,variables);
 if(d.exchange){const x=d.exchange;if(x.from===x.to||(!Number.isFinite(Date.parse(x.asOf))||new Date(x.asOf).toISOString().slice(0,10)!==x.asOf))throw Error('환율의 통화·기준일을 확인해주세요.');if(!same(output,dimension(x.from))||d.outputUnit!==x.to)throw Error('환율의 원통화·결과 통화가 수식과 다릅니다.');}
 else if(!same(output,dimension(d.outputUnit)))throw Error('수식과 결과 단위가 호환되지 않습니다. 연비·통화·계산 구조를 확인해주세요.');
 if(d.condition){const c=d.condition,v=variables.get(c.variableId);if(!v)throw Error(`조건 변수 ${c.variableId}가 없습니다.`);convertCatalogUnit(c.amount,c.unit,v.unit);convertCatalogUnit(c.otherwise.amount,c.otherwise.unit,d.outputUnit);}
 if(d.scope==='SAME_CONDITION_VEHICLES'&&!d.variables.some(v=>v.unit==='VEHICLE'&&d.tokens.some(t=>typeof t==='object'&&t.variable===v.id)))throw Error('동일 조건 차량 묶음에는 차량 수 변수가 필요합니다.');
 if(d.scope==='PER_PERSON'&&!d.variables.some(v=>v.unit==='PERSON'&&d.tokens.some(t=>typeof t==='object'&&t.variable===v.id)))throw Error('인원별 계산에는 인원 변수가 필요합니다.');
 if(d.scope==='PER_ROOM'&&!d.variables.some(v=>v.unit==='ROOM'&&d.tokens.some(t=>typeof t==='object'&&t.variable===v.id)))throw Error('객실별 계산에는 객실 수 변수가 필요합니다.');
 return {d,ast,variables};
}
function range(variable:FormulaVariable,amount:number){if(!Number.isFinite(amount)||Math.abs(amount)>1e12||amount<(variable.min??0)||variable.max!==undefined&&amount>variable.max||variable.integer&&!Number.isInteger(amount))throw Error(`${variable.id} · ${variable.label}: 허용 범위·정수 조건을 확인해주세요.`);}
export function validateFormula(raw:unknown){try{checked(raw);return [] as string[];}catch(error){return [(error as Error).message];}}
export function formulaFieldCycles(fields:Record<string,unknown>){const issues:Array<{key:string;message:string}>=[],done=new Set<string>();
 const visit=(key:string,path:string[])=>{if(path.includes(key)){issues.push({key,message:'수식 순환 참조: '+[...path,key].map(k=>FORMULA_FIELD_LABELS[k]??k).join(' → ')});return;}if(done.has(key))return;const q=fields[key] as {mode?:string;formula?:FormulaRule}|undefined;const parsed=formulaRuleSchema.safeParse(q?.formula);if(q?.mode==='FORMULA'&&parsed.success&&parsed.data.definition)for(const variable of parsed.data.definition.variables)if(variable.source.mode==='REFERENCE'&&variable.source.target==='ELEMENT_FIELD'&&variable.source.fieldKey)visit(variable.source.fieldKey,[...path,key]);done.add(key);};
 for(const key of Object.keys(fields))visit(key,[]);return issues;
}
export function evaluateFormula(raw:unknown,options:{reference?:FormulaReference;samples?:Record<string,FormulaSample>;now?:string}={}):FormulaResult{
 const empty:FormulaResult={state:'CALCULATION_ERROR',amount:null,unit:null,message:'',issues:[],steps:[],inputs:[],policy:''};
 const parsed=formulaRuleSchema.safeParse(raw);if(!parsed.success)return {...empty,message:'수식 정의의 자료형을 확인해주세요.',issues:['수식 정의의 자료형을 확인해주세요.']};if(!parsed.data.definition)return {...empty,state:'UNINTEGRATED',message:'수식 정의가 연결되지 않았습니다.'};
 const rule=parsed.data;
 let compiled:ReturnType<typeof checked>;try{compiled=checked(rule.definition);}catch(error){const message=(error as Error).message;return {...empty,message,issues:[message]};}
 const {d,ast,variables}=compiled,result={...empty,unit:d.outputUnit,policy:`${d.policy.id} v${d.policy.version} · ${d.policy.rounding} / ${d.policy.increment}`,calculatedAt:options.now??new Date().toISOString()};
 const values=new Map<string,number>();
 // Resolve only variables actually used by the expression and its condition. Unrelated test inputs never become facts.
 const conditionPass=()=>{if(!d.condition)return true;const c=d.condition,v=variables.get(c.variableId)!,raw=values.get(v.id);if(raw===undefined)return null;const a=raw/(CATALOG_UNITS[v.unit]?.factor??1),b=convertCatalogUnit(c.amount,c.unit,v.unit);return c.operator==='GT'?a>b:c.operator==='GTE'?a>=b:c.operator==='LT'?a<b:c.operator==='LTE'?a<=b:c.operator==='EQ'?a===b:a!==b;};
 const used=new Set(d.tokens.flatMap(t=>typeof t==='object'?[t.variable]:[]));if(d.condition)used.add(d.condition.variableId);
 try{for(const v of [...d.variables.filter(v=>used.has(v.id))].sort((a,b)=>Number(b.id===d.condition?.variableId)-Number(a.id===d.condition?.variableId))){
  if(d.condition&&v.id!==d.condition.variableId&&conditionPass()===false)continue;
  let amount:number|null=null,state='MISSING_DATA',origin='미정';
  const sample=options.samples?.[v.id];
  if(sample){if(!Object.hasOwn(CATALOG_UNITS,sample.unit))throw Error(`${v.id}: 시험 단위를 확인해주세요.`);amount=sample.amount===null?null:convertCatalogUnit(sample.amount,sample.unit,v.unit);state=amount===null?'MISSING_DATA':'VALUE';origin=sample.origin;}
  else if(v.source.mode==='FIXED'){amount=v.source.amount;state=amount===null?'MISSING_DATA':'VALUE';origin='규칙에 저장한 고정값';}
  else {const ref=options.reference?.(v.source);state=ref?.state??'REFERENCE_CONFIGURED';origin=ref?`${ref.message}${ref.origin.id?` · ${ref.origin.id}`:''}${ref.origin.version?` · v${ref.origin.version}`:''}${ref.origin.field?` · ${ref.origin.field}`:''}`:'유효한 참조 규칙 · 배치값 미정';if(ref?.state==='VALUE'){if(ref.amount!=null&&!ref.unit)throw Error(`${v.id}: 참조 원본의 단위가 없습니다.`);amount=ref.amount==null?null:convertCatalogUnit(ref.amount,ref.unit!,v.unit);if(amount===null)state='MISSING_DATA';}}
  if(amount!==null)range(v,amount);result.inputs.push({id:v.id,label:v.label,state:amount===0?'ZERO':state,amount,unit:v.unit,origin});if(amount!==null)values.set(v.id,amount*(CATALOG_UNITS[v.unit]?.factor??1));
 }
 const unresolved=result.inputs.filter(v=>v.amount===null);
 if(unresolved.length){const worst=unresolved.some(v=>v.state==='CALCULATION_ERROR')?'CALCULATION_ERROR':unresolved.some(v=>v.state==='UNINTEGRATED')?'UNINTEGRATED':unresolved.some(v=>v.state==='MISSING_DATA')?'MISSING_DATA':'REFERENCE_CONFIGURED';return {...result,state:worst,message:`계산 대기 · ${unresolved.map(v=>v.id+' '+v.label).join(', ')} 확인 필요`};}
 const run=(node:Node):{amount:number;dim:Dimension;expression:string}=>{
  if('variable'in node){const v=variables.get(node.variable)!;return {amount:values.get(v.id)!,dim:dimension(v.unit),expression:v.id};}
  const a=run(node.left),b=run(node.right);if(node.operator==='/'&&b.amount===0)throw Error(`0으로 나눌 수 없습니다: ${b.expression}`);
  const amount=node.operator==='+'?a.amount+b.amount:node.operator==='-'?a.amount-b.amount:node.operator==='*'?a.amount*b.amount:a.amount/b.amount;if(!Number.isFinite(amount)||Math.abs(amount)>1e18)throw Error('계산 범위를 초과했습니다.');
  const dim=nodeDimension(node,variables),expression=`(${a.expression} ${node.operator} ${b.expression})`;const display=label(dim),factor=CATALOG_UNITS[display]?.factor??1;result.steps.push({expression,amount:amount/factor,unit:display});return {amount,dim,expression};
 };
 let amount:number;
 if(d.condition){const c=d.condition,v=variables.get(c.variableId)!,a=values.get(v.id)!/(CATALOG_UNITS[v.unit]?.factor??1),b=convertCatalogUnit(c.amount,c.unit,v.unit),pass=c.operator==='GT'?a>b:c.operator==='GTE'?a>=b:c.operator==='LT'?a<b:c.operator==='LTE'?a<=b:c.operator==='EQ'?a===b:a!==b;
  result.steps.push({expression:`조건 ${v.id} ${c.operator} ${b} ${v.unit} · ${pass?'충족':'미충족'}`,amount:a,unit:v.unit});
  amount=pass?run(ast).amount/(CATALOG_UNITS[d.outputUnit]?.factor??1):convertCatalogUnit(c.otherwise.amount,c.otherwise.unit,d.outputUnit);
  // Exchange applies only to the computed branch; otherwise is already expressed in output currency.
  if(pass&&d.exchange){amount*=d.exchange.rate;result.steps.push({expression:`환율 ${d.exchange.id} v${d.exchange.version} · ${d.exchange.asOf} · ${d.exchange.source}`,amount,unit:d.outputUnit});}
 }else{amount=run(ast).amount/(CATALOG_UNITS[d.outputUnit]?.factor??1);if(d.exchange){amount*=d.exchange.rate;result.steps.push({expression:`환율 ${d.exchange.id} v${d.exchange.version} · ${d.exchange.asOf} · ${d.exchange.source}`,amount,unit:d.outputUnit});}}
 if(d.policy.rounding!=='NONE'){const rawScaled=amount/d.policy.increment,nearest=Math.round(rawScaled),scaled=Math.abs(rawScaled-nearest)<=Number.EPSILON*16*Math.max(1,Math.abs(rawScaled))?nearest:rawScaled;amount=(d.policy.rounding==='HALF_UP'?Math.sign(scaled)*Math.floor(Math.abs(scaled)+0.5+Number.EPSILON*Math.abs(scaled)):d.policy.rounding==='FLOOR'?Math.floor(scaled):Math.ceil(scaled))*d.policy.increment;result.steps.push({expression:`최종 반올림 · ${result.policy}`,amount,unit:d.outputUnit});}
 if(!Number.isFinite(amount)||Math.abs(amount)>1e18)throw Error('최종 계산 범위를 초과했습니다.');return {...result,state:amount===0?'ZERO':'VALUE',amount,message:'현재 규칙과 시험 문맥의 계산입니다. 실제 예약·배정을 확정하지 않습니다.'};
 }catch(error){const message=(error as Error).message;return {...result,state:'CALCULATION_ERROR',amount:null,message,issues:[message]};}
}
export function newFormulaRule(outputUnit:string):FormulaRule{return {ruleId:'draft-formula',version:1,definition:{schemaVersion:1,tokens:[],variables:[],outputUnit,scope:'OCCURRENCE',missing:'WAIT',condition:null,policy:{id:'draft-rounding',version:1,rounding:'NONE',increment:1},exchange:null}};}
export function fuelFormulaExample():FormulaRule{return {ruleId:'fuel-cost-example',version:1,definition:{schemaVersion:1,tokens:['(',{variable:'D'},'/',{variable:'E'},')','*',{variable:'P'},'*',{variable:'N'}],variables:[['D','거리','KM','distance'],['E','연비','KM_PER_L','fuelEfficiency'],['P','유류단가','MNT_PER_L','fuelUnitPrice'],['N','동일 조건 차량 수','VEHICLE','vehicleCount']].map(([key,name,u,fieldKey])=>({id:key!,label:name!,unit:u!,integer:key==='N',min:key==='E'?0:0,source:{mode:'REFERENCE',target:'ELEMENT_FIELD',fieldKey}})),outputUnit:'MNT',scope:'SAME_CONDITION_VEHICLES',missing:'WAIT',condition:null,policy:{id:'fuel-example-rounding',version:1,rounding:'HALF_UP',increment:1},exchange:null}};}
/** Increment only changed rule/policy snapshots; parent content versions remain immutable. */
export function versionFormulaRule(before:FormulaRule|undefined,after:FormulaRule):FormulaRule{
 const next=structuredClone(after);if(!next.definition)return next;
 if(before?.ruleId===next.ruleId&&before.definition){
  for(const key of ['policy','exchange'] as const){const a=before.definition[key],b=next.definition[key];if(a&&b&&a.id===b.id&&JSON.stringify(a)!==JSON.stringify(b))b.version=Math.max(b.version,a.version+1);}
  if(JSON.stringify(before.definition)!==JSON.stringify(next.definition))next.version=Math.max(next.version,before.version+1);
 }return next;
}
export function formulaVersionIssues(before:Record<string,unknown>,after:Record<string,unknown>){
 const issues:string[]=[];for(const [key,value]of Object.entries(after)){const next=formulaRuleSchema.safeParse((value as {formula?:unknown}|null)?.formula),old=formulaRuleSchema.safeParse((before[key] as {formula?:unknown}|null)?.formula);if(!next.success||!old.success||!next.data.definition||!old.data.definition)continue;
  if(next.data.ruleId===old.data.ruleId&&JSON.stringify(next.data.definition)!==JSON.stringify(old.data.definition)&&next.data.version<=old.data.version)issues.push(`${key}: 규칙을 바꾸면 새 수식 버전이 필요합니다.`);
  for(const policy of ['policy','exchange'] as const){const a=old.data.definition[policy],b=next.data.definition[policy];if(a&&b&&a.id===b.id&&JSON.stringify(a)!==JSON.stringify(b)&&b.version<=a.version)issues.push(`${key}: ${policy} 변경에는 새 정책 버전이 필요합니다.`);}
 }return issues;
}
