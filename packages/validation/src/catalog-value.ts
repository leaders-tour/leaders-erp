import {z} from 'zod';
export const VALUE_STATE_LABEL={UNSET:'미설정',DEFERRED:'배치 후 결정',REFERENCE_CONFIGURED:'참조 규칙 설정됨',VALUE:'확인된 값',ZERO:'실제 0',NOT_APPLICABLE:'해당 없음',UNINTEGRATED:'미연동',MISSING_DATA:'자료 없음',CALCULATION_ERROR:'계산 오류'} as const;
export type CatalogValueState=keyof typeof VALUE_STATE_LABEL;
export const CATALOG_UNITS:Record<string,{label:string;dimension:string;factor:number}>={
 MIN:{label:'분',dimension:'TIME',factor:1},HOUR:{label:'시간',dimension:'TIME',factor:60},
 M:{label:'m',dimension:'DISTANCE',factor:1},KM:{label:'km',dimension:'DISTANCE',factor:1000},
 MNT:{label:'MNT',dimension:'MONEY_MNT',factor:1},USD:{label:'USD',dimension:'MONEY_USD',factor:1},KRW:{label:'KRW',dimension:'MONEY_KRW',factor:1},
 PERSON:{label:'명',dimension:'PERSON',factor:1},VEHICLE:{label:'대',dimension:'VEHICLE',factor:1},ROOM:{label:'객실',dimension:'ROOM',factor:1},NIGHT:{label:'박',dimension:'NIGHT',factor:1},COUNT:{label:'개수',dimension:'COUNT',factor:1},DAY:{label:'일',dimension:'DAY_OFFSET',factor:1},
 KM_PER_L:{label:'km/L',dimension:'EFFICIENCY_KM_PER_L',factor:1},L_PER_100KM:{label:'L/100km',dimension:'EFFICIENCY_L_PER_100KM',factor:1},MNT_PER_L:{label:'MNT/L',dimension:'PRICE_MNT_PER_L',factor:1},USD_PER_L:{label:'USD/L',dimension:'PRICE_USD_PER_L',factor:1},
};
export const elementQuantitySchema=z.object({mode:z.enum(['UNSET','DEFERRED','FIXED','REFERENCE','NONE','FORMULA']),amount:z.number().finite().nullable().optional(),unit:z.string().max(30).optional(),rule:z.string().max(40).optional(),
 formula:z.object({ruleId:z.string().min(1).max(100),version:z.number().int().positive()}).strict().nullable().optional(),sourceNote:z.string().max(500).optional()}).strict();
