export const CATALOG_UNITS:Record<string,{label:string;dimension:string;factor:number}>={
 COUNT_PER_PERSON:{label:'개수/명',dimension:'COUNT_PER_PERSON',factor:1},
 L:{label:'L',dimension:'FUEL',factor:1},ONE:{label:'비율',dimension:'SCALAR',factor:1},
 MIN:{label:'분',dimension:'TIME',factor:1},HOUR:{label:'시간',dimension:'TIME',factor:60},
 M:{label:'m',dimension:'DISTANCE',factor:1},KM:{label:'km',dimension:'DISTANCE',factor:1000},
 MNT:{label:'MNT',dimension:'MONEY_MNT',factor:1},USD:{label:'USD',dimension:'MONEY_USD',factor:1},KRW:{label:'KRW',dimension:'MONEY_KRW',factor:1},
 PERSON:{label:'명',dimension:'PERSON',factor:1},VEHICLE:{label:'대',dimension:'VEHICLE',factor:1},ROOM:{label:'객실',dimension:'ROOM',factor:1},NIGHT:{label:'박',dimension:'NIGHT',factor:1},COUNT:{label:'개수',dimension:'COUNT',factor:1},DAY:{label:'일',dimension:'DAY_OFFSET',factor:1},
 KM_PER_L:{label:'km/L',dimension:'EFFICIENCY_KM_PER_L',factor:1000},L_PER_100KM:{label:'L/100km',dimension:'EFFICIENCY_L_PER_100KM',factor:0.00001},MNT_PER_L:{label:'MNT/L',dimension:'PRICE_MNT_PER_L',factor:1},USD_PER_L:{label:'USD/L',dimension:'PRICE_USD_PER_L',factor:1},
};

export function convertCatalogUnit(amount:number,from:string,to:string){
 const a=CATALOG_UNITS[from],b=CATALOG_UNITS[to];
 if(!Number.isFinite(amount)||!a||!b||a.dimension!==b.dimension)throw Error('차원이 다르거나 등록된 단위 변환이 없습니다.');
 const result=amount*a.factor/b.factor;if(!Number.isFinite(result))throw Error('단위 변환 범위를 초과했습니다.');return result;
}
