import {elementLocaleValue,type ElementLocaleReference,type ElementLocaleResult} from './catalog-element-locale';
import {elementCostEntryEnabled} from './catalog-element-cost-policy';
import {operationDefinitionIssues,elementOperationsSchema} from './catalog-operations';
import {catalogElementDefinitionSchema} from './catalog-element-definition';
import {ELEMENT_FIELDS,applicableElementFields,isUnintegratedElementField,type ElementField,type ElementFields} from './catalog-element-fields';
import {evaluateCatalogQuantity,type CatalogValueResult,type ReferenceValue} from './catalog-value';
export interface ElementValueContext {costFormulaConfigured?:boolean;reference?:(rule:string)=>ReferenceValue;positions?:Record<string,ElementLocaleReference>;source?:{id:string;version:number}}
export interface ElementAnalysisRow extends ElementLocaleResult {key:string;label:string;required:boolean;mode:string}
export interface ElementAnalysis {ready:boolean;issues:Array<{key:string;message:string}>;rows:ElementAnalysisRow[];requiredKeys:string[]}
const core=['startLocation','endLocation','duration','countryRule','timezoneRule','provision'];
export function requiredElementFields(type:string,action:string,fields:ElementFields){
 const extra:Record<string,string[]>={MEETING:['counterpartRole'],BOARDING:['transport'],MOVEMENT:['routeMode','distance'],MEAL:['mealStyle','mealExecution'],SIGHTSEEING:action==='GUIDED'?['guideLanguage','guideRole']:[],EXPERIENCE:['locationShape','sessionMode'],LODGING_PROCEDURE:['lodgingMode','procedureTime'],OVERNIGHT:['lodgingMode','billingBasis','nights','rooms','guests','stayBoundary','fatigueAggregation'],FREE_REST:['endMode','rejoinRequired'],WAITING:['endMode']};
 const keys=[...core,...(elementCostEntryEnabled(type)?['customerCharge','costMode']:[]),...(extra[type]??[])];
 if(type==='EXPERIENCE'&&fields.locationShape==='PATH')keys.push('routeMode','distance');
 if(fields.costMode==='FORMULA'&&type==='MOVEMENT'&&action==='VEHICLE')keys.push('fuelCost');
 if(fields.routeMode==='REGISTERED')keys.push('routeId');
 // Ticket need remains meaningful; the unavailable ticket catalog is not a readiness input.
 if(fields.sessionMode==='ROTATION'){keys.push('sessionDuration');const ops=elementOperationsSchema.safeParse(fields.operations);if(!ops.success||!ops.data.capacity)keys.push('capacity');}
 if(fields.sessionMode==='QUANTITY')keys.push('experienceAmount');
 if(type==='OVERNIGHT'&&fields.stayBoundary==='RELATIVE')keys.push('stayStartDay','stayStartClock','stayEndDay','stayEndClock');
 if(fields.lodgingMode==='FIXED')keys.push('accommodationId');
 if(fields.rejoinRequired==='YES')keys.push('rejoinLocation');
 if(fields.endMode==='CLOCK')keys.push('endClock');
 return [...new Set(keys)].filter(key=>!isUnintegratedElementField(key));
}
function ordinary(field:ElementField,value:unknown,context:ElementValueContext,fields:ElementFields):ElementLocaleResult{
 if(field.key==='countryRule'||field.key==='timezoneRule'){const locale=elementLocaleValue(field.key,fields,context.positions);if(locale)return locale;}
 const out=(state:CatalogValueResult['state'],message:string,extra:Partial<CatalogValueResult>={}):CatalogValueResult=>({state,amount:null,unit:null,message,origin:null,conversion:null,...extra});
 if(value===undefined)return out(field.kind==='external'?'UNINTEGRATED':'UNSET',field.kind==='external'?'이 기준정보는 아직 연동되지 않았습니다.':'항목을 설정해주세요.');
 if(value==='DEFERRED')return out('DEFERRED','실제 조건은 배치에서 결정합니다.');
 if(value==='UNINTEGRATED')return out('UNINTEGRATED','연결할 기준정보가 없습니다.');
 if(value==='UNKNOWN')return out('MISSING_DATA','조건이 아직 확인되지 않았습니다.');
 if(field.kind==='position'){
  const p=value as {mode?:string;id?:string};if(!p||p.mode==='UNSET')return out('UNSET','위치 방식을 설정해주세요.');
  if(p.mode==='DEFERRED')return out('DEFERRED','실제 위치는 배치에서 결정합니다.');
  if(['FIXED','REGION'].includes(p.mode??'')){
   const ref=context.positions?.[field.key];return ref?.exists?out('VALUE','고정 참조 원본을 확인했습니다.',{origin:{kind:'PINNED_CATALOG',id:ref.id,version:ref.version}}):out('MISSING_DATA','고정 참조 원본·버전을 확인할 수 없습니다.');
  }
  return out('REFERENCE_CONFIGURED','연결된 같은 참여자의 일정에서 위치를 결정하는 규칙입니다.',{origin:{kind:'PLACEMENT_RULE',field:p.mode}});
 }
 if(field.kind==='reference'){
  const ref=context.positions?.[field.key];return ref?.exists?out('VALUE','연결한 원본과 근거를 확인했습니다.',{origin:{kind:'PINNED_CATALOG',id:ref.id,version:ref.version}}):out('MISSING_DATA','선택한 참조의 근거가 없습니다.');
 }
 if(field.key==='costMode'&&value==='NONE')return out('NOT_APPLICABLE','원가 없음으로 명시했습니다. 금액 0과는 구분합니다.');
 if(field.key==='costMode'&&value==='ITEMIZED')return context.costFormulaConfigured?out('REFERENCE_CONFIGURED','원가 항목별 규칙을 확인했습니다.'):out('UNSET','원가 항목별 처리 규칙을 확인해주세요.');
 if(field.key==='costMode'&&value==='FORMULA'&&context.costFormulaConfigured)return out('REFERENCE_CONFIGURED','유효한 원가 수식 규칙입니다. 실제 원가는 배치에서 결정합니다.');
 if(field.key==='costMode'&&(value==='FORMULA'||value==='REFERENCE'))return out('UNSET','원가의 수식·단가 연결 정의가 아직 없습니다.');
 if(['PLACE','REGION','ACCOMMODATION','LINKED','REFERENCE','CONNECTED','MATCH'].includes(String(value)))return out('REFERENCE_CONFIGURED','원본·연결 일정에서 결정할 유효한 규칙입니다.',{origin:{kind:'PLACEMENT_RULE',field:String(value)}});
 return out('VALUE','정형 선택·조건을 확인했습니다.',{origin:{kind:'DIRECT',...(context.source?{id:context.source.id,version:context.source.version}:{})}});
}
export function analyzeElementDefinition(value:unknown,context:ElementValueContext={}):ElementAnalysis{
 const parsed=catalogElementDefinitionSchema.safeParse(value);
 const raw=value&&typeof value==='object'?value as {type?:string;action?:string;fields?:ElementFields}:{};
 const type=raw.type??'',action=raw.action??'',fields=raw.fields&&typeof raw.fields==='object'&&!Array.isArray(raw.fields)?raw.fields:{};
 const requiredKeys=requiredElementFields(type,action,fields),required=new Set(requiredKeys),active=applicableElementFields(type,action,fields),keys=new Set(active.map(f=>f.key));
 const issues=(parsed.success?[]:parsed.error.issues.map(issue=>({key:String(issue.path[0]==='fields'?issue.path[1]??'definition':'definition'),message:issue.message})));
 const evaluateField=createElementQuantityEvaluator(fields,context,active);
 const cost=evaluateField('fuelCost'),ops=elementOperationsSchema.safeParse(fields.operations);const operationIssues=fields.operations===undefined?[]:operationDefinitionIssues(fields.operations,fields,true,{values:Object.fromEntries(active.filter(f=>f.kind==='quantity').map(f=>[f.key,evaluateField(f.key)]))});context={...context,costFormulaConfigured:fields.costMode==='ITEMIZED'?ops.success&&ops.data.costs.length>0&&operationIssues.length===0:keys.has('fuelCost')&&['VALUE','ZERO','REFERENCE_CONFIGURED'].includes(cost.state)};
 for(const message of operationIssues)issues.push({key:'operations',message});
 const rows:ElementAnalysisRow[]=ELEMENT_FIELDS.filter(field=>field.kind!=='external'&&keys.has(field.key)&&(field.kind==='quantity'||required.has(field.key)||Object.hasOwn(fields,field.key))).map(field=>{
  const result=field.kind==='quantity'?evaluateField(field.key):ordinary(field,fields[field.key],context,fields);
  if(result.origin?.kind==='DIRECT'&&context.source)result.origin={...result.origin,id:context.source.id,version:context.source.version};
  return {...result,key:field.key,label:field.label,required:required.has(field.key),mode:String((fields[field.key] as {mode?:string}|undefined)?.mode??field.kind)};
 });
 for(const field of ELEMENT_FIELDS.filter(field=>field.kind==='quantity'&&!keys.has(field.key)))rows.push({key:field.key,label:field.label,required:false,mode:'NONE',state:'NOT_APPLICABLE',amount:null,unit:null,message:'현재 유형·조건에 해당하지 않습니다.',origin:null,conversion:null});
 const good=new Set(['VALUE','ZERO','REFERENCE_CONFIGURED','DEFERRED']);
 for(const row of rows){const explicit=Object.hasOwn(fields,row.key);if((row.required&&!good.has(row.state)&&!(row.key==='costMode'&&row.state==='NOT_APPLICABLE'))||explicit&&['CALCULATION_ERROR','UNINTEGRATED','MISSING_DATA','UNSET'].includes(row.state))issues.push({key:row.key,message:`${row.label}: ${row.message}`});}
 for(const key of requiredKeys)if(!keys.has(key))issues.push({key,message:'필수 항목의 적용 조건을 먼저 설정해주세요.'});
 // Resource quantities use the same engine; a chosen but empty resource is not ready.
 if(Array.isArray(fields.resources))fields.resources.forEach((entry,index)=>{
  const resource=entry as {kind?:string;quantity?:unknown};const result=evaluateCatalogQuantity(resource.quantity,{units:{COUNT:'개수'},rules:{PARTICIPANT_COUNT:'참여 인원'},integer:true,reference:context.reference});
  rows.push({...result,key:`resources.${index}`,label:`필요 자원 ${index+1} · ${resource.kind??''}`,required:true,mode:String((resource.quantity as {mode?:string})?.mode??'UNSET')});if(!good.has(result.state))issues.push({key:'resources',message:`자원 ${index+1}: ${result.message}`});
 });
 return {ready:parsed.success&&issues.length===0,issues:issues.filter((issue,i,list)=>list.findIndex(v=>v.key===issue.key&&v.message===issue.message)===i),rows,requiredKeys};
}

