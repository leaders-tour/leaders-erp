import {gql,useQuery} from '@apollo/client';
import {ELEMENT_ACTION_TYPES,POSITION_MODES,catalogValueText,evaluateCatalogQuantity,type ElementActionType,type ElementFields} from '@tour/validation';
import type {WorkspaceSource} from '../../features/dataset/place-workspace';
import {locationLayout} from './element-location-layout';
const LOOKUPS=gql`query CustomerPhraseLodgings{catalogElementLookups}`;
export function ElementEditorSummary({name,type,action,fields,places}:{name:string;type:string;action:string;fields:ElementFields;places:WorkspaceSource[]}){
 const {data}=useQuery<{catalogElementLookups:{accommodations:Array<{id:string;name:string}>}}>(LOOKUPS,{skip:!['OVERNIGHT','LODGING_PROCEDURE'].includes(type)});
 const layout=locationLayout(type,action,fields);
 const activity=ELEMENT_ACTION_TYPES[type as ElementActionType];
 const rows=layout.main.filter(f=>['startLocation','endLocation','duration','distance','nights','endClock','lodgingMode'].includes(f.key)).map(field=>{
  const value=fields[field.key];let text='아직 설정하지 않음';
  if(field.kind==='quantity')text=(value as {mode?:string})?.mode==='DEFERRED'?'일정에서 결정':catalogValueText(evaluateCatalogQuantity(value,{units:field.units??{},rules:field.rules,min:field.min,integer:field.integer}));
  else if(field.kind==='position'){
   const p=value as {mode?:string;id?:string}|undefined;
   text=p?.mode==='FIXED'?(places.find(place=>place.id===p.id)?.content.name as string|undefined)??(p.id?'연결 장소 조회 필요':'장소 선택 필요'):p?.mode==='DEFERRED'?'일정에서 결정':POSITION_MODES[p?.mode as keyof typeof POSITION_MODES]??text;
  }else if(field.key==='lodgingMode')text=value==='FIXED'?data?.catalogElementLookups.accommodations.find(a=>a.id===fields.accommodationId)?.name??(fields.accommodationId?'연결 숙소 조회 필요':'숙소 선택 필요'):value==='DEFERRED'?'일정에서 결정':field.options?.[String(value)]??text;
  else if(value)text=String(value);
  return {key:field.key,label:field.label,text};
 });
 return <section className="element-input-summary" aria-label="현재 입력 요약"><p className="element-summary-eyebrow">현재 입력 요약</p><h2>{name.trim()||'새 일정요소'}</h2><p className="element-summary-type">{activity?.label??'활동 종류 선택 전'}{action&&` · ${(activity?.actions as Record<string,string>)?.[action]??action}`}</p>{rows.length>0&&<dl>{rows.map(row=><div key={row.key}><dt>{row.label}</dt><dd>{row.text}</dd></div>)}</dl>}<p className="element-summary-footnote">현재 편집 중인 내용입니다. 저장 전에는 원본에 반영되지 않습니다.</p></section>;
}
