import { AppSelect } from '../../components/AppSelect';
import {useId,useRef,useState} from 'react';
import {catalogValueText,convertCatalogUnit,elementQuantitySchema,evaluateCatalogQuantity,formulaFieldCycles,newFormulaRule,validateFormula,versionFormulaRule,type CatalogQuantity} from '@tour/validation';
import {DatasetButton,datasetControlClass} from '../../features/dataset/ui';
import {ElementFormulaEditor} from './ElementFormulaEditor';
import type {ElementQuantityControlProps} from './ElementQuantityControl';

const control=datasetControlClass+' !h-11 !w-full !min-w-0';
type PendingChange={base:string;value:CatalogQuantity;message:string;button:string};
export function InlineElementQuantityControl({field,value,onChange,label=field.label,fields={}}:ElementQuantityControlProps){
 const id=useId(),panelId=id+'-advanced',hintId=id+'-hint';
 const parsed=elementQuantitySchema.safeParse(value??{mode:'UNSET'});
 const q:CatalogQuantity=parsed.success?parsed.data:{mode:'UNSET'};
 const stamp=JSON.stringify(value),units=field.units??{},firstUnit=Object.keys(units)[0]!;
 const options={units,rules:field.rules,min:field.min,integer:field.integer};
 const current=evaluateCatalogQuantity(value,options);
 const [chosenUnit,setChosenUnit]=useState(firstUnit),[notice,setNotice]=useState('');
 const [pending,setPending]=useState<PendingChange|null>(null);
 const [advanced,setAdvanced]=useState<{base:string;draft:CatalogQuantity}|null>(null);
 const [undo,setUndo]=useState<{value:unknown;expected:string}|null>(null);
 const stash=useRef<Partial<Record<CatalogQuantity['mode'],CatalogQuantity>>>({});
 const input=useRef<HTMLInputElement>(null),advancedButton=useRef<HTMLButtonElement>(null);
 const direct=parsed.success&&['FIXED','UNSET','DEFERRED'].includes(q.mode);
 const selectedUnit=q.mode==='FIXED'?q.unit??chosenUnit:chosenUnit;
 const sourceNote=q.sourceNote===undefined?{}:{sourceNote:q.sourceNote};
 function emit(next:CatalogQuantity,remember=false){
  if(remember)setUndo({value,expected:JSON.stringify(next)});
  else setUndo(old=>old?.expected===stamp?{...old,expected:JSON.stringify(next)}:null);
  onChange(next);
 }
 function changeNumber(text:string){
  setNotice('');setPending(null);
  emit(q.mode==='FIXED'?{...q,unit:selectedUnit,amount:text===''?null:Number(text)}:{mode:'FIXED',amount:text===''?null:Number(text),unit:selectedUnit,...sourceNote});
 }
 function changeUnit(next:string){
  setNotice('');
  if(next===selectedUnit)return;
  if(q.mode!=='FIXED'){setChosenUnit(next);return;}
  if(q.amount==null){emit({...q,unit:next});return;}
  try{const amount=convertCatalogUnit(q.amount,q.unit??'',next);emit({...q,unit:next,amount});setNotice(`${q.amount} ${units[q.unit??'']??q.unit} → ${amount} ${units[next]}`);}
  catch{setPending({base:stamp,value:{...q,unit:next,amount:null},message:'통화 간 금액은 자동 환산하지 않습니다. 기존 금액을 비우고 새 통화로 입력할까요?',button:'금액 비우고 통화 변경'});}
 }
 function requestMode(mode:'FIXED'|'DEFERRED'){
  const next:CatalogQuantity=mode==='FIXED'?{mode,amount:null,unit:q.unit&&Object.hasOwn(units,q.unit)?q.unit:chosenUnit,...sourceNote}:{mode,...sourceNote};
  if(q.mode===mode)return;
  if(q.mode==='UNSET'||q.mode==='DEFERRED'){emit(next,true);return;}
  setPending({base:stamp,value:next,message:mode==='FIXED'?'현재 참조·계산식 또는 해당 없음 설정을 숫자 입력으로 바꿀까요? 숫자는 새로 입력합니다.':'현재 값이나 규칙을 빼고 일정에 넣을 때 결정하도록 바꿀까요?',button:mode==='FIXED'?'숫자 입력으로 바꾸기':'일정에서 결정으로 바꾸기'});
 }
 function toggleAdvanced(){
  setPending(null);setNotice('');
  if(advanced){setAdvanced(null);return;}
  stash.current={[q.mode]:q};setAdvanced({base:stamp,draft:q});
 }
 function changeMode(mode:CatalogQuantity['mode']){
  if(!advanced)return;
  stash.current[advanced.draft.mode]=advanced.draft;
  const unit=q.unit&&Object.hasOwn(units,q.unit)?q.unit:chosenUnit;
  const next=stash.current[mode]??{mode,...sourceNote,...(mode==='FIXED'?{unit,amount:null}:mode==='REFERENCE'?{unit,rule:Object.keys(field.rules??{})[0]}:mode==='FORMULA'?{unit,formula:newFormulaRule(unit)}:{})};
  setAdvanced({...advanced,draft:next});
 }
 function patchDraft(patch:Partial<CatalogQuantity>){setAdvanced(old=>old?{...old,draft:{...old.draft,...patch}}:old);}
 const draft=advanced?.draft;
 const result=draft?evaluateCatalogQuantity(draft,options):null;
 const formulaIssues=draft?.mode==='FORMULA'&&draft.formula?.definition?[...validateFormula(draft.formula.definition),...formulaFieldCycles({...fields,[field.key]:draft}).map(issue=>issue.message)]:[];
 const stale=advanced!==null&&advanced.base!==stamp;
 const canApply=!!draft&&!stale&&formulaIssues.length===0&&result?.state!=='CALCULATION_ERROR'&&(draft.mode!=='FORMULA'||!!draft.formula?.definition);
 function applyAdvanced(){
  if(!draft||!canApply)return;
  const next=draft.mode==='FORMULA'&&draft.formula?{...draft,formula:versionFormulaRule(q.formula??undefined,draft.formula)}:draft;
  emit(next,true);setAdvanced(null);advancedButton.current?.focus();
 }
 return <div className="element-quantity-inline" data-quantity-unapplied={!!pending||!!advanced&&(stale||JSON.stringify(advanced.draft)!==JSON.stringify(q))?"true":undefined}>
  {direct?<div className="element-quantity-entry">
   <label htmlFor={id+'-number'}><span>값</span><input ref={input} id={id+'-number'} aria-label={`${label} 수치`} aria-describedby={hintId} aria-invalid={current.state==='CALCULATION_ERROR'} disabled={!!advanced||!!pending} className={control} type="number" min={field.min??0} max={10000000} step={field.integer?1:'any'} placeholder={q.mode==='DEFERRED'?'일정에서 결정':'숫자 입력'} value={q.mode==='FIXED'?q.amount??'':''} onChange={e=>changeNumber(e.target.value)}/></label>
   <label><span>단위</span><AppSelect aria-label={`${label} 단위`} className={control} disabled={!!advanced||!!pending} value={selectedUnit} onChange={e=>changeUnit(e.target.value)}>{!Object.hasOwn(units,selectedUnit)&&<option value={selectedUnit}>기존 단위 · 확인 필요</option>}{Object.entries(units).map(([key,text])=><option key={key} value={key}>{text}</option>)}</AppSelect></label>
  </div>:<div className="element-quantity-current"><div><span>{q.mode==='FORMULA'?'계산식 사용 중':q.mode==='REFERENCE'?'연결된 값 사용 중':q.mode==='NONE'?'해당 없음':'기존 값 확인 필요'}</span><p>{q.mode==='REFERENCE'?(field.rules?.[q.rule??'']??'기존 참조 규칙'):catalogValueText(current)}</p></div><DatasetButton disabled={!!advanced||!!pending||!parsed.success} onClick={()=>requestMode('FIXED')}>숫자로 바꾸기</DatasetButton></div>}
  <p id={hintId} role={current.state==='CALCULATION_ERROR'?'alert':undefined} className={current.state==='CALCULATION_ERROR'?'element-quantity-error':'element-quantity-hint'}>{current.state==='CALCULATION_ERROR'?current.message:q.mode==='DEFERRED'?'지금은 비워둬도 됩니다. 숫자를 입력하면 이 활동의 기본값이 됩니다.':q.mode==='FIXED'&&q.amount===null?'값을 비웠습니다. 0으로 계산하지 않습니다.':direct?'숫자를 입력하면 현재 초안에 반영됩니다. 원본 저장은 별도입니다.':'현재 규칙을 유지합니다. 변경하려면 아래 설정을 펼치세요.'}</p>
  <div className="element-quantity-actions">
   {q.mode!=='DEFERRED'&&<DatasetButton disabled={!!advanced||!!pending||!parsed.success} onClick={()=>requestMode('DEFERRED')}>일정에서 결정</DatasetButton>}
   <button ref={advancedButton} type="button" aria-expanded={!!advanced} aria-controls={panelId} disabled={!parsed.success} onClick={toggleAdvanced}>{field.rules?'계산식·참조 설정':'계산식·기타 설정'}<svg viewBox="0 0 16 16" aria-hidden="true" className={advanced?'is-open':''}><path d="m4 6 4 4 4-4"/></svg></button>
   {undo?.expected===stamp&&<DatasetButton disabled={!!advanced||!!pending} onClick={()=>{onChange(undo.value);setUndo(null);setNotice('이전 설정으로 되돌렸습니다.');}}>이전 설정으로 되돌리기</DatasetButton>}
  </div>
  {notice&&<p role="status" className="element-quantity-hint">{notice}</p>}
  {pending&&<div className="element-quantity-confirm" role="alert"><p>{pending.message}</p>{pending.base!==stamp&&<p>값이 바뀌었습니다. 취소한 뒤 다시 선택해주세요.</p>}<div><DatasetButton disabled={pending.base!==stamp} onClick={()=>{emit(pending.value,true);setPending(null);requestAnimationFrame(()=>input.current?.focus());}}>{pending.button}</DatasetButton><DatasetButton onClick={()=>setPending(null)}>취소</DatasetButton></div></div>}
  {advanced&&draft&&<section id={panelId} className="element-quantity-advanced" aria-label={`${label} 계산식·참조 설정`}>
   <p className="element-quantity-hint">여기서 바꾼 설정은 ‘초안에 적용’을 눌러야 반영됩니다.</p>
   <label className="grid gap-2 text-sm">값을 정하는 방법<AppSelect className={control} aria-label={`${label} 입력 방식`} value={draft.mode} onChange={e=>changeMode(e.target.value as CatalogQuantity['mode'])}><option value="FIXED">숫자 직접 입력</option>{(field.rules||draft.mode==='REFERENCE')&&<option value="REFERENCE">연결된 값 가져오기</option>}<option value="FORMULA">계산식 사용</option><option value="DEFERRED">일정에서 결정</option><option value="NONE">해당 없음</option><option value="UNSET">미설정</option></AppSelect></label>
   {draft.mode==='FIXED'&&<p className="element-quantity-hint">적용한 뒤 위의 숫자 입력칸에서 수정하세요.</p>}
   {draft.mode==='REFERENCE'&&<label className="grid gap-2 text-sm">가져올 값<AppSelect className={control} aria-label={`${label} 참조 규칙`} value={draft.rule??''} onChange={e=>patchDraft({rule:e.target.value})}><option value="">선택해주세요</option>{draft.rule&&!Object.hasOwn(field.rules??{},draft.rule)&&<option value={draft.rule}>기존 참조 · 확인 필요</option>}{Object.entries(field.rules??{}).map(([key,text])=><option key={key} value={key}>{text}</option>)}</AppSelect></label>}
   {['REFERENCE','FORMULA'].includes(draft.mode)&&<label className="grid gap-2 text-sm">결과 단위<AppSelect className={control} aria-label={`${label} 결과 단위`} value={draft.unit??firstUnit} onChange={e=>patchDraft({unit:e.target.value,...(draft.mode==='FORMULA'&&draft.formula?.definition?{formula:{...draft.formula,definition:{...draft.formula.definition,outputUnit:e.target.value,exchange:null}}}:{})})}>{Object.entries(units).map(([key,text])=><option key={key} value={key}>{text}</option>)}</AppSelect></label>}
   {draft.mode==='FORMULA'&&<div className="element-quantity-formula"><ElementFormulaEditor rule={draft.formula??newFormulaRule(draft.unit??firstUnit)} onChange={formula=>patchDraft({formula,unit:formula.definition?.outputUnit??draft.unit})} fields={fields} fieldKey={field.key}/></div>}
   <label className="grid gap-2 text-sm">입력 근거 메모 · 선택<input className={control} aria-label={`${label} 입력 근거 메모`} maxLength={500} value={draft.sourceNote??''} onChange={e=>patchDraft({sourceNote:e.target.value})}/></label>
   {result&&<p className="element-quantity-hint">{catalogValueText(result)} · {result.message}</p>}
   {formulaIssues.length>0&&<p role="alert" className="element-quantity-error">{formulaIssues.join(' · ')}</p>}
   {stale&&<p role="alert" className="element-quantity-error">원래 값이 바뀌었습니다. 취소한 뒤 다시 설정해주세요.</p>}
   <div className="element-quantity-actions"><DatasetButton variant="primary" disabled={!canApply} onClick={applyAdvanced}>초안에 적용</DatasetButton><DatasetButton onClick={()=>{setAdvanced(null);advancedButton.current?.focus();}}>취소</DatasetButton></div>
  </section>}
 </div>;
}
