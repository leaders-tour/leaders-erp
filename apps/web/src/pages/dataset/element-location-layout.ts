import {applicableElementFields,type ElementFields,type ElementField} from '@tour/validation';

const names:Record<string,[string,string,string]>={
 MEETING:['만나는 장소·시간','만나는 장소','미팅 소요시간'],BOARDING:['승하차 장소·시간','승하차 장소','승하차 소요시간'],
 MOVEMENT:['이동 구간·시간·거리','출발 장소','예상 이동시간'],MEAL:['식사 장소·시간','식사 장소','식사시간'],
 SIGHTSEEING:['관람 장소·시간','관람 장소','관람시간'],EXPERIENCE:['체험 장소·시간','체험 장소','체험시간'],
 LODGING_PROCEDURE:['숙소·수속 시간','숙소 위치','수속 소요시간'],OVERNIGHT:['숙소·숙박 기간','숙소 위치','숙박 소요시간'],
 FREE_REST:['자유시간·휴식 장소','활동 장소·지역','자유시간·휴식시간'],WAITING:['대기 장소·시간','대기 장소','예상 대기시간'],
};
export const locationSectionTitle=(type:string)=>names[type]?.[0]??'장소·시간';
export function locationLayout(type:string,action:string,fields:ElementFields){
 const all=applicableElementFields(type,action,fields);
 const path=type==='MOVEMENT'||(['SIGHTSEEING','EXPERIENCE'].includes(type)&&fields.locationShape==='PATH');
 const onBoard=type==='MEAL'&&fields.mealExecution==='ON_BOARD';
 const moved=new Set<string>();
 if(['SIGHTSEEING','EXPERIENCE'].includes(type))moved.add('locationShape');
 if(type==='MEAL')moved.add('mealExecution');
 if(['LODGING_PROCEDURE','OVERNIGHT'].includes(type))['lodgingMode','accommodationId'].forEach(k=>moved.add(k));
 if(type==='OVERNIGHT')['nights','stayBoundary','stayStartDay','stayStartClock','stayEndDay','stayEndClock'].forEach(k=>moved.add(k));
 if(['FREE_REST','WAITING'].includes(type))['endMode','endClock','rejoinRequired','rejoinLocation'].forEach(k=>moved.add(k));
 const lodging=['LODGING_PROCEDURE','OVERNIGHT'].includes(type);
 const main=all.filter(f=>(f.section==='location'||moved.has(f.key))&&f.key!=='endLocation'&&!(f.key==='startLocation'&&(onBoard||lodging))&&!(f.key==='duration'&&(type==='OVERNIGHT'||(['FREE_REST','WAITING'].includes(type)&&['CLOCK','CONNECTED'].includes(String(fields.endMode))))));
 if(path){const end=all.find(f=>f.key==='endLocation');if(end)main.splice(main.findIndex(f=>f.key==='startLocation')+1,0,end);}
 const order=['mealExecution','locationShape','lodgingMode','accommodationId','startLocation','endLocation','endMode','duration','distance','nights'];
 main.sort((a,b)=>(order.includes(a.key)?order.indexOf(a.key):100)-(order.includes(b.key)?order.indexOf(b.key):100));
 const relabel=(f:ElementField):ElementField=>({...f,label:f.key==='startLocation'?(path?'출발 장소':type==='BOARDING'?(action==='ALIGHT'?'내리는 장소':'타는 장소'):names[type]?.[1]??'활동 장소'):f.key==='endLocation'?'도착 장소':f.key==='duration'?names[type]?.[2]??f.label:f.key==='distance'?(type==='MOVEMENT'?'이동거리':'활동 코스 거리'):f.key==='locationShape'?'활동 장소 방식':f.key==='nights'?'숙박 박 수':f.label});
 const end=fields.endLocation as {mode?:string}|undefined;
 const legacy=all.filter(f=>(f.key==='endLocation'&&!path&&!onBoard&&end&&end.mode!=='SAME_START'&&end.mode!=='UNSET')||(f.key==='startLocation'&&lodging&&!!fields.startLocation)||(f.key==='startLocation'&&onBoard&&!!fields.startLocation&&(fields.startLocation as {mode?:string}|undefined)?.mode!=='MOVEMENT_START')||(f.key==='endLocation'&&onBoard&&end&&end.mode!=='MOVEMENT_END')||(f.key==='duration'&&fields.duration&&!main.some(m=>m.key==='duration')));
 return {path,onBoard,main:main.map(relabel),legacy,specific:all.filter(f=>f.section==='specific'&&!moved.has(f.key))};
}
