import {elementOperationsSchema,type CatalogQuantity} from '@tour/validation';
import {ElementDetailFields,type ElementDetailFieldsProps} from './ElementDetailFields';
import {ElementQuantityControl} from './ElementQuantityControl';

export function ElementParticipationFields(props:Omit<ElementDetailFieldsProps,'section'>){
 const parsed=elementOperationsSchema.safeParse(props.fields.operations);
 const operations=parsed.success?parsed.data:null;
 const rotation=props.type==='EXPERIENCE'&&props.fields.sessionMode==='ROTATION';
 const capacity=props.fields.capacity??operations?.capacity;
 const conflict=props.fields.capacity!=null&&operations?.capacity!=null&&JSON.stringify(props.fields.capacity)!==JSON.stringify(operations.capacity);
 const invalidOperations=props.fields.operations!==undefined&&!operations;
 function changeCapacity(value:unknown){
  if(invalidOperations)return;
  const quantity=value as CatalogQuantity;
  const next={...props.fields};
  if(rotation){if(quantity.mode==='UNSET')delete next.capacity;else next.capacity=quantity;}
  if(operations)next.operations={...operations,capacity:quantity.mode==='UNSET'?null:quantity};
  props.onChange(next);
 }
 const configured=props.fields.reservationRequired!==undefined||capacity!=null||(Array.isArray(props.fields.participationLimits)&&props.fields.participationLimits.length>0);
 return <details id="element-participation-settings" className="element-extra-settings">
  <summary>예약·참여 조건 <span>{rotation&&!capacity?'참여 정원 · 사용 전 확인':configured?'설정 있음':'필요할 때 설정'}</span></summary>
  <div className="mt-5 grid gap-5">
   <ElementDetailFields {...props} section="conditions" excludeKeys={[]} onlyKeys={['reservationRequired']}/>
   {(rotation||operations)&&<fieldset disabled={invalidOperations} className="m-0 min-w-0 border-0 p-0" id="element-field-capacity">
    <p className="mb-2 text-sm font-medium text-slate-600">참여 정원</p>
    <ElementQuantityControl field={{key:'capacity',label:'참여 정원',kind:'quantity',section:'specific',units:{PERSON:'명'},integer:true}} label="참여 정원" value={capacity??{mode:'UNSET'}} fields={props.fields} contextLabel={props.contextLabel} onChange={changeCapacity}/>
    {conflict&&<p role="alert" className="mt-2 text-sm text-amber-800">기존 활동 정원과 운영 정원이 다릅니다. 정원을 수정하면 두 곳에 같은 값이 적용됩니다. 수정 전 값은 그대로 보관합니다.</p>}
    {invalidOperations&&<p role="alert" className="mt-2 text-sm text-amber-800">기존 운영조건을 읽을 수 없어 정원 변경을 잠시 막았습니다. 추가 운영조건에서 확인해주세요.</p>}
   </fieldset>}
   {props.type==='EXPERIENCE'&&<ElementDetailFields {...props} section="specific" excludeKeys={[]} onlyKeys={['participationLimits']}/>}
  </div>
 </details>;
}
