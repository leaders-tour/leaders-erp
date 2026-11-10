/** Literal tokens only: never evaluate JavaScript or infer missing values. */
export const CUSTOMER_VARIABLES={startPlace:'출발 장소',endPlace:'도착 장소',place:'활동 장소',lodging:'숙소명',activity:'활동 이름',meal:'식사 구분',duration:'소요시간(분)',distance:'거리(km)',nights:'박 수',destination:'연결 이동 도착지'} as const;
export type CustomerVariable=keyof typeof CUSTOMER_VARIABLES;
export function customerVariables(type:string){
 const keys:CustomerVariable[]=['activity'];
 if(type==='MOVEMENT')keys.push('startPlace','endPlace','distance');
 else if(['OVERNIGHT','LODGING_PROCEDURE'].includes(type))keys.push('lodging');
 else if(type)keys.push('place');
 if(type==='MEAL')keys.push('meal');
 if(type==='OVERNIGHT')keys.push('nights');else if(type)keys.push('duration');
 return keys;
}
export function renderCustomerTemplate(text:string,values:Partial<Record<CustomerVariable,string|number|null>>){
 const missing:string[]=[];
 const result=text.replace(/\{\{([^{}]+)\}\}|\$\{([^{}]+)\}/g,(token,a,b)=>{
  const raw=a??b;const key=(Object.hasOwn(CUSTOMER_VARIABLES,raw)?raw:Object.entries(CUSTOMER_VARIABLES).find(([,label])=>label===raw)?.[0]) as CustomerVariable|undefined;
  const value=key?values[key]:undefined;
  if(value===undefined||value===null||value===''){const label=key?CUSTOMER_VARIABLES[key]:raw;missing.push(label);return `[${label} 미정]`;}
  return String(value);
 });
 return {text:result,missing:[...new Set(missing)]};
}
