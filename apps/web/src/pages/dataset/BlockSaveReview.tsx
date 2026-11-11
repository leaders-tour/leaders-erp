import {resolveBlockTime,blockTimeSchema} from '@tour/validation';
import type {BlockDraft} from '../../features/dataset/block-time';
const labels:Record<string,string>={name:'이름',timezone:'시간대',baseDate:'기준 날짜',dayCount:'일수',groups:'조 편성·참여·장소',resources:'자원',analysis:'계산·고객 표시',applications:'세트 하위 활동',movement:'활동 사이 이동',duration:'소요시간',durationMinutes:'소요시간(분)',participants:'참여',cost:'원가',amount:'금액',currency:'통화',count:'인원',text:'문구',customer:'고객 문구',locations:'장소',startPlaceId:'출발 장소',endPlaceId:'도착 장소',items:'항목',assignments:'배정',members:'멤버',targets:'참여 대상',segments:'분리 구간',label:'이름',start:'시작',end:'종료',mode:'방식',minute:'자정부터 분',day:'일차',anchorExecutionId:'연결 활동',edge:'연결 지점',offsetMinutes:'전후 간격(분)',value:'값',fieldKey:'항목',overrideValue:'이번 블록 값',hasOverride:'개별 지정',adoptedVersionNumber:'참조 버전',sourceFieldPath:'원본 항목',NAME:'이름',CUSTOMER_TEXT:'고객 문구',COST:'원가',DURATION:'소요시간',START_TIME:'시작 시각',PARTICIPANTS:'참여',RESOURCES:'자원',kind:'구분',enabled:'사용',memberIds:'참여자',groupId:'조',executionId:'활동 실행',placementKey:'활동 배치'};
const format=(v:unknown):string=>v===undefined?'없음':v===null?'미정':typeof v==='boolean'?(v?'예':'아니요'):typeof v==='object'?(Array.isArray(v)?v.map(format).join(' / ')||'없음':Object.entries(v).map(([k,x])=>`${labels[k]??k}: ${format(x)}`).join(' · ')):String(v)||'빈 값';
export function BlockSaveReview({before,after,names}:{before:BlockDraft;after:BlockDraft;names:Record<string,string>}){
 const changes:Array<{name:string;before:string;after:string}>=[];
 const add=(name:string,a:unknown,b:unknown)=>{if(JSON.stringify(a)!==JSON.stringify(b))changes.push({name,before:format(a),after:format(b)});};
 add('블록 이름',before.name,after.name);
 const times=(d:BlockDraft)=>blockTimeSchema.safeParse(d.definition).success?resolveBlockTime(d.definition):[];
 const oldTimes=times(before),newTimes=times(after),time=(r:typeof oldTimes[number]|undefined)=>r?`${r.startLabel} → ${r.endLabel} · ${r.durationMinutes??'미정'}분`:'없음';
 const itemName=(i:BlockDraft['items'][number])=>names[i.clientKey]??String(i.fields.find(f=>f.fieldKey==='NAME'&&f.hasOverride)?.overrideValue??'기존 활동');
 for(const old of before.items)if(!after.items.some(i=>i.clientKey===old.clientKey))changes.push({name:itemName(old),before:'구성에 포함',after:'이 블록에서 제외'});
 for(const item of after.items){const old=before.items.find(i=>i.clientKey===item.clientKey),name=itemName(item);
  if(!old)changes.push({name,before:'없음',after:'활동 추가'});
  add(name+' · 시간',time(oldTimes.find(r=>r.placementKey===item.clientKey)),time(newTimes.find(r=>r.placementKey===item.clientKey)));
  const oldEvent=before.definition.events.find(e=>e.placementKey===item.clientKey),newEvent=after.definition.events.find(e=>e.placementKey===item.clientKey);
  if(oldEvent&&newEvent){add(name+' · 시작 기준',oldEvent.start,newEvent.start);add(name+' · 종료 기준',oldEvent.end,newEvent.end);}
  if(old){add(name+' · 연결 원본',`${old.childEntityId} v${old.childVersionNumber}`,`${item.childEntityId} v${item.childVersionNumber}`);add(name+' · 구성 순서',before.items.indexOf(old)+1,after.items.indexOf(item)+1);}
  for(const k of new Set([...(old?.fields??[]),...item.fields].map(f=>f.fieldKey)))add(name+' · '+(labels[k]??k),old?.fields.find(f=>f.fieldKey===k),item.fields.find(f=>f.fieldKey===k));
 }
 // Include every remaining saved definition section, not only the visible time bars.
 for(const k of new Set([...Object.keys(before.definition),...Object.keys(after.definition)])){if(['events','schemaVersion'].includes(k))continue;add(labels[k]??k,(before.definition as unknown as Record<string,unknown>)[k],(after.definition as unknown as Record<string,unknown>)[k]);}
 return <section aria-label="저장할 변경 내용" className="grid gap-3"><h3 className="font-semibold">저장할 변경 내용 · {changes.length}건</h3><p className="text-xs text-slate-500">저장된 버전과 비교합니다. 되돌린 변경은 포함하지 않습니다.</p>{changes.length?<div className="grid max-h-96 gap-2 overflow-y-auto">{changes.map((c,i)=><article key={i} className="grid gap-2 rounded-lg border border-slate-200 bg-white p-3 text-sm"><strong>{c.name}</strong><div className="grid gap-2 sm:grid-cols-2"><p className="break-words text-slate-500">변경 전<br/>{c.before}</p><p className="break-words text-violet-800">변경 후<br/>{c.after}</p></div></article>)}</div>:<p>저장할 내용 변경이 없습니다.</p>}</section>;
}
