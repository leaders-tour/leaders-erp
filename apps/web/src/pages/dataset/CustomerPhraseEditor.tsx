import {useEffect,useRef,useState} from 'react';
import {gql,useQuery} from '@apollo/client';
import {CUSTOMER_VARIABLES,customerVariables,renderCustomerTemplate,type CustomerVariable,type ElementFields} from '@tour/validation';
import {locationLayout,locationSectionTitle} from './element-location-layout';
import type {WorkspaceSource} from '../../features/dataset/place-workspace';
const LOOKUPS=gql`query CustomerPhraseLodgings{catalogElementLookups}`;
export function CustomerPhraseEditor({value,onChange,type,action,name,fields,places,placesLoading=false,placesFailed=false}:{value:string;onChange:(v:string)=>void;type:string;action:string;name:string;fields:ElementFields;places:WorkspaceSource[];placesLoading?:boolean;placesFailed?:boolean}){
 const editor=useRef<HTMLDivElement>(null),range=useRef<Range|null>(null),last=useRef<string|null>(null);const [error,setError]=useState('');
 const keys=customerVariables(type);
 function tokenNode(token:string,key:string){const chip=document.createElement('span');chip.dataset.token=token;chip.contentEditable='false';chip.className='customer-phrase-token';chip.textContent=CUSTOMER_VARIABLES[key as CustomerVariable]??key;chip.title=token;return chip;}
 useEffect(()=>{if(!editor.current||last.current===value)return;last.current=value;editor.current.replaceChildren();let pos=0;for(const m of value.matchAll(/\{\{([^{}]+)\}\}|\$\{([^{}]+)\}/g)){editor.current.append(document.createTextNode(value.slice(pos,m.index)));const raw=m[1]??m[2]!;const key=Object.hasOwn(CUSTOMER_VARIABLES,raw)?raw:Object.entries(CUSTOMER_VARIABLES).find(([,label])=>label===raw)?.[0];editor.current.append(key?tokenNode(m[0],key):document.createTextNode(m[0]));pos=m.index!+m[0].length;}editor.current.append(document.createTextNode(value.slice(pos)));range.current=null;},[value]);
 function serialize(node:Node):string{if(node instanceof HTMLElement&&node.dataset.token)return node.dataset.token;if(node.nodeType===Node.TEXT_NODE)return node.textContent??'';if(node.nodeName==='BR')return '\n';return Array.from(node.childNodes).map(serialize).join('');}
 function change(){if(!editor.current)return;const text=serialize(editor.current);last.current=text;setError(text.length>500?'문구는 500자 이내로 작성해주세요.':'');onChange(text);}
 function remember(){const s=window.getSelection();if(s?.rangeCount&&editor.current?.contains(s.anchorNode))range.current=s.getRangeAt(0).cloneRange();}
 function insert(key:CustomerVariable){if(!editor.current)return;const token=`{{${key}}}`;if(value.length+token.length>500){setError('문구는 500자 이내로 작성해주세요.');return;}editor.current.focus();const validRange=range.current&&editor.current.contains(range.current.commonAncestorContainer);const r=validRange?range.current!:document.createRange();if(!validRange){r.selectNodeContents(editor.current);r.collapse(false);}r.deleteContents();const chip=tokenNode(token,key);r.insertNode(chip);r.setStartAfter(chip);r.collapse(true);const selection=window.getSelection();selection?.removeAllRanges();selection?.addRange(r);range.current=r.cloneRange();change();}
 return <section className="customer-phrase-section grid gap-4 p-5" aria-label="고객 안내 문구"><div><h2>고객 안내 문구</h2><p className="mt-2 text-sm text-slate-500">고객에게 보여줄 문장을 쓰세요. 달라지는 정보는 아래 버튼으로 넣을 수 있습니다.</p></div>
 <div ref={editor} role="textbox" aria-label="요소 고객 기본문구" aria-multiline="true" contentEditable suppressContentEditableWarning className="customer-phrase-input" onInput={change} onKeyUp={remember} onMouseUp={remember} onBlur={remember} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();document.execCommand('insertText',false,'\n');}}} onPaste={e=>{e.preventDefault();document.execCommand('insertText',false,e.clipboardData.getData('text/plain'));}}/>
 <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-slate-500">일정 정보 넣기</span>{keys.map(key=><button type="button" className="customer-phrase-insert" key={key} onMouseDown={e=>e.preventDefault()} onClick={()=>insert(key)}>+ {CUSTOMER_VARIABLES[key]}</button>)}</div>
 {error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}

 </section>;
}

