
import {useState,type ReactNode} from 'react';
import {elementCostEntryEnabled,elementOperationsSchema,newOperations,type ElementOperations,type ElementFields,type CatalogQuantity,type OperationCost} from '@tour/validation';
import {DatasetButton,datasetControlClass} from '../../features/dataset/ui';
import {ElementQuantityControl} from './ElementQuantityControl';

const control=datasetControlClass+' !h-11 !w-full !min-w-0';
function Label({text,children}:{text:string;children:ReactNode}){return <label className="grid min-w-0 gap-2 text-sm text-slate-600">{text}{children}</label>;}
function Card({id,title,children}:{id:string;title:string;children:ReactNode}){return <section id={'operation-'+id} className="grid min-w-0 gap-4 rounded-xl border border-slate-200 bg-white p-5"><h2 className="text-lg font-semibold">{title}</h2>{children}</section>;}
export const costEnabled=elementCostEntryEnabled;
export function ElementCostEditor({fields,type,contextLabel,onChange}:{fields:ElementFields;type:string;contextLabel:string;onChange:(fields:ElementFields)=>void}){
 const parsed=elementOperationsSchema.safeParse(fields.operations);
 const o=parsed.success?parsed.data:newOperations();
 const [examples,setExamples]=useState(false);
 const [pending,setPending]=useState<{mode:string;add:boolean}|null>(null);
 const [expandedCost,setExpandedCost]=useState<string|null>(null);
 const newCost=():OperationCost=>({id:'cost-'+crypto.randomUUID(),name:'새 원가 항목',handling:'OWN',quantity:{mode:'DEFERRED'},billing:'DEFERRED',includedInId:null,allocation:'UNALLOCATED',weights:[]});
 function applyMode(mode:string,add=false){
   const entry=add||mode==='ITEMIZED'&&o.costs.length===0?newCost():null;
   if(entry)setExpandedCost(entry.id);
   patch(entry?{costs:[...o.costs,entry]}:{},mode);setPending(null);
 }
 function requestMode(mode:string,add=false){
   if(!mode)return;
   if(mode===fields.costMode&&!add)return;
   const hasRules=o.costs.length>0||fields.fuelCost!==undefined||['FORMULA','REFERENCE'].includes(String(fields.costMode));
   if(hasRules&&mode!==fields.costMode){setPending({mode,add});return;}
   applyMode(mode,add);
 }
 function field(key:string,value:unknown){onChange({...fields,[key]:value});}
 function patch(change:Partial<ElementOperations>,mode?:string){
   if(fields.operations!==undefined&&!parsed.success)return;
   const next={...fields};
   const base=parsed.success?parsed.data:{...o,capacity:(fields.capacity as CatalogQuantity|undefined)??null,resources:Array.isArray(fields.resources)?fields.resources.map((raw,i)=>{const r=raw as {kind:ElementOperations['resources'][number]['kind'];quantity:CatalogQuantity};return {id:`resource${i+1}`,kind:r.kind,basis:'ONCE' as const,quantity:r.quantity,sharing:'UNKNOWN' as const};}):[]};
   if(mode!==undefined)next.costMode=mode;
   if(Object.keys(change).length){next.operations={...base,...change};delete next.resources;}
   onChange(next);
 }
 function cost(id:string,change:Partial<OperationCost>){patch({costs:o.costs.map(c=>c.id===id?{...c,...change}:c)});}
 const select=(label:string,value:string,options:Record<string,string>,change:(value:string)=>void)=><select aria-label={label} className={control} value={value} onChange={e=>{if(e.target.value)change(e.target.value);}}><option value="">미설정</option>{Object.entries(options).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>;
 const q=(key:string,label:string,value:unknown,units:Record<string,string>,change:(value:CatalogQuantity)=>void,integer=false,rules?:Record<string,string>)=><div className="grid min-w-0 gap-2"><p className="text-sm font-medium text-slate-600">{label}</p><ElementQuantityControl field={{key,label,kind:'quantity',section:'conditions',units,integer,rules}} value={value??{mode:'UNSET'}} onChange={v=>change(v as CatalogQuantity)} fields={fields} contextLabel={contextLabel}/></div>;
 const hasExisting=fields.customerCharge!==undefined||fields.costMode!==undefined||fields.fuelCost!==undefined||fields.procedureFee!==undefined||o.costs.length>0||(fields.operations!==undefined&&!parsed.success);
 if(!costEnabled(type))return hasExisting?<p role="status" className="element-cost-preserved">이 유형은 비용을 새로 입력하지 않습니다. 기존 비용 설정은 보존되며 계산에서 자동 제외되거나 0원으로 바뀌지 않습니다.</p>:null;
 if(fields.operations!==undefined&&!parsed.success)return <p role="alert">기존 비용 자료를 확인할 수 없어 편집을 잠갔습니다. 저장된 자료는 유지합니다.</p>;
 return ( <Card id="costs" title="비용"><div className="element-cost-basis grid gap-3 sm:grid-cols-2"><Label text="고객 부담">{select('운영 고객 가격',String(fields.customerCharge??''),{INCLUDED:'기본 견적 포함',EXTRA:'별도 청구',DIRECT:'고객 직접 결제',NONE:'청구 없음',DEFERRED:'미정'},v=>field('customerCharge',v))}</Label><Label text="회사 원가">{select('운영 회사 원가',String(fields.costMode??''),{ITEMIZED:'원가 입력',NONE:'원가 없음',DEFERRED:'미정',...(fields.costMode==='REFERENCE'?{REFERENCE:'기존 단가 참조'}:{}),...(fields.costMode==='FORMULA'||type==='MOVEMENT'&&fields.fuelCost!==undefined?{FORMULA:'기존 유류비 규칙'}:{})},v=>requestMode(v))}</Label></div><p className="text-xs leading-5 text-slate-500">고객에게 받는 비용과 회사가 지급할 비용을 각각 정합니다. 업체에 실제로 지급했는지는 여기서 관리하지 않습니다.</p><DatasetButton onClick={()=>setExamples(!examples)}>비용 설정 예시</DatasetButton>{examples&&<div className="grid gap-2 rounded-lg bg-violet-50 p-4 text-sm leading-6"><p>전날 자유일정: 미제공·고객 직접 결제·회사 부담 없음이 확인된 경우 원가 없음.</p><p>무료 공항 픽업: 회사 제공·청구 없음이어도 이동 원가가 발생할 수 있습니다.</p><p>고객 직접 결제 숙박: 예약 지원 여부와 회사가 부담하는 별도 항목은 각각 확인합니다.</p><p className="text-xs">설명용이며 원본·실제 계약을 변경하지 않습니다.</p></div>}
 {pending&&<div className="element-cost-mode-confirm" role="alert" data-quantity-unapplied="true"><p>{pending.mode==='ITEMIZED'?(['FORMULA','REFERENCE'].includes(String(fields.costMode))?'기존 계산 방식 대신 원가 항목별 계산을 사용할까요? 기존 규칙의 값은 보관합니다.':'보관된 원가 항목을 합계에 다시 포함할까요?'):'원가 방식을 바꾸면 현재 원가 항목의 합산 방식도 바뀝니다. 기존 값은 보관합니다.'}</p><div className="flex flex-wrap gap-2"><DatasetButton onClick={()=>applyMode(pending.mode,pending.add)}>확인하고 변경</DatasetButton><DatasetButton onClick={()=>setPending(null)}>취소</DatasetButton></div></div>}
 {fields.costMode==='FORMULA' &&type==='MOVEMENT'&&q('fuelCost','유류비 계산 규칙',fields.fuelCost,{MNT:'MNT',USD:'USD',KRW:'KRW'},value=>field('fuelCost',value))}
 {o.costs.map((c,i)=><details key={c.id} open={expandedCost===c.id||undefined} className="rounded-lg border border-slate-200 p-3"><summary className="cursor-pointer py-2 text-sm font-semibold">{c.name} · {c.handling==='OWN'?'별도 원가':c.handling==='INCLUDED_OTHER'?'다른 원가에 포함':c.handling==='NONE'?'원가 없음':'미정'}</summary><div className="mt-3 grid gap-3"><Label text="원가 항목명"><input aria-label={`원가 ${i+1} 이름`} className={control} maxLength={80} value={c.name} onChange={e=>cost(c.id,{name:e.target.value})}/></Label><Label text="항목 처리">{select(`원가 ${i+1} 처리`,c.handling,{OWN:'원가 있음 · 규칙',INCLUDED_OTHER:'다른 원가 항목에 포함',NONE:'원가 없음',DEFERRED:'미정'},v=>cost(c.id,{handling:v as OperationCost['handling'],includedInId:null}))}</Label>{c.handling==='INCLUDED_OTHER'?<Label text="포함할 원가 발생 항목"><select aria-label={`원가 ${i+1} 포함 대상`} className={control} value={c.includedInId??''} onChange={e=>cost(c.id,{includedInId:e.target.value||null})}><option value="">원가 항목 선택</option>{o.costs.filter(row=>row.id!==c.id).map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></Label>:c.handling==='OWN'?<>{q('cost-'+c.id,`${c.name} 단가·원가 규칙`,c.quantity,{MNT:'MNT',USD:'USD',KRW:'KRW'},quantity=>cost(c.id,{quantity}),false,{FUEL_COST:'현재 요소의 유류비 규칙'})}<Label text="계산 단위 · 실제 계산 전 확인">{select(`원가 ${i+1} 과금`,c.billing,{DEFERRED:'미정 · 계산 단위 선택',ONCE:'발생 1회',CUSTOMER:'해당 고객 1명당',ALL_PEOPLE:'고객+가이드 1명당',VEHICLE:'차량 1대당',ROOM:'객실당',NIGHT:'박당',ROOM_NIGHT:'객실 × 박'},v=>cost(c.id,{billing:v as OperationCost['billing']}))}</Label><details className="element-cost-advanced"><summary>공동 비용 나누기</summary><Label text="공통비 배분">{select(`원가 ${i+1} 배분`,c.allocation,{UNALLOCATED:'배분 없음 · 발생액만',EQUAL_CUSTOMER:'입력한 조별 고객 수 비례',WEIGHTS:'명시적 가중치'},v=>cost(c.id,{allocation:v as OperationCost['allocation']}))}</Label>{c.allocation==='WEIGHTS'&&<><p className="text-xs text-slate-500">실제 조 이름 대신 안정된 배분 키를 정의하고 추가 운영조건 탭의 시험 대상과 연결합니다.</p>{c.weights.map((w,j)=><div className="grid gap-2 sm:grid-cols-2" key={j}><input aria-label={`원가 ${i+1} 배분 키 ${j+1}`} className={control} value={w.key} onChange={e=>cost(c.id,{weights:c.weights.map((row,n)=>n===j?{...row,key:e.target.value}:row)})}/><input aria-label={`원가 ${i+1} 가중치 ${j+1}`} className={control} type="number" min="0" step="any" value={w.weight} onChange={e=>cost(c.id,{weights:c.weights.map((row,n)=>n===j?{...row,weight:Number(e.target.value)}:row)})}/><DatasetButton onClick={()=>cost(c.id,{weights:c.weights.filter((_,n)=>n!==j)})}>가중치 {j+1} 제거</DatasetButton></div>)}<DatasetButton onClick={()=>cost(c.id,{weights:[...c.weights,{key:`group${c.weights.length+1}`,weight:1}]})}>+ 배분 가중치</DatasetButton></>}</details></>:<p className="text-xs text-slate-500">이 항목은 수치를 0으로 만들어 합산하지 않습니다.</p>}<DatasetButton onClick={()=>patch({costs:o.costs.filter(row=>row.id!==c.id)})}>원가 항목 {i+1} 제거</DatasetButton></div></details>)}<DatasetButton disabled={o.costs.length>=30||!!pending} onClick={()=>requestMode('ITEMIZED',true)}>+ 회사 원가 추가</DatasetButton>{['NONE','DEFERRED'].includes(String(fields.costMode))&&<p className="text-xs text-amber-800">보관된 원가 항목은 현재 합계에 포함되지 않습니다. 계산에 사용하려면 ‘원가 입력’으로 바꿔주세요.</p>}</Card>);
}
