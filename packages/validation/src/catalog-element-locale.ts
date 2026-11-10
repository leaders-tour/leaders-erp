import type {ElementFields} from './catalog-element-fields';
import type {CatalogValueResult} from './catalog-value';

export interface ElementLocaleReference {
  exists:boolean; id:string; version?:number; name?:string;
  country?:string|null; timezone?:string|null;
}
export type ElementLocaleResult=CatalogValueResult&{textValue?:string};

// Defaults are draft-only. Explicit rules (including DEFERRED) are never replaced.
export function withElementLocaleDefaults(fields:ElementFields):ElementFields {
  return {...fields,...(fields.countryRule===undefined?{countryRule:'AUTO'}:{}),...(fields.timezoneRule===undefined?{timezoneRule:'AUTO'}:{})};
}

export function confirmedPlaceLocale(content:Record<string,unknown>) {
  const parent=content.countryParent as {id?:unknown;version?:unknown}|null;
  const confirmed=content.countryOrigin==='DIRECT'||content.countryOrigin==='PARENT'&&typeof parent?.id==='string'&&Number.isInteger(parent.version)&&Number(parent.version)>0;
  const country=confirmed&&typeof content.country==='string'&&content.country.trim()?content.country.trim():null;
  // Never infer a zone from a country, coordinates, or the browser's own zone.
  let timezone:string|null=null;
  if(content.timezoneOrigin==='DIRECT'&&typeof content.timezone==='string'&&content.timezone.trim()){
    try {new Intl.DateTimeFormat('en',{timeZone:content.timezone});timezone=content.timezone;} catch {/* Unverified zone stays unknown. */}
  }
  return {country,timezone};
}

export function elementLocaleValue(key:'countryRule'|'timezoneRule',fields:ElementFields,positions:Record<string,ElementLocaleReference>={}):ElementLocaleResult|null {
  const rule=fields[key],label=key==='countryRule'?'국가':'시간대';
  const result=(state:CatalogValueResult['state'],message:string,textValue?:string,ref?:ElementLocaleReference):ElementLocaleResult=>({state,amount:null,unit:null,conversion:null,textValue,message,origin:ref?{kind:'PINNED_CATALOG',id:ref.id,version:ref.version,field:key==='countryRule'?'country':'timezone'}:{kind:'PLACEMENT_RULE',field:String(rule)}});
  if(rule==='DEFERRED')return result('DEFERRED','일정에 넣을 때 결정하도록 설정되어 있습니다.');
  const zones:Record<string,string>={ULAANBAATAR:'Asia/Ulaanbaatar',HOVD:'Asia/Hovd',SEOUL:'Asia/Seoul',UTC:'UTC'};
  if(key==='timezoneRule'&&typeof rule==='string'&&zones[rule])return {...result('VALUE','직접 설정한 시간대를 유지합니다.',zones[rule]),origin:{kind:'DIRECT'}};
  if(!['AUTO','PLACE','REGION'].includes(String(rule)))return null;
  const start=fields.startLocation as {mode?:string}|undefined;
  const region=key==='countryRule'&&rule==='REGION';
  if(!region&&start?.mode!=='FIXED')return result('DEFERRED',`활동 장소가 정해지면 ${label}를 확인합니다.`);
  const ref=positions[region?'regionCondition':'startLocation'];
  if(!ref?.exists)return result('DEFERRED',`연결한 ${region?'지역':'장소'}의 ${label}를 확인하지 못했습니다.`);
  const value=key==='countryRule'?ref.country:ref.timezone;
  const source=`${ref.name|| (region?'연결 지역':'연결 장소')}${ref.version?` · v${ref.version}`:''}`;
  return value?result('VALUE',`${source}에서 가져왔습니다.`,value,ref):result('DEFERRED',`${source}에 확인된 ${label} 정보가 없습니다.`,undefined,ref);
}