export function CustomerPhrasePreview({value,type,action,name,fields,places,placesLoading=false,placesFailed=false}:{value:string;type:string;action:string;name:string;fields:ElementFields;places:WorkspaceSource[];placesLoading?:boolean;placesFailed?:boolean}){
 const query=useQuery<{catalogElementLookups:{accommodations:Array<{id:string;name:string}>}}>(LOOKUPS,{skip:!['OVERNIGHT','LODGING_PROCEDURE'].includes(type)});
 const keys=customerVariables(type);const values:Partial<Record<CustomerVariable,string|number|null>>={activity:name.trim(),meal:type==='MEAL'?({BREAKFAST:'아침',LUNCH:'점심',DINNER:'저녁',SNACK:'간식'} as Record<string,string>)[action]:null};
 function place(key:string):string|null{const p=fields[key] as {mode?:string;id?:string}|undefined;if(p?.mode==='SAME_START')return key==='endLocation'?place('startLocation'):null;if(p?.mode!=='FIXED')return null;return String(places.find(row=>row.id===p.id)?.content.name??'')||null;}
 values.startPlace=place('startLocation');values.endPlace=place('endLocation');values.place=values.startPlace;
 if(fields.lodgingMode==='FIXED')values.lodging=query.data?.catalogElementLookups.accommodations.find(row=>row.id===fields.accommodationId)?.name??null;
 for(const key of ['duration','distance','nights'] as const){const q=fields[key] as {mode?:string;amount?:number|null;unit?:string}|undefined;if(q?.mode==='FIXED'&&typeof q.amount==='number'){
 const factor=key==='duration'?(q.unit==='HOUR'?60:q.unit==='MIN'?1:null):key==='distance'?(q.unit==='M'?.001:q.unit==='KM'?1:null):q.unit==='NIGHT'?1:null;
 if(factor!==null)values[key]=q.amount*factor;
 }}
 // A token from a previous activity remains visible but must not borrow unrelated values.
 const allowed=Object.fromEntries(keys.map(k=>[k,values[k]]));const preview=renderCustomerTemplate(value,allowed);
 const layout=locationLayout(type,action,fields);
 type Hint={label:string;status:string;reason:string;where?:string;target?:string};
 function missingHint(label:string):Hint{
  const key=Object.entries(CUSTOMER_VARIABLES).find(([,text])=>text===label)?.[0] as CustomerVariable|undefined;
  const hint=(status:string,reason:string,where?:string,target?:string):Hint=>({label,status,reason,where,target});
  if(!key||!keys.includes(key))return hint('문구 확인','현재 활동 유형에서 사용할 수 없는 값입니다. 문구에서 빼거나 입력 영역의 다른 정보로 바꿔주세요.','고객 안내 문구','.customer-phrase-input');
  if(key==='activity')return hint('입력 필요','활동 이름이 비어 있습니다. ‘어떤 활동인가요?’의 활동 이름을 문구에 사용합니다.','어떤 활동인가요? → 활동 이름','[aria-label="요소 내부 명칭"]');
  if(key==='meal')return hint('선택 필요','아침·점심·저녁·간식 중 어떤 식사인지 아직 고르지 않았습니다.','어떤 활동인가요? → 식사 구분','[aria-label="요소 세부 행동"]');
  if(key==='lodging'){
   const mode=fields.lodgingMode;
   if(mode==='DEFERRED')return hint('일정에서 결정','일정에 넣은 뒤 숙소를 선택하도록 설정했습니다. 지금은 숙소명을 비워둬도 됩니다.');
   if(mode==='LINKED')return hint('연결 후 확인','일정에서 연결한 숙박의 숙소명을 사용합니다. 이 화면에서는 아직 확인할 수 없습니다.');
   if(mode==='CONDITIONS')return hint('일정에서 결정','지역·등급 조건만 정해져 있습니다. 일정에 넣은 뒤 실제 숙소를 선택해주세요.');
   if(mode==='FIXED'&&fields.accommodationId){if(query.loading)return hint('불러오는 중','선택한 숙소의 이름을 불러오고 있습니다.');return hint('조회 확인',query.error?'숙소 목록을 불러오지 못했습니다. 잠시 후 다시 확인해주세요.':'선택한 숙소를 현재 목록에서 찾지 못했습니다. 숙소 원본을 확인해주세요.',`${locationSectionTitle(type)} → 숙소 원본`,'#element-field-accommodationId');}
   return hint('선택 필요','문구에 넣을 숙소가 아직 선택되지 않았습니다.',`${locationSectionTitle(type)} → ${mode==='FIXED'?'숙소 원본':'숙소 선택 방식'}`,`#element-field-${mode==='FIXED'?'accommodationId':'lodgingMode'}`);
  }
  let field=key==='place'||key==='startPlace'?'startLocation':key==='endPlace'?'endLocation':key;
  let setting=fields[field] as {mode?:string;id?:string;amount?:number|null}|undefined;
  if(setting?.mode==='SAME_START'){field='startLocation';setting=fields[field] as typeof setting;}
  const definition=[...layout.main,...layout.legacy].find(f=>f.key===field);
  const where=`${locationSectionTitle(type)} → ${definition?.label??label}`;
  const target=definition?`#element-field-${field}`:undefined;
  if(setting?.mode==='DEFERRED')return hint('일정에서 결정','일정에 넣은 뒤 입력하도록 설정했습니다. 지금은 비워둬도 됩니다.');
  if(['startLocation','endLocation'].includes(field)){
   const sources:Record<string,string>={PREVIOUS_END:'이전 일정의 종료 장소',NEXT_START:'다음 일정의 시작 장소',MOVEMENT_START:'연결 이동의 출발 장소',MOVEMENT_END:'연결 이동의 도착 장소',OVERNIGHT:'연결 숙박의 장소',ROUTE_START:'등록 경로의 출발 장소',ROUTE_END:'등록 경로의 도착 장소'};
   if(setting?.mode&&sources[setting.mode])return hint('연결 후 확인',`${sources[setting.mode]}를 쓰도록 설정했습니다. 연결 대상의 장소가 정해진 뒤 확인해주세요. 이 미리보기에서는 이름을 불러오지 않습니다.`);
   if(setting?.mode==='REGION')return hint('장소 선택 전','지역 범위만 정해져 있습니다. 일정에 넣은 뒤 실제 방문 장소를 선택해주세요.');
   if(setting?.mode==='FIXED'&&setting.id){if(placesLoading)return hint('불러오는 중','선택한 장소의 이름을 불러오고 있습니다.');return hint('조회 확인',placesFailed?'장소 목록을 불러오지 못했습니다. 잠시 후 다시 확인해주세요.':'선택한 장소를 현재 목록에서 찾지 못했습니다. 연결된 장소를 확인해주세요.',where,target);}
   return hint('선택 필요',setting?.mode==='FIXED'?'고정 장소 방식만 선택했고, 실제 장소는 아직 고르지 않았습니다.':'장소를 아직 정하지 않았습니다. 장소를 고르거나 ‘일정에 넣을 때 결정’을 선택해주세요.',where,target);
  }
  if(setting?.mode==='NONE')return hint('해당 없음','이 항목은 사용하지 않도록 설정했습니다. 문구에서도 이 값을 빼거나, 설정을 바꿔주세요.',where,target);
  if(key==='duration'&&!setting&&['CLOCK','CONNECTED'].includes(String(fields.endMode)))return hint('일정에서 결정','소요시간 대신 종료 시각이나 연결된 일정으로 끝나는 때를 정합니다. 일정에 넣은 뒤 시간을 확인해주세요.');
  if(setting?.mode==='REFERENCE'||setting?.mode==='FORMULA')return hint('계산 후 확인',setting.mode==='FORMULA'?'계산식으로 정하는 값입니다. 필요한 값을 채워 계산한 뒤 확인해주세요. 이 미리보기에서는 계산하지 않습니다.':'연결된 자료에서 가져오는 값입니다. 연결 대상과 값을 확인해주세요. 이 미리보기에서는 값을 불러오지 않습니다.',where,target);
  return hint('입력 필요',setting?.mode==='FIXED'&&typeof setting.amount==='number'?'입력한 단위를 미리보기에 사용할 수 없습니다. 값과 단위를 확인해주세요.':'아직 숫자가 입력되지 않았습니다. 값을 입력하거나 ‘일정에 넣을 때 결정’을 선택해주세요.',where,target);
 }
 const hints=preview.missing.map(missingHint);
 const attention=hints.filter(h=>['입력 필요','선택 필요','조회 확인','문구 확인'].includes(h.status)),later=hints.filter(h=>!attention.includes(h));
 function hintList(items:Hint[]){return <ul className="customer-phrase-hints" aria-label="아직 표시되지 않은 값">{items.map(hint=><li key={hint.label}><div className="customer-phrase-hint-heading"><strong>{hint.label}</strong><span>{hint.status}</span></div><p>{hint.reason}</p>{hint.where&&<div className="customer-phrase-hint-location"><span>{hint.where}</span>{hint.target&&<button type="button" onClick={()=>goTo(hint.target!)} aria-label={`${hint.label} 설정으로 이동`}>설정으로 이동 →</button>}</div>}</li>)}</ul>;}

 function goTo(selector:string){const node=document.querySelector<HTMLElement>(selector);if(!node)return;for(let parent=node.parentElement;parent;parent=parent.parentElement)if(parent instanceof HTMLDetailsElement)parent.open=true;node.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'center'});const control=node.matches('input,select,button,[contenteditable]')?node:node.querySelector<HTMLElement>('input,select,button');control?.focus({preventScroll:true});}

 return <section className="element-customer-preview" aria-label="고객 문구 미리보기"> <div className="customer-phrase-preview" aria-live="polite"><h3>고객에게 보일 문장</h3><p className="whitespace-pre-wrap mt-3">{preview.text||'문구를 입력하면 여기에 표시됩니다.'}</p>{attention.length>0&&<div className="mt-4"><p className="text-xs font-semibold">문구 확인 {attention.length}개</p>{hintList(attention)}</div>}{later.length>0&&<details className="customer-phrase-later"><summary>일정 연결·계산 후 확인할 정보 {later.length}개</summary>{hintList(later)}</details>}</div>
 <p className="text-xs text-slate-500">대괄호로 표시된 부분은 아직 문장에 넣을 값이 정해지지 않은 자리입니다. 이 미리보기로 기존 고객 문구가 바뀌지는 않습니다.</p>
 </section>;
}
