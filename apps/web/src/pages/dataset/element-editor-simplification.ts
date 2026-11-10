import {ELEMENT_ACTION_TYPES,type ElementActionType,type ElementFields,requiredElementFields} from '@tour/validation';

export function completeSingleAction(type:string,action:string){
  if(action)return action;
  const actions=Object.keys(ELEMENT_ACTION_TYPES[type as ElementActionType]?.actions??{});
  return actions.length===1?actions[0]!:action;
}
export function elementSaveReason(existing:boolean,reason:string){
  return existing||reason.trim()?reason:'새 일정요소 등록';
}
export function requiredActivityKeys(type:string,action:string,fields:ElementFields){
  return new Set(requiredElementFields(type,action,fields));
}
export const fuelDetailKeys=['fuelEfficiency','fuelType','fuelUnitPrice'];
export function usesFuelDetails(fields:ElementFields):boolean{
  if(fields.costMode==='FORMULA'||fuelDetailKeys.some(k=>Object.hasOwn(fields,k)))return true;
  const visit=(value:unknown):boolean=>{
    if(!value||typeof value!=='object')return false;
    if(Array.isArray(value))return value.some(visit);
    const row=value as Record<string,unknown>;
    return row.rule==='FUEL_COST'||fuelDetailKeys.includes(String(row.fieldKey))||Object.values(row).some(visit);
  };
  return visit(fields);
}
