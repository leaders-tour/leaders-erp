export interface RateAmount {priceState:string;price:number|null;currency:string}
export function accommodationRateAmount(row:RateAmount):string {
    if(row.priceState==='UNSUPPORTED_FILTER')return '적용 요금 확인 필요';
    if(row.priceState==='SEASON_NOT_SELECTED')return '시즌을 선택해주세요';
    if(row.priceState==='VALUE_MISSING')return '요금 미등록';
    if(row.priceState!=='VALUE_PRESENT'||row.price==null||!Number.isFinite(row.price))return '요금 상태 확인 필요';
    return `${row.price.toLocaleString('ko-KR')} ${row.currency||'통화 미확인'}`;
}
export function accommodationRateUnit(unit:string|null):string {
    if(!unit)return '단위 미지정';
    return ({PER_ROOM:'객실당',PER_PERSON:'인당'} as Record<string,string>)[unit]??'단위 확인 필요';
}