export type CatalogQuantity=z.infer<typeof elementQuantitySchema>;
export interface ValueOrigin {kind:'DIRECT'|'PINNED_CATALOG'|'PLACEMENT_RULE'|'FORMULA';id?:string;version?:number;field?:string;note?:string}
export interface ReferenceValue {state:'VALUE'|'REFERENCE_CONFIGURED'|'UNINTEGRATED'|'MISSING_DATA'|'CALCULATION_ERROR';amount?:number|null;unit?:string;origin:ValueOrigin;message:string}
export interface CatalogValueResult {state:CatalogValueState;amount:number|null;unit:string|null;message:string;origin:ValueOrigin|null;conversion:{fromAmount:number;fromUnit:string;toUnit:string}|null}
export function convertCatalogUnit(amount:number,from:string,to:string){
 const a=CATALOG_UNITS[from],b=CATALOG_UNITS[to];
 if(!Number.isFinite(amount)||!a||!b||a.dimension!==b.dimension)throw Error('차원이 다르거나 등록된 단위 변환이 없습니다.');
 const result=amount*a.factor/b.factor;if(!Number.isFinite(result))throw Error('단위 변환 범위를 초과했습니다.');return result;
}
export function evaluateCatalogQuantity(value:unknown,options:{units:Record<string,string>;rules?:Record<string,string>;min?:number;integer?:boolean;reference?:(rule:string)=>ReferenceValue}):CatalogValueResult{
 const out=(state:CatalogValueState,message:string,extra:Partial<CatalogValueResult>={}):CatalogValueResult=>({state,amount:null,unit:null,message,origin:null,conversion:null,...extra});
 if(value===undefined)return out('UNSET','입력 방식이 설정되지 않았습니다.');
 const parsed=elementQuantitySchema.safeParse(value);if(!parsed.success)return out('CALCULATION_ERROR','값의 자료형·출처 정의를 확인해주세요.');
 const q=parsed.data;
 if(q.mode==='UNSET'||q.mode==='DEFERRED'||q.mode==='NONE'){
  if(q.amount!==undefined||q.unit!==undefined||q.rule!==undefined||q.formula!==undefined)return out('CALCULATION_ERROR','미정·해당 없음에 수치나 규칙을 함께 둘 수 없습니다.');
  return out(q.mode==='NONE'?'NOT_APPLICABLE':q.mode,q.mode==='NONE'?'명시적으로 해당 없음을 선택했습니다.':q.mode==='DEFERRED'?'실제 값은 해당 일정의 배치에서 결정합니다.':'입력 방식을 설정해주세요.');
 }
 if((q.mode==='FORMULA'||q.mode==='REFERENCE')&&q.unit!==undefined&&!Object.hasOwn(options.units,q.unit))return out('CALCULATION_ERROR','기대 단위가 항목과 맞지 않습니다.');
 if(q.mode==='FORMULA'&&(q.amount!==undefined||q.rule!==undefined))return out('CALCULATION_ERROR','수식에 고정값·참조 규칙을 함께 둘 수 없습니다.');
 if(q.mode==='FORMULA')return out(q.formula?'UNINTEGRATED':'UNSET',q.formula?'등록된 수식 원본의 연결을 확인해야 합니다.':'수식 정의가 아직 연결되지 않았습니다.',{unit:q.unit??null,origin:{kind:'FORMULA',...(q.formula?{id:q.formula.ruleId,version:q.formula.version}:{})}});
 if(q.mode==='REFERENCE'&&(!q.rule||!Object.hasOwn(options.rules??{},q.rule)))return out('UNSET','참조 규칙을 설정해주세요.');
 let number:number|null|undefined,unit:string|undefined,origin:ValueOrigin,message:string,conversion:CatalogValueResult['conversion']=null;
 if(q.mode==='FIXED'){
  if(q.rule!==undefined||q.formula!==undefined)return out('CALCULATION_ERROR','고정값에 다른 방식의 규칙이 남아 있습니다.');
  number=q.amount;unit=q.unit;origin={kind:'DIRECT',...(q.sourceNote?{note:q.sourceNote}:{})};message='직접 입력한 원본 값입니다.';
 }else{
  if(q.amount!==undefined||q.formula!==undefined)return out('CALCULATION_ERROR','참조에 고정 수치·수식을 함께 저장할 수 없습니다.');
  const ref=options.reference?.(q.rule!)??{state:'REFERENCE_CONFIGURED',origin:{kind:'PLACEMENT_RULE',field:q.rule},message:'유효한 참조 규칙입니다. 실제 배치값은 아직 없습니다.'} as ReferenceValue;
  if(ref.state!=='VALUE')return out(ref.state,ref.message,{unit:q.unit??ref.unit??null,origin:ref.origin});
  number=ref.amount;unit=ref.unit;origin=ref.origin;message=ref.message;
  const target=q.unit??(q.rule==='ROUTE_DURATION'?'MIN':q.rule==='ROUTE_DISTANCE'?'KM':q.rule==='PARTICIPANT_COUNT'?'COUNT':Object.keys(options.units)[0]);
  if(number!=null&&unit&&target&&unit!==target){try{number=convertCatalogUnit(number,unit,target);conversion={fromAmount:ref.amount!,fromUnit:unit,toUnit:target};unit=target;}catch{return out('CALCULATION_ERROR','참조 원본과 기대 단위가 호환되지 않습니다.',{origin});}}
 }
 if(!unit||!Object.hasOwn(options.units,unit)||!CATALOG_UNITS[unit])return out('CALCULATION_ERROR','항목에 맞는 단위를 선택해주세요.',{origin});
 if(number==null)return out('MISSING_DATA','고정 방식의 숫자 또는 선택한 원본의 값이 없습니다.',{unit,origin});
 if(!Number.isFinite(number)||number<(options.min??0)||number>10000000||options.integer&&!Number.isInteger(number))return out('CALCULATION_ERROR','유한한 수치·허용 범위·정수 조건을 확인해주세요.',{unit,origin});
 return out(number===0?'ZERO':'VALUE',message,{amount:number,unit,origin,conversion});
}
export function catalogValueText(result:CatalogValueResult){return result.amount===null?VALUE_STATE_LABEL[result.state]:`${(result.amount!==0&&Math.abs(result.amount)<0.000001?result.amount.toExponential(6):result.amount.toLocaleString('ko-KR',{maximumSignificantDigits:15}))} ${CATALOG_UNITS[result.unit??'']?.label??result.unit??''}`;}