export function createElementQuantityEvaluator(fields:ElementFields,context:ElementValueContext={},active:ElementField[]=ELEMENT_FIELDS){
 const cache=new Map<string,CatalogValueResult>();
 const visit=(key:string,path:string[]=[]):CatalogValueResult=>{
  const field=active.find(f=>f.key===key&&f.kind==='quantity');
  if(path.includes(key)||path.length>24)return {state:'CALCULATION_ERROR',amount:null,unit:null,message:'수식 순환 참조: '+[...path,key].join(' → '),origin:null,conversion:null};
  if(!field)return {state:'MISSING_DATA',amount:null,unit:null,message:'현재 유형·조건에 없는 참조 항목입니다.',origin:null,conversion:null};
  if(cache.has(key))return cache.get(key)!;
  const result=evaluateCatalogQuantity(fields[key],{units:field.units??{},rules:field.rules,min:field.min,integer:field.integer,reference:context.reference,formulaReference:binding=>{
   if(binding.target==='PARTICIPANT_COUNT')return context.reference?.('PARTICIPANT_COUNT')??{state:'REFERENCE_CONFIGURED',unit:'PERSON',origin:{kind:'PLACEMENT_RULE',field:'PARTICIPANT_COUNT'},message:'배치 참여 인원 미정'};
   const value=visit(binding.fieldKey??'',[...path,key]);return {state:value.state==='VALUE'||value.state==='ZERO'?'VALUE':value.state==='DEFERRED'||value.state==='REFERENCE_CONFIGURED'?'REFERENCE_CONFIGURED':value.state==='UNINTEGRATED'?'UNINTEGRATED':value.state==='CALCULATION_ERROR'?'CALCULATION_ERROR':'MISSING_DATA',amount:value.amount,unit:value.unit??undefined,origin:value.origin??{kind:'PLACEMENT_RULE',field:binding.fieldKey},message:value.message};
  }});if(result.origin?.kind==='DIRECT'&&context.source)result.origin={...result.origin,id:context.source.id,version:context.source.version,field:key};cache.set(key,result);return result;
 };return (key:string)=>visit(key);
}
