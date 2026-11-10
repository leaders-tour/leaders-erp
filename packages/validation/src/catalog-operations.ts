import {z} from 'zod';
import {CATALOG_UNITS,evaluateCatalogQuantity,elementQuantitySchema,type CatalogValueResult,type CatalogQuantity} from './catalog-value';
export const RESOURCE_LABELS={GUIDE:'가이드',DRIVER:'기사',INSTRUCTOR:'진행 인력',VEHICLE:'차량',ATV:'ATV 장비',HELMET:'헬멧',HORSE:'말',CAMEL:'낙타',BOAT:'선박'} as const;
const key=z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,63}$/),count=z.number().int().min(0).max(100000),clock=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const operatingWindowSchema=z.object({start:clock.nullable(),end:clock.nullable(),nextDay:z.boolean()}).strict();
export const operatingScheduleSchema=z.object({season:z.enum(['ALL_YEAR','ANNUAL','DATES']),from:z.string().max(10).nullable(),to:z.string().max(10).nullable(),weekdays:z.array(z.number().int().min(0).max(6)).max(7),windows:z.array(operatingWindowSchema).max(12),check:z.enum(['FULL','START']),timezone:z.enum(['UNSET','Asia/Ulaanbaatar','Asia/Hovd','Asia/Seoul','UTC']),exceptions:z.array(z.object({id:key,from:date,to:date,kind:z.enum(['CLOSED','OPEN']),windows:z.array(operatingWindowSchema).max(12),reason:z.string().trim().max(300)}).strict()).max(50)}).strict();
export const operationResourceSchema=z.object({id:key,kind:z.enum(['GUIDE','DRIVER','INSTRUCTOR','VEHICLE','ATV','HELMET','HORSE','CAMEL','BOAT']),basis:z.enum(['ONCE','CUSTOMERS','CUSTOMERS_GUIDES']),quantity:elementQuantitySchema,sharing:z.enum(['EXCLUSIVE','SHARED','UNKNOWN'])}).strict();
export const operationCostSchema=z.object({id:key,name:z.string().trim().min(1).max(80),handling:z.enum(['OWN','INCLUDED_OTHER','NONE','DEFERRED']),quantity:elementQuantitySchema,billing:z.enum(['DEFERRED','ONCE','CUSTOMER','ALL_PEOPLE','VEHICLE','ROOM','NIGHT','ROOM_NIGHT']),includedInId:key.nullable(),allocation:z.enum(['UNALLOCATED','EQUAL_CUSTOMER','WEIGHTS']),weights:z.array(z.object({key,weight:z.number().finite().min(0).max(100000)}).strict()).max(30)}).strict();
export const elementOperationsSchema=z.object({schemaVersion:z.literal(1),mode:z.enum(['UNSET','CUSTOM','REFERENCE','UNRESTRICTED','CLOSED']),schedule:operatingScheduleSchema.nullable(),externalGate:z.enum(['NONE','START_PLACE','ACCOMMODATION']),capacity:elementQuantitySchema.nullable(),minimum:elementQuantitySchema.nullable(),countBasis:z.enum(['CUSTOMERS','CUSTOMERS_GUIDES']),resources:z.array(operationResourceSchema).max(20),seatsPerVehicle:count.nullable(),seatBasis:z.enum(['CUSTOMERS','CUSTOMERS_GUIDES','EVERYONE']),guestsPerRoom:count.nullable(),roomBasis:z.enum(['CUSTOMERS','CUSTOMERS_GUIDES']),costs:z.array(operationCostSchema).max(30)}).strict();
export type ElementOperations=z.infer<typeof elementOperationsSchema>;
export type OperationResource=ElementOperations['resources'][number];
export type OperationCost=ElementOperations['costs'][number];
export const operationTrialSchema=z.object({date:date.nullable(),start:clock.nullable(),durationMinutes:z.number().finite().min(0).max(10080).nullable(),totalCustomers:count.nullable(),customers:count.nullable(),guides:count.nullable(),drivers:count.nullable(),vehicles:count.nullable(),rooms:count.nullable(),nights:count.nullable(),reservation:z.enum(['UNKNOWN','REQUESTED','CONFIRMED','UNAVAILABLE']),resources:z.record(z.object({state:z.enum(['UNKNOWN','ASSIGNED','UNAVAILABLE']),count:count.nullable(),conflict:z.enum(['UNKNOWN','CLEAR','CONFLICT'])}).strict()),people:z.array(z.object({age:z.number().finite().min(0).max(150).nullable(),height:z.number().finite().min(0).max(300).nullable(),weight:z.number().finite().min(0).max(500).nullable()}).strict()).max(500),groups:z.array(z.object({key,label:z.string().min(1).max(80),customers:count.nullable()}).strict()).max(30)}).strict();
export type OperationTrial=z.infer<typeof operationTrialSchema>;
export type OperationStatus='PASS'|'FAIL'|'UNKNOWN';
export interface OperationCheck {key:string;label:string;status:OperationStatus;message:string;target:string}
export interface OperationPreview {valid:boolean;definitionIssues:string[];checks:OperationCheck[];summary:{pass:number;fail:number;unknown:number};suggestion:{date:string;start:string}|null;end:string|null;costs:Array<{id:string;name:string;state:string;amount:number|null;unit:string|null;message:string;shares:Array<{key:string;label:string;amount:number}>}>;totals:Array<{unit:string;amount:number|null;complete:boolean}>}
export interface OperationContext {values?:Record<string,CatalogValueResult>;external?:{state:'UNINTEGRATED'|'MISSING_DATA'|'VALUE';message:string;schedule?:unknown}}
export function newOperations():ElementOperations{return {schemaVersion:1,mode:'UNSET',schedule:null,externalGate:'NONE',capacity:null,minimum:null,countBasis:'CUSTOMERS',resources:[],seatsPerVehicle:null,seatBasis:'CUSTOMERS_GUIDES',guestsPerRoom:null,roomBasis:'CUSTOMERS',costs:[]};}
export function newOperatingSchedule():NonNullable<ElementOperations['schedule']>{return {season:'ALL_YEAR',from:null,to:null,weekdays:[],windows:[],check:'FULL',timezone:'UNSET',exceptions:[]};}
export function newOperationTrial():OperationTrial{return {date:null,start:null,durationMinutes:null,totalCustomers:null,customers:null,guides:null,drivers:null,vehicles:null,rooms:null,nights:null,reservation:'UNKNOWN',resources:{},people:[],groups:[]};}
export function operationExample(){const operations=newOperations();operations.mode='CUSTOM';operations.schedule={season:'ANNUAL',from:'05-01',to:'10-31',weekdays:[0,1,2,3,4,5,6],windows:[{start:'09:00',end:'18:00',nextDay:false}],check:'FULL',timezone:'Asia/Ulaanbaatar',exceptions:[]};operations.capacity={mode:'FIXED',amount:4,unit:'PERSON'};operations.resources=[{id:'atv',kind:'ATV',basis:'CUSTOMERS',quantity:{mode:'FIXED',amount:1,unit:'COUNT'},sharing:'EXCLUSIVE'}];return operations;}
export function operationTrialExample():OperationTrial{return {...newOperationTrial(),date:'2026-09-17',start:'17:30',durationMinutes:60,totalCustomers:6,customers:4,guides:0,resources:{atv:{state:'UNKNOWN',count:null,conflict:'UNKNOWN'}}};}
const minOf=(value:string)=>Number(value.slice(0,2))*60+Number(value.slice(3));
const validDate=(value:string)=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
const day=(value:string)=>Date.parse(value+'T00:00:00Z')/86400000;
const iso=(value:number)=>new Date(value*86400000).toISOString().slice(0,10);
const fmt=(minutes:number)=>`${String(Math.floor(((minutes%1440)+1440)%1440/60)).padStart(2,'0')}:${String(((minutes%60)+60)%60).padStart(2,'0')}`;
const units=(keys:string[])=>Object.fromEntries(keys.map(k=>[k,CATALOG_UNITS[k]?.label??k]));
function quantity(value:unknown,allowed:string[],people:number|null,context:OperationContext={},integer=false):CatalogValueResult{return evaluateCatalogQuantity(value,{units:units(allowed),rules:{PARTICIPANT_COUNT:'해당 참여 인원',FUEL_COST:'현재 요소 유류비'},integer,reference:rule=>{if(rule==='FUEL_COST'){const result=context.values?.fuelCost;return {state:result?.state==='VALUE'||result?.state==='ZERO'?'VALUE':result?.state==='CALCULATION_ERROR'?'CALCULATION_ERROR':result?.state==='DEFERRED'||result?.state==='REFERENCE_CONFIGURED'?'REFERENCE_CONFIGURED':'MISSING_DATA',amount:result?.amount,unit:result?.unit??undefined,origin:result?.origin??{kind:'PLACEMENT_RULE',field:'fuelCost'},message:result?.message??'유류비 규칙의 값이 없습니다.'};}return {state:people===null?'REFERENCE_CONFIGURED':'VALUE',amount:people,unit:(value as CatalogQuantity|undefined)?.unit??allowed[0],origin:{kind:'PLACEMENT_RULE',field:rule},message:'해당 요소의 시험 참여 인원'};},formulaReference:binding=>{if(binding.target==='PARTICIPANT_COUNT')return {state:people===null?'REFERENCE_CONFIGURED':'VALUE',amount:people,unit:'PERSON',origin:{kind:'PLACEMENT_RULE',field:binding.target},message:'해당 요소 시험 참여 인원'};const result=context.values?.[binding.fieldKey??''];return {state:result?.state==='ZERO'||result?.state==='VALUE'?'VALUE':result?.state==='CALCULATION_ERROR'?'CALCULATION_ERROR':result?.state==='DEFERRED'||result?.state==='REFERENCE_CONFIGURED'?'REFERENCE_CONFIGURED':'MISSING_DATA',amount:result?.amount,unit:result?.unit??undefined,origin:result?.origin??{kind:'PLACEMENT_RULE',field:binding.fieldKey},message:result?.message??'원본 항목 값 미확인'};}});}
export function operationDefinitionIssues(value:unknown,fields:Record<string,unknown>={},ready=false,context:OperationContext={}){
 const parsed=elementOperationsSchema.safeParse(value);if(!parsed.success)return ['운영조건의 자료형·수량·선택값을 확인해주세요.'];
 const o=parsed.data,issues:string[]=[];
 // Adding costs also creates this container. Do not require a time policy unless one was started.
 const costsWithoutTimePolicy=o.costs.length>0&&o.schedule===null&&o.externalGate==='NONE';
 if(ready&&o.mode==='UNSET'&&!costsWithoutTimePolicy)issues.push('운영 기간·시간의 입력 방식을 설정해주세요.');
 if(o.mode==='CUSTOM'&&!o.schedule)issues.push('개별 운영 규칙이 없습니다.');
 if(o.mode==='REFERENCE'&&o.externalGate==='NONE')issues.push('참조할 장소·숙소 기준을 선택해주세요.');
 if(o.schedule){const s=o.schedule;
  if(s.season==='DATES'&&s.from&&s.to&&(!validDate(s.from)||!validDate(s.to)||s.from>s.to))issues.push('운영 날짜 범위를 확인해주세요.');
  if(s.season==='ANNUAL'&&[s.from,s.to].some(v=>v!==null&&!validDate('2000-'+v)))issues.push('매년 반복 월·일을 확인해주세요.');
  if(s.weekdays.length!==new Set(s.weekdays).size)issues.push('운영 요일이 중복되었습니다.');
  if(ready&&o.mode==='CUSTOM'&&(s.timezone==='UNSET'||s.weekdays.length===0||s.windows.length===0||s.season!=='ALL_YEAR'&&(!s.from||!s.to)))issues.push('운영 시간대·요일·기간·구간을 설정해주세요.');
  for(const w of [...s.windows,...s.exceptions.flatMap(e=>e.windows)]){if(w.start&&w.end){const length=minOf(w.end)+(w.nextDay?1440:0)-minOf(w.start);if(length<=0||length>1440)issues.push('운영 구간의 종료·익일 표시를 확인해주세요.');}else if(ready)issues.push('운영 시작·종료 시각을 모두 입력해주세요.');}
  for(const e of s.exceptions)if(!validDate(e.from)||!validDate(e.to)||e.from>e.to||e.kind==='OPEN'&&!e.windows.length)issues.push('예외일의 날짜 범위·특별 운영 구간을 확인해주세요.');
  if(s.exceptions.length!==new Set(s.exceptions.map(e=>e.id)).size)issues.push('예외일 식별자가 중복되었습니다.');
  if(ready&&s.exceptions.some(a=>s.exceptions.some(b=>a.id!==b.id&&a.kind!==b.kind&&a.from<=b.to&&b.from<=a.to)))issues.push('휴무와 특별 영업 예외의 충돌을 먼저 확인해주세요.');
 }
 if(o.resources.length!==new Set(o.resources.map(r=>r.id)).size)issues.push('필요 자원 식별자가 중복되었습니다.');
 if(Array.isArray(fields.resources)&&fields.resources.length&&o.resources.length)issues.push('이전 자원과 운영조건 자원을 동시에 등록하지 않습니다. 하나의 규칙으로 정리해주세요.');
 if(o.capacity&&fields.capacity&&JSON.stringify(o.capacity)!==JSON.stringify(fields.capacity))issues.push('회차 정원과 운영조건 정원이 다릅니다. 같은 정원 규칙을 사용해주세요.');
 for(const [label,q]of [['정원',o.capacity],['최소 참여 인원',o.minimum]] as const)if(q){const result=quantity(q,['PERSON','COUNT'],null,context,true);if(result.state==='CALCULATION_ERROR'||ready&&['UNSET','MISSING_DATA','NOT_APPLICABLE','UNINTEGRATED'].includes(result.state))issues.push(`${label}: ${result.message}`);}
 for(const r of o.resources){if(r.basis!=='ONCE'&&r.quantity.mode!=='FIXED')issues.push(`${RESOURCE_LABELS[r.kind]}: 1인당 배수에는 고정 필요량을 쓰고, 인원 참조·수식의 총량은 발생당으로 설정해주세요.`);const result=quantity(r.quantity,['COUNT'],null,context,true);if(result.state==='CALCULATION_ERROR'||ready&&['UNSET','MISSING_DATA','NOT_APPLICABLE','UNINTEGRATED'].includes(result.state))issues.push(`${RESOURCE_LABELS[r.kind]} 필요량: ${result.message}`);}
 if(o.minimum?.mode==='FIXED'&&o.capacity?.mode==='FIXED'&&o.minimum.amount!=null&&o.capacity.amount!=null&&o.minimum.amount>o.capacity.amount)issues.push('최소 참여 인원이 정원보다 큽니다.');
 const costs=new Map(o.costs.map(c=>[c.id,c]));if(costs.size!==o.costs.length)issues.push('원가 항목 ID가 중복되었습니다.');
 for(const c of o.costs){if(c.handling==='INCLUDED_OTHER'){const seen=new Set([c.id]);let next=c;while(next.handling==='INCLUDED_OTHER'){const target=costs.get(next.includedInId??'');if(!target){issues.push(`${c.name}: 포함할 원가 항목을 연결해주세요.`);break;}if(seen.has(target.id)){issues.push(`${c.name}: 포함 원가가 순환 참조합니다.`);break;}seen.add(target.id);next=target;}if(next.handling==='NONE')issues.push(`${c.name}: 원가 없음 항목에는 비용을 포함할 수 없습니다.`);}else if(c.includedInId!==null)issues.push(`${c.name}: 별도 원가 항목에 포함 대상을 함께 둘 수 없습니다.`);
  if(c.handling==='OWN'){const result=quantity(c.quantity,['MNT','USD','KRW'],null,context);if(result.state==='CALCULATION_ERROR'||ready&&!['NONE','DEFERRED'].includes(String(fields.costMode))&&['UNSET','MISSING_DATA','NOT_APPLICABLE','UNINTEGRATED'].includes(result.state))issues.push(`${c.name}: ${result.message}`);}
  if(c.allocation==='WEIGHTS'&&(!c.weights.length||c.weights.every(w=>w.weight===0)||new Set(c.weights.map(w=>w.key)).size!==c.weights.length))issues.push(`${c.name}: 배분 키와 양수 합계가 있는 가중치를 설정해주세요.`);
 }
 if(ready&&fields.costMode==='ITEMIZED'&&!o.costs.length)issues.push('처리할 회사 원가 항목을 추가해주세요.');
 if(ready&&(o.mode==='REFERENCE'||o.externalGate!=='NONE')&&context.external?.state!=='VALUE')issues.push('연결 기준정보의 운영시간 필드가 아직 연동되지 않았습니다.');
 return [...new Set(issues)];
}
function countWithGuides(t:OperationTrial,basis:string){if(t.customers===null||basis!=='CUSTOMERS'&&t.guides===null||basis==='EVERYONE'&&t.drivers===null)return null;return t.customers+(basis!=='CUSTOMERS'?(t.guides??0):0)+(basis==='EVERYONE'?(t.drivers??0):0);}
function insideSeason(s:NonNullable<ElementOperations['schedule']>,dateValue:string){if(s.season==='ALL_YEAR')return true;if(!s.from||!s.to)return null;if(s.season==='DATES')return dateValue>=s.from&&dateValue<=s.to;const md=dateValue.slice(5);return s.from<=s.to?md>=s.from&&md<=s.to:md>=s.from||md<=s.to;}
function checkSchedule(s:NonNullable<ElementOperations['schedule']>,t:OperationTrial):{checks:OperationCheck[];suggestion:OperationPreview['suggestion'];end:string|null}{
 const checks:OperationCheck[]=[],put=(key:string,label:string,status:OperationStatus,message:string)=>checks.push({key,label,status,message,target:'schedule'});
 if(!t.date||!validDate(t.date)||!t.start||s.timezone==='UNSET'||!s.weekdays.length||!s.windows.length||s.season!=='ALL_YEAR'&&(!s.from||!s.to)){put('schedule','운영 기간·요일·시간','UNKNOWN','진행 현지 날짜·시각과 규칙 시간대를 확인해주세요.');return {checks,suggestion:null,end:null};}
 const start=day(t.date)*1440+minOf(t.start),end=t.durationMinutes===null?null:start+t.durationMinutes;
 const closureEnd=s.check==='FULL'&&end!==null&&end>start?end-0.000001:start;
 const overlapping=s.exceptions.filter(e=>e.from<=iso(Math.floor(closureEnd/1440))&&e.to>=t.date!),conflict=overlapping.some(a=>overlapping.some(b=>a.id!==b.id&&a.kind!==b.kind&&a.from<=b.to&&b.from<=a.to));
 if(conflict){put('exception','예외일','UNKNOWN','휴무·특별 영업 예외가 겹칩니다. 우선 적용할 기준을 확인해주세요.');return {checks,suggestion:null,end:end===null?null:iso(Math.floor(end/1440))+' '+fmt(end)};}
 if(overlapping.some(e=>e.kind==='CLOSED')){put('exception','예외일','FAIL','명시한 휴무일입니다. 일반 영업시간보다 우선합니다.');return {checks,suggestion:null,end:end===null?null:iso(Math.floor(end/1440))+' '+fmt(end)};}
 const candidates:Array<{from:number;to:number;anchor:string}>=[];let calendarUnknown=false;
 for(const anchor of [iso(day(t.date)-1),t.date]){const exceptions=s.exceptions.filter(e=>e.from<=anchor&&e.to>=anchor);const special=exceptions.filter(e=>e.kind==='OPEN');let allowed=insideSeason(s,anchor);if(allowed===null)calendarUnknown=true;allowed=special.length?true:allowed&&s.weekdays.includes(new Date(anchor+'T00:00:00Z').getUTCDay());if(!allowed)continue;
  for(const w of special.length?special.flatMap(e=>e.windows):s.windows){if(w.start===null||w.end===null){calendarUnknown=true;continue;}candidates.push({from:day(anchor)*1440+minOf(w.start),to:day(anchor)*1440+minOf(w.end)+(w.nextDay?1440:0),anchor});}
 }
 const startWindow=candidates.find(w=>start>=w.from&&start<w.to),today=insideSeason(s,t.date),hasToday=candidates.some(w=>w.anchor===t.date);
 put('period','운영 기간·요일',startWindow||hasToday?'PASS':calendarUnknown||today===null?'UNKNOWN':'FAIL',startWindow||hasToday?'장소 현지 날짜 기준 운영 기간·요일을 충족합니다.':calendarUnknown?'기간·요일·시각 규칙을 보완해주세요.':'운영 기간 또는 요일에 해당하지 않습니다.');
 let suggestion:OperationPreview['suggestion']=null;
 if(s.check==='FULL'&&end===null)put('hours','운영시간','UNKNOWN','전체 시간 검사에 필요한 소요시간이 미정입니다.');
 else{const fits=candidates.some(w=>start>=w.from&&start<w.to&&(s.check==='START'||end!==null&&end<=w.to));
  if(fits)put('hours','운영시간','PASS',s.check==='START'?'시작 시각이 운영 구간 안에 있습니다. 종료 시각은 이 기준으로 검사하지 않습니다.':'전체 소요시간이 한 운영 구간 안에 있습니다. 종료 경계 시각까지 허용합니다.');
  else{const overrun=startWindow&&end!==null?end-startWindow.to:null;put('hours','운영시간',calendarUnknown?'UNKNOWN':'FAIL',overrun!==null&&overrun>0?`운영 종료를 ${overrun}분 초과합니다.`:'설정한 운영 구간을 충족하지 않습니다. 구간 사이 휴무를 연결하지 않습니다.');if(!calendarUnknown&&s.check==='FULL'&&t.durationMinutes!==null){const w=candidates.filter(w=>w.anchor===t.date&&w.to-w.from>=t.durationMinutes!).at(-1);if(w){const latest=w.to-t.durationMinutes;suggestion={date:iso(Math.floor(latest/1440)),start:fmt(latest)};}}}
 }
 return {checks,suggestion,end:end===null?null:iso(Math.floor(end/1440))+' '+fmt(end)};
}
export function previewOperations(fields:Record<string,unknown>,trial:unknown,context:OperationContext={}):OperationPreview{
 const parsed=elementOperationsSchema.safeParse(fields.operations),input=operationTrialSchema.safeParse(trial),checks:OperationCheck[]=[],costs:OperationPreview['costs']=[],totals:OperationPreview['totals']=[];
 const issues=operationDefinitionIssues(fields.operations,fields),out:OperationPreview={valid:issues.length===0,definitionIssues:issues,checks,summary:{pass:0,fail:0,unknown:0},suggestion:null,end:null,costs,totals};
 const put=(key:string,label:string,status:OperationStatus,message:string,target=key)=>checks.push({key,label,status,message,target});
 if(!parsed.success||!input.success){put('definition','규칙·시험 입력','UNKNOWN',!parsed.success?'운영조건 정의를 확인해주세요.':'시험 날짜·숫자·참여 범위를 확인해주세요.');out.summary.unknown=1;return out;}
 const o=parsed.data,t=input.data;
 if(t.date&&!validDate(t.date)||t.totalCustomers!==null&&t.customers!==null&&t.customers>t.totalCustomers||new Set(t.groups.map(g=>g.key)).size!==t.groups.length){put('trial','시험 참여·날짜','UNKNOWN','유효한 날짜·전체 팀과 해당 요소 인원·배분 키를 확인해주세요.');out.summary.unknown=1;return out;}
 if(issues.length){put('definition','원본 규칙','UNKNOWN',issues.join(' · '));out.summary.unknown=1;return out;}
 if(o.mode==='CUSTOM'&&o.schedule){const value=checkSchedule(o.schedule,t);checks.push(...value.checks);out.suggestion=value.suggestion;out.end=value.end;}
 else if(o.mode==='CLOSED')put('schedule','운영 여부','FAIL','이 요소는 운영하지 않음으로 명시되어 있습니다.');
 else if(o.mode==='UNRESTRICTED')put('schedule','운영 기간·시간','PASS','운영 제한 없음으로 명시했습니다. 다른 참여·자원 조건은 별도로 검사합니다.');
 else put('schedule','운영 기간·시간','UNKNOWN',o.mode==='REFERENCE'?'장소·업체의 식별 가능한 운영시간 필드 연결이 필요합니다.':'운영 조건을 설정해주세요.');
 if(o.externalGate!=='NONE'){if(context.external?.state==='VALUE'&&operatingScheduleSchema.safeParse(context.external.schedule).success){const external=checkSchedule(operatingScheduleSchema.parse(context.external.schedule),t);checks.push(...external.checks.map(c=>({...c,key:'external-'+c.key,label:'연결 기준 · '+c.label,target:'externalGate'})));}else put('external','연결 장소·숙소 조건','UNKNOWN',context.external?.message??'연결 기준정보의 운영시간 필드가 아직 연동되지 않았습니다.','externalGate');}
 const people=countWithGuides(t,o.countBasis);
 for(const [key,label,q,isMin]of [['capacity','참여 정원',o.capacity??fields.capacity,false],['minimum','최소 참여 인원',o.minimum,true]] as const){if(!q)continue;const result=quantity(q,['PERSON','COUNT'],people,context,true);if(result.amount===null||people===null)put(key,label,'UNKNOWN','검사할 해당 요소 인원 또는 인원 규칙이 미정입니다.','participation');else put(key,label,(isMin?people>=result.amount:people<=result.amount)?'PASS':'FAIL',`${o.countBasis==='CUSTOMERS'?'해당 고객':'해당 고객+가이드'} ${people}/${result.amount}명 · 전체 팀 인원을 자동 대입하지 않습니다.`,'participation');}
 if(Array.isArray(fields.participationLimits)&&fields.participationLimits.length){for(const [i,raw]of fields.participationLimits.entries()){const limit=raw as {metric:string;operator:string;amount:number};const metric=({AGE:'age',HEIGHT:'height',WEIGHT:'weight'} as const)[limit.metric as 'AGE'|'HEIGHT'|'WEIGHT'];const values=t.people.map(p=>p[metric]);const anyFail=values.some(v=>v!==null&&(limit.operator==='MIN'?v<limit.amount:v>limit.amount));const known=t.customers!==null&&t.people.length===t.customers&&values.every(v=>v!==null);put(`limit-${i}`,'참여 제한조건',anyFail?'FAIL':known?'PASS':'UNKNOWN',anyFail?'입력한 참여자 측정값이 제한조건을 충족하지 않습니다.':known?'해당 요소 고객별 조건을 확인했습니다.':'고객별 정형 시험값이 모두 있어야 확인할 수 있습니다.','participation');}}
 if(fields.reservationRequired==='YES')put('reservation','사전 예약',t.reservation==='CONFIRMED'?'PASS':t.reservation==='UNAVAILABLE'?'FAIL':'UNKNOWN',t.reservation==='CONFIRMED'?'시험 입력상 예약 확정입니다. 실제 예약을 실행하지 않습니다.':t.reservation==='UNAVAILABLE'?'시험 입력상 예약 불가입니다.':'필수 사전 예약이 미확인 또는 요청 중입니다.','reservationRequired');
 else if(fields.reservationRequired==='UNKNOWN'||fields.reservationRequired==='DEFERRED')put('reservation','사전 예약','UNKNOWN','예약 필요 여부 자체를 확인해주세요.','reservationRequired');
 for(const r of o.resources){const count= countWithGuides(t,r.basis==='CUSTOMERS_GUIDES'?'CUSTOMERS_GUIDES':'CUSTOMERS');const value=quantity(r.quantity,['COUNT'],count,context,true),factor=r.basis==='ONCE'?1:count,required=value.amount===null||factor===null?null:value.amount*factor,assignment=t.resources[r.id];let status:OperationStatus='UNKNOWN',message=required===null?'필요량 규칙 또는 해당 참여 인원이 미정입니다.':`${RESOURCE_LABELS[r.kind]} ${required} 필요 · 배정 미확인`;
  if(required===0){status='PASS';message='필요량이 명시적으로 0입니다. 배정 완료를 뜻하지 않습니다.';}
  else if(required!==null&&assignment?.state==='UNAVAILABLE'){status='FAIL';message=`${required} 필요 · 시험 입력상 배정 불가`;}
  else if(required!==null&&assignment?.state==='ASSIGNED'&&assignment.count!==null){status=assignment.count<required||assignment.conflict==='CONFLICT'?'FAIL':assignment.conflict==='CLEAR'&&r.sharing!=='UNKNOWN'?'PASS':'UNKNOWN';message=`${required} 필요 / ${assignment.count} 배정 시험값 · ${assignment.conflict==='CONFLICT'?'시간·위치 충돌 있음':assignment.conflict==='CLEAR'&&r.sharing!=='UNKNOWN'?'충돌 없음으로 확인한 시험 입력':'공유·시간·위치 충돌 확인 필요'}`;}
  put('resource-'+r.id,RESOURCE_LABELS[r.kind],status,message,'resources');
 }
 if(o.seatsPerVehicle!==null){const seats=countWithGuides(t,o.seatBasis),available=t.vehicles===null?null:t.vehicles*o.seatsPerVehicle;put('seats','차량 좌석',seats===null||available===null?'UNKNOWN':seats<=available?'PASS':'FAIL',seats===null||available===null?'고객·가이드·기사 및 차량 수 시험값을 확인해주세요.':`선택한 좌석 기준 ${seats}명 / ${available}석 · 기사·가이드 포함 여부를 따로 적용했습니다.`,'seats');}
 if(o.guestsPerRoom!==null){const guests=countWithGuides(t,o.roomBasis),available=t.rooms===null?null:t.rooms*o.guestsPerRoom;put('rooms','객실 수용',guests===null||available===null?'UNKNOWN':guests<=available?'PASS':'FAIL',guests===null||available===null?'투숙 인원과 객실 수가 미정입니다.':`${guests}명 / ${available}명 수용 · 과금 박수와 구분합니다.`,'rooms');}
 if(fields.costMode!=='NONE'&&fields.costMode!=='DEFERRED'){
  for(const c of o.costs){const value=c.handling==='OWN'?quantity(c.quantity,['MNT','USD','KRW'],t.customers,context):null;const multiplier=c.billing==='DEFERRED'?null:c.billing==='ONCE'?1:c.billing==='CUSTOMER'?t.customers:c.billing==='ALL_PEOPLE'?countWithGuides(t,'EVERYONE'):c.billing==='VEHICLE'?t.vehicles:c.billing==='ROOM'?t.rooms:c.billing==='NIGHT'?t.nights:t.rooms===null||t.nights===null?null:t.rooms*t.nights;
   const computed=c.handling==='OWN'&&value?.amount!==null&&value?.amount!==undefined&&multiplier!==null?value.amount*multiplier:null;const amount=computed!==null&&Number.isFinite(computed)&&Math.abs(computed)<=Number.MAX_SAFE_INTEGER?computed:null;
   const row={id:c.id,name:c.name,state:c.handling==='NONE'?'NOT_APPLICABLE':c.handling==='INCLUDED_OTHER'?'INCLUDED_OTHER':amount===0?'ZERO':amount===null?'UNKNOWN':'VALUE',amount,unit:value?.unit??null,message:c.handling==='INCLUDED_OTHER'?`원가 ${o.costs.find(row=>row.id===c.includedInId)?.name??'연결 확인'}에 포함 · 별도 합산 제외`:c.handling==='NONE'?'원가 없음 · 숫자 0으로 변환하지 않습니다.':amount===null?'단가·필요 수량·과금 단위를 확인해주세요.':`${c.billing} 기준 · 회사 제공/고객 청구와 별개`,shares:[] as Array<{key:string;label:string;amount:number}>};
   if(amount!==null&&c.allocation!=='UNALLOCATED'){
    const groups=t.groups,weights=c.allocation==='WEIGHTS'?c.weights.map(w=>({key:w.key,label:groups.find(g=>g.key===w.key)?.label??w.key,weight:w.weight})):groups.map(g=>({key:g.key,label:g.label,weight:g.customers}));const total=weights.reduce((sum,w)=>sum+(w.weight??0),0);
    if(!weights.length||c.allocation==='WEIGHTS'&&weights.some(w=>!groups.some(g=>g.key===w.key))||weights.some(w=>w.weight===null)||total<=0||c.allocation==='EQUAL_CUSTOMER'&&(t.customers===null||total!==t.customers))put('allocation-'+c.id,'공통비 배분','UNKNOWN','배분 대상 키·인원·가중치 합계를 확인해주세요.','costs');
    else {let used=0;row.shares=weights.map((w,i)=>{const share=i===weights.length-1?amount-used:amount*w.weight!/total;used+=share;return {key:w.key,label:w.label,amount:share};});}
   }costs.push(row);
  }
  for(const unit of [...new Set(costs.filter(c=>c.unit).map(c=>c.unit!))])totals.push({unit,amount:costs.some(c=>c.unit===unit&&c.amount!==null)?costs.filter(c=>c.unit===unit&&c.amount!==null).reduce((sum,c)=>sum+c.amount!,0):null,complete:costs.every(c=>!['UNKNOWN'].includes(c.state))});
 }
 out.summary={pass:checks.filter(c=>c.status==='PASS').length,fail:checks.filter(c=>c.status==='FAIL').length,unknown:checks.filter(c=>c.status==='UNKNOWN').length};return out;
}
