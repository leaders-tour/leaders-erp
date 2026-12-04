import { AppSelect } from '../../components/AppSelect';
import {InlineElementQuantityControl} from './InlineElementQuantityControl';
import {ElementFormulaEditor} from './ElementFormulaEditor';
import {useEffect,useRef,useState} from 'react';
import {catalogValueText,convertCatalogUnit,evaluateCatalogQuantity,VALUE_STATE_LABEL,type ElementField,type CatalogQuantity,newFormulaRule,versionFormulaRule,validateFormula,formulaFieldCycles,type ElementFields} from '@tour/validation';
import {DatasetButton,datasetControlClass} from '../../features/dataset/ui';
const control=datasetControlClass+' !h-11 !w-full !min-w-0';
export interface ElementQuantityControlProps {field:ElementField;value:unknown;onChange:(value:unknown)=>void;label?:string;fields?:ElementFields;contextLabel?:string}
export function ElementQuantityControl(props:ElementQuantityControlProps){
 const units=Object.keys(props.field.units??{});
 return units.length>0&&units.every(unit=>['MIN','HOUR','M','KM','MNT','USD','KRW'].includes(unit))
  ?<InlineElementQuantityControl key={props.field.key} {...props}/>:<DialogElementQuantityControl {...props}/>;
}
function DialogElementQuantityControl({field,value,onChange,label=field.label,fields={},contextLabel='현재 원본 초안'}:ElementQuantityControlProps){
 const [open,setOpen]=useState(false),[draft,setDraft]=useState<CatalogQuantity>({mode:'UNSET'}),[notice,setNotice]=useState(''),[pendingUnit,setPendingUnit]=useState<string|null>(null);
 const dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null),stash=useRef<Record<string,CatalogQuantity>>({});
 useEffect(()=>{if(open){dialog.current?.showModal();return()=>{dialog.current?.close();trigger.current?.focus();};}},[open]);
 const options={units:field.units??{},rules:field.rules,min:field.min,integer:field.integer};
 const formulaIssues=draft.mode==='FORMULA'&&draft.formula?.definition?[...validateFormula(draft.formula.definition),...formulaFieldCycles({...fields,[field.key]:draft}).map(i=>i.message)]:[];
 const current=evaluateCatalogQuantity(value,options),result=evaluateCatalogQuantity(draft,options);
 function start(){const q=(value??{mode:'UNSET'}) as CatalogQuantity;stash.current={[q.mode]:q};setDraft(q);setNotice('');setPendingUnit(null);setOpen(true);}
 function mode(next:CatalogQuantity['mode']){stash.current[draft.mode]=draft;setNotice('');setPendingUnit(null);setDraft(stash.current[next]??{mode:next,...(['FIXED','REFERENCE','FORMULA'].includes(next)?{unit:Object.keys(field.units??{})[0]}:{}),...(next==='FIXED'?{amount:null}:next==='REFERENCE'?{rule:Object.keys(field.rules??{})[0]}:next==='FORMULA'?{formula:newFormulaRule(Object.keys(field.units??{})[0]??'MIN')}:{})});}
 function unit(next:string){
  if(draft.mode!=='FIXED'||draft.amount==null){setDraft(old=>({...old,unit:next,...(old.mode==='FORMULA'&&old.formula?.definition?{formula:{...old.formula,definition:{...old.formula.definition,outputUnit:next,exchange:null}}}:{})}));return;}
  try{const amount=convertCatalogUnit(draft.amount,draft.unit??'',next);setNotice(`${draft.amount} ${draft.unit} → ${amount} ${next} · 등록된 단위 변환`);setDraft(old=>({...old,unit:next,amount}));}
  catch{setPendingUnit(next);setNotice('등록된 변환이 없습니다. 숫자를 비우고 새 단위로 입력해야 합니다.');}
 }
 return <div className="grid gap-2"><div className="rounded-lg bg-slate-50 p-3"><p className="text-sm font-semibold text-slate-900">{current.state==='DEFERRED'?'일정에 넣을 때 결정':catalogValueText(current)}</p><p className="mt-1 text-xs text-slate-500">{VALUE_STATE_LABEL[current.state]}</p></div><button ref={trigger} type="button" className="min-h-11 rounded-lg border border-violet-200 px-3 text-sm font-medium text-violet-700 hover:bg-violet-50" onClick={start}>{label} 설정</button>
  {open&&<dialog ref={dialog} aria-label={`${label} 값·단위 설정`} className="m-auto max-h-[90vh] w-[calc(100%_-_24px)] max-w-7xl overflow-y-auto [&_button]:min-h-11 rounded-xl border border-slate-200 bg-slate-50 p-0 shadow-xl backdrop:bg-slate-900/30" onCancel={e=>{e.preventDefault();setOpen(false);}}>
   <div className="grid gap-5 p-5 sm:p-6"><header><p className="text-xs text-slate-500">일정요소 원본 편집 / 값·수식 설정 · {contextLabel}</p><h2 className="mt-2 text-xl font-semibold">{label}</h2><p className="mt-2 text-sm text-slate-500">설정은 현재 요소 초안에만 적용합니다. 원본 저장은 별도로 확인합니다.</p></header>
   <div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-2 text-sm">입력 방식<AppSelect aria-label={`${label} 입력 방식`} className={control} value={draft.mode} onChange={e=>mode(e.target.value as CatalogQuantity['mode'])}><option value="UNSET">미설정</option><option value="DEFERRED">일정에 넣을 때 결정</option><option value="NONE">해당 없음</option><option value="FIXED">고정값</option>{field.rules&&<option value="REFERENCE">참조값</option>}<option value="FORMULA">계산식</option></AppSelect></label>{draft.mode==='FORMULA'&&<label className="grid gap-2 text-sm">결과 단위<AppSelect aria-label={`${label} 단위`} className={control} value={draft.unit??''} onChange={e=>unit(e.target.value)}>{Object.entries(field.units??{}).map(([key,text])=><option key={key} value={key}>{text}</option>)}</AppSelect></label>}</div>
   {draft.mode==='FORMULA'?<ElementFormulaEditor rule={draft.formula??newFormulaRule(draft.unit??'MIN')} onChange={formula=>setDraft(old=>({...old,formula,unit:formula.definition?.outputUnit??old.unit}))} fields={fields} fieldKey={field.key}/>:(   <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]"><section className="grid min-w-0 gap-4 rounded-xl border border-slate-200 bg-white p-4"><h3 className="font-semibold">값 입력 방식</h3>
    {draft.mode==='FIXED'&&<label className="grid gap-2 text-sm">수치<input aria-label={`${label} 수치`} className={control} type="number" min={field.min??0} step={field.integer?1:'any'} value={draft.amount??''} onChange={e=>setDraft(old=>({...old,amount:e.target.value===''?null:Number(e.target.value)}))}/></label>}
    {draft.mode==='REFERENCE'&&<label className="grid gap-2 text-sm">대상·필드 규칙<AppSelect aria-label={`${label} 참조 규칙`} className={control} value={draft.rule??''} onChange={e=>setDraft(old=>({...old,rule:e.target.value}))}><option value="">참조 규칙 선택</option>{Object.entries(field.rules??{}).map(([key,text])=><option key={key} value={key}>{text}</option>)}</AppSelect></label>}
    {['FIXED','REFERENCE','FORMULA'].includes(draft.mode)&&<label className="grid gap-2 text-sm">단위<AppSelect aria-label={`${label} 단위`} className={control} value={draft.unit??''} onChange={e=>unit(e.target.value)}>{Object.entries(field.units??{}).map(([key,text])=><option key={key} value={key}>{text}</option>)}</AppSelect></label>}

    {['FIXED','REFERENCE','FORMULA'].includes(draft.mode)&&<label className="grid gap-2 text-sm">입력 근거 메모 · 선택<input aria-label={`${label} 입력 근거 메모`} className={control} maxLength={500} value={draft.sourceNote??''} onChange={e=>setDraft(old=>({...old,sourceNote:e.target.value}))}/></label>}
    {notice&&<p role={pendingUnit?'alert':'status'} className="text-sm leading-6 text-amber-900">{notice}</p>}{pendingUnit&&<div className="flex flex-wrap gap-2"><DatasetButton onClick={()=>{setDraft(old=>({...old,unit:pendingUnit,amount:null}));setPendingUnit(null);setNotice('수치를 비웠습니다. 새 단위의 숫자를 입력해주세요.');}}>수치 비우고 단위 변경</DatasetButton><DatasetButton onClick={()=>{setPendingUnit(null);setNotice('기존 단위와 수치를 유지했습니다.');}}>단위 변경 취소</DatasetButton></div>}
   </section><section className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4"><h3 className="font-semibold">값 상태 미리보기</h3><p className="w-fit rounded-full bg-violet-50 px-3 py-1 text-xs text-violet-700">요소 초안 · 저장되지 않음</p><p className="break-words text-2xl font-semibold text-violet-700">{catalogValueText(result)}</p><p className="text-sm font-medium">{VALUE_STATE_LABEL[result.state]}</p><p role="status" className="text-sm leading-6 text-slate-600">{result.message}</p><p className="text-xs leading-5 text-slate-500">미정·자료 없음·해당 없음은 숫자 0이 아닙니다. 실제 참조값은 요소의 ‘입력 내용 검사’에서 고정 원본 근거로 조회합니다.</p></section></div>
   )}
   {!!formulaIssues.length&&<p role="alert" className="text-sm text-rose-700">{formulaIssues.join(' · ')}</p>}
   <footer className="flex flex-wrap justify-end gap-3 border-t border-slate-200 pt-4"><DatasetButton onClick={()=>setOpen(false)}>값 설정 취소</DatasetButton><DatasetButton variant="primary" disabled={!!pendingUnit||formulaIssues.length>0||(draft.mode==='FORMULA'?!draft.formula?.definition:result.state==='CALCULATION_ERROR')} onClick={()=>{onChange(draft.mode==='FORMULA'&&draft.formula?{...draft,formula:versionFormulaRule((value as CatalogQuantity|undefined)?.formula??undefined,draft.formula)}:draft);setOpen(false);}}>요소 초안에 적용</DatasetButton></footer></div>
  </dialog>}
 </div>;
}
