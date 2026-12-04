import {EditActionLabel} from '../../components/EditActionLabel';
import { AppSelect } from '../../components/AppSelect';
import { RefreshButton } from '../../components/RefreshButton';
import {DatasetSearchSection, DatasetSearchInput} from '../../features/dataset/DatasetSearchSection';
import {gql,useQuery} from '@apollo/client';
import {useEffect,useRef,useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {ELEMENT_ACTION_TYPES,ELEMENT_FIELDS,POSITION_MODES,usageCanonical,TEMPORARY_STATES,type CatalogElementDefinition} from '@tour/validation';
import {JourneyDialog} from './JourneyDialog';
import {JourneyIcon} from './JourneyIcon';
import {useAuth} from '../../features/auth/context';
import {useCatalogWorkspaceCommands} from '../../features/dataset/catalog-workspace-hooks';
import { DatasetTable, DatasetTableContent, type DatasetColumn, DatasetButton,DatasetPageHeader,datasetControlClass} from '../../features/dataset/ui';
const LIST=gql`query TemporaryElements{catalogTemporaryElements}`;
const DETAIL=gql`query TemporaryElement($id:ID!){catalogTemporaryElement(id:$id)}`;
const card='temp-panel',control=datasetControlClass+' !h-11 !w-full !min-w-0';
type Status=keyof typeof TEMPORARY_STATES;
interface Filter {search:string;status:string;requester:string;type:string;sort:string;min:string;max:string;locationMode:string;costMode:string;}
const emptyFilter:Filter={search:'',status:'PENDING',requester:'',type:'',sort:'recent',min:'',max:'',locationMode:'',costMode:''};
interface RequestRow {id:string;code:string;name:string;type:string;status:Status;revision:number;requester:{id:string;name:string};creationReason:string;submittedVersion:number|null;updatedAt:string;provenance:unknown;summary:{minutes:number|null;locationMode:string;costMode:string};}
interface Detail {elementId:string;status:Status;revision:number;requesterEmployeeId:string;requester:{id:string;name:string};creationReason:string;submittedVersion:number|null;approvedVersion:number|null;submittedHash:string|null;version:number;currentVersion:number;contentHash:string;content:{name:string;customerText?:string;defaultPlaceId?:string;elementDefinition:CatalogElementDefinition};canEdit:boolean;canReview:boolean;provenance:{source:{id:string;version:number;name:string};owner:{scope:string;kind:string;id:string|null;version:number|null;placementPath:string[];label:string;draft:boolean};used:{event:unknown;memberCount:number|null};excluded:string[];references:Array<{fieldPath:string;referenceKind:string;referenceEntityId:string;referenceVersionNumber:number}>};currentOrigin:{sourceVersion?:number;sourceChanged?:boolean;ownerChanged?:boolean;unavailable?:boolean};comparison:Array<{key:string;label:string;original:unknown;used:unknown;submitted:unknown;changed:boolean}>;events:Array<{id:string;action:string;status:Status;versionNumber:number;note:string;actor:{name:string};recordedAt:string}>;}
function value(v:unknown,key?:string):string {const field=ELEMENT_FIELDS.find(f=>f.key===key);if(typeof v==='string'&&field?.options?.[v])return field.options[v]!;if(v===null||v===undefined)return '미설정';if(v&&typeof v==='object'){const q=v as {mode?:string;amount?:number|null;unit?:string;rule?:string};if(q.mode==='DEFERRED')return '일정마다 지정';if(field?.kind==='position'){const p=v as {mode?:string;id?:string};return `${POSITION_MODES[p.mode as keyof typeof POSITION_MODES]??p.mode??'미설정'}${p.id?' · '+p.id:''}`;}if(q.mode==='FIXED')return q.amount==null?'미정':`${q.amount}${q.unit==='MIN'?'분':q.unit==='HOUR'?'시간':q.unit??''}`;if(q.mode==='REFERENCE')return `참조 규칙 · ${q.rule??''}`;return JSON.stringify(v);}return String(v);}
function actorType(type:string){return ELEMENT_ACTION_TYPES[type as keyof typeof ELEMENT_ACTION_TYPES]?.label??type;}
const when=(s:string)=>new Date(s).toLocaleString('ko-KR');
export function DatasetTemporaryElementsPage(){
 const {employee}=useAuth(),[params,setParams]=useSearchParams(),key=`catalog.temporary.list:${employee?.id??'unknown'}`;
 const [filter,setFilter]=useState<Filter>(()=>{if(params.has('id'))return {...emptyFilter,status:''};try{const stored=JSON.parse(sessionStorage.getItem(key)??'null') as Partial<Filter>|null;return {...emptyFilter,...Object.fromEntries(Object.entries(stored??{}).filter(([,v])=>typeof v==='string'))};}catch{return {...emptyFilter};}}),list=useQuery<{catalogTemporaryElements:{complete:boolean;rows:RequestRow[]}}>(LIST,{fetchPolicy:'network-only'}),rows=list.data?.catalogTemporaryElements.rows??[],[advanced,setAdvanced]=useState(false);
 const [completed,setCompleted]=useState<{id:string;name:string;status:Status}|null>(null);
 const selected=params.get('id')??'';
 const initialSelection=useRef(!selected);
 const listScroll=useRef<{element:Element;top:number}|null>(null);
 function openRow(button:HTMLButtonElement,id:string) {
   lastRow.current=button;
   let container:Element|null=button.parentElement;
   while(container&&!/(auto|scroll)/.test(getComputedStyle(container).overflowY))container=container.parentElement;
   const element=container??document.scrollingElement;
   if(element)listScroll.current={element,top:element.scrollTop};
   choose(id);
   if(window.matchMedia('(max-width:899px)').matches)requestAnimationFrame(()=>{
     const back=document.querySelector<HTMLButtonElement>('.temp-back');
     back?.focus({preventScroll:true});
     back?.scrollIntoView({block:'nearest'});
   });
 }
 function backToList() {
   setMobileDetail(false);
   requestAnimationFrame(()=>{
     lastRow.current?.focus({preventScroll:true});
     const saved=listScroll.current;
     if(saved)saved.element.scrollTop=saved.top;
   });
 }
 const lastRow=useRef<HTMLButtonElement|null>(null);
 const [mobileDetail,setMobileDetail]=useState(Boolean(selected));
 useEffect(()=>{try{sessionStorage.setItem(key,JSON.stringify(filter));}catch{}},[key,filter]);
 const base=rows.filter(r=>{const text=[r.name,r.id,r.code,r.creationReason,r.requester.name,JSON.stringify(r.provenance)].join(' ').toLowerCase();return (!filter.search||text.includes(filter.search.toLowerCase()))&&(!filter.requester||r.requester.id===filter.requester)&&(!filter.type||r.type===filter.type)&&(!filter.min||r.summary.minutes!==null&&r.summary.minutes>=Number(filter.min))&&(!filter.max||r.summary.minutes!==null&&r.summary.minutes<=Number(filter.max))&&(!filter.locationMode||r.summary.locationMode===filter.locationMode)&&(!filter.costMode||r.summary.costMode===filter.costMode);}),visible=base.filter(r=>!filter.status||r.status===filter.status).sort((a,b)=>filter.sort==='name'?a.name.localeCompare(b.name,'ko'):b.updatedAt.localeCompare(a.updatedAt));
 const active=visible.find(r=>r.id===selected);
 function choose(id:string, open=true) {
   initialSelection.current=false;
   setMobileDetail(open && Boolean(id));
   const next=new URLSearchParams(params);
   if(id)next.set('id',id);else next.delete('id');
   setParams(next,{replace:true});
 }
 useEffect(()=>{
   if(!list.data || list.loading || list.error)return;
   if(selected && !active)choose('');
   else if(initialSelection.current && visible.length && window.matchMedia('(min-width: 900px)').matches)choose(visible[0]!.id,false);
 },[selected,active?.id,list.data,list.loading,visible[0]?.id]);
 function patch(v:Partial<Filter>) {initialSelection.current=false;setFilter(s=>({...s,...v}));}
 const filterCount=[filter.requester,filter.type,filter.min,filter.max,filter.locationMode,filter.costMode].filter(Boolean).length;
 const pending=base.find(r=>r.status==='PENDING' && r.id!==selected);
 return <div className={'temp-review'+(mobileDetail&&active?' temp-show-detail':'')}>
 <DatasetPageHeader breadcrumb="일정 데이터 관리 / 일정요소" title="임시 활동 검토" description="승인하면 제출한 기본값으로 정규 활동을 등록합니다." actions={<Link className="temp-link" to="/dataset/elements">일정요소 목록</Link>}/>
 <DatasetSearchSection title="임시 요청 검색" label="요청 검색 조건" className="temp-search" onReset={()=>patch({...emptyFilter,status:'',sort:filter.sort})} resetDisabled={!filterCount && !filter.search && !filter.status}>
 <div className="temp-status dataset-tabs" aria-label="요청 상태">{(['PENDING','NEEDS_CHANGES','APPROVED','DRAFT',''] as const).map(status=><button key={status} aria-pressed={filter.status===status} onClick={()=>patch({status})}>{status?TEMPORARY_STATES[status]:'전체'} <small>{status?base.filter(r=>r.status===status).length:base.length}</small></button>)}</div>
 <div className="temp-tools"><label className="grid flex-1 gap-2 text-sm">활동명·ID·요청 이유<DatasetSearchInput aria-label="임시 요청 검색" placeholder="활동명·ID·요청 이유 검색" value={filter.search} onChange={e=>patch({search:e.target.value})}/></label>
 <DatasetButton aria-haspopup="dialog" onClick={()=>setAdvanced(true)}>필터 {filterCount||''}</DatasetButton>
 </div>
 {advanced&&<JourneyDialog title="요청 필터" onClose={()=>setAdvanced(false)}><DatasetSearchSection embedded label="요청 필터" className="temp-filters"><label className="grid gap-2 text-sm">요청자<AppSelect aria-label="임시 요청자" className={control} value={filter.requester} onChange={e=>patch({requester:e.target.value})}><option value="">전체</option>{[...new Map(rows.map(r=>[r.requester.id,r.requester])).values()].map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</AppSelect></label>
<div className="request-filter-row"><label className="grid gap-2 text-sm">활동 유형<AppSelect aria-label="임시 유형" className={control} value={filter.type} onChange={e=>patch({type:e.target.value})}><option value="">전체</option>{Object.entries(ELEMENT_ACTION_TYPES).map(([k,v])=><option key={k} value={k}>{v.label}</option>)}</AppSelect></label><fieldset className="search-duration"><legend>소요시간 (분)</legend><div>
  <input type="number" min="0" aria-label="최소 소요시간(분)" placeholder="최소" value={filter.min} onChange={e=>patch({min:e.target.value})}/>
  <span aria-hidden="true">–</span>
  <input type="number" min="0" aria-label="최대 소요시간(분)" placeholder="최대" value={filter.max} onChange={e=>patch({max:e.target.value})}/>
 </div></fieldset></div>
<div className="request-filter-row"><label className="grid gap-2 text-sm">시작 위치<AppSelect className={control} value={filter.locationMode??''} onChange={e=>patch({locationMode:e.target.value})}><option value="">전체</option><option value="FIXED">고정 장소</option><option value="DEFERRED">배치 후 결정</option><option value="PREVIOUS_END">이전 일정 종료 장소</option></AppSelect></label><label className="grid gap-2 text-sm">원가 방식<AppSelect className={control} value={filter.costMode??''} onChange={e=>patch({costMode:e.target.value})}><option value="">전체</option><option value="ITEMIZED">항목별 처리</option><option value="NONE">원가 없음</option><option value="FORMULA">계산 규칙</option><option value="REFERENCE">단가 참조</option><option value="DEFERRED">배치 후 결정</option></AppSelect></label></div>
{filter.min&&filter.max&&Number(filter.min)>Number(filter.max)&&<p role="alert" className="text-sm text-rose-700">최대 시간은 최소 시간 이상으로 입력해주세요.</p>}<p className="text-xs text-slate-500">시간 범위를 입력하면 소요시간이 정해진 활동만 표시합니다.</p></DatasetSearchSection><div className="temp-buttons"><DatasetButton onClick={()=>setAdvanced(false)}>결과 보기</DatasetButton></div></JourneyDialog>}
 {list.data&&!list.data.catalogTemporaryElements.complete&&<small>최근 조회한 최대 1,000건에서 검색합니다.</small>}</DatasetSearchSection>
 {list.error&&<p role="alert">{list.error.message}<DatasetButton onClick={()=>void list.refetch()}>다시 조회</DatasetButton></p>}
 {completed&&<div role="status" className="temp-reason"><strong>{completed.name} · {TEMPORARY_STATES[completed.status]}</strong>
 {completed.status==='APPROVED'&&<Link className="temp-link" to={`/dataset/elements/${completed.id}`}>등록한 활동 보기</Link>}
 <button className="temp-icon" title="결과 닫기" aria-label="결과 닫기" onClick={()=>setCompleted(null)}><JourneyIcon name="close"/></button></div>}
 <div className="temp-layout">
 <aside className="temp-panel temp-list" aria-label="임시 요청 목록"><div className="temp-heading"><h2>요청 {visible.length}건</h2><label className="text-sm"><span className="sr-only">정렬</span><AppSelect className={control} value={filter.sort} onChange={e=>patch({sort:e.target.value})}><option value="recent">최근 요청·수정순</option><option value="name">이름순</option></AppSelect></label></div>
 {list.loading&&<p role="status">요청을 불러오는 중…</p>}
 {visible.map(r=><button key={r.id} aria-pressed={selected===r.id} className="temp-row" onClick={e=>openRow(e.currentTarget,r.id)}>
 <strong>{r.name}</strong><small>{r.code} · {actorType(r.type)}{!filter.status&&' · '+TEMPORARY_STATES[r.status]}</small><small>{r.requester.name} · {new Date(r.updatedAt).toLocaleDateString('ko-KR')}</small></button>)}
 {!visible.length&&!list.loading&&!list.error&&<p>조건에 맞는 요청이 없습니다.</p>}</aside>
 {active&&!list.error?<div className="temp-detail"><button className="temp-back" onClick={backToList}><JourneyIcon name="left"/>목록으로</button>
 <TemporaryDetail key={active.id} id={active.id} onRefresh={status=>{setCompleted({id:active.id,name:active.name,status});return list.refetch();}} hasNext={!!pending} onNext={()=>{if(pending){patch({status:'PENDING'});choose(pending.id);}}}/></div>
 :visible.length>0&&<p className="temp-panel temp-placeholder">검토할 요청을 선택하세요.</p>}</div></div>;
}
function TemporaryDetail({id,onRefresh,onNext,hasNext}:{id:string;onRefresh:(status:Status)=>Promise<unknown>;onNext:()=>void;hasNext:boolean}){
 const {employee}=useAuth(),query=useQuery<{catalogTemporaryElement:Detail}>(DETAIL,{variables:{id},fetchPolicy:'network-only'}),data=query.data?.catalogTemporaryElement,commands=useCatalogWorkspaceCommands(),noteKey=`catalog.temporary.memo:${employee?.id??'unknown'}:${id}`,[note,setNote]=useState(()=>{try{return sessionStorage.getItem(noteKey)??'';}catch{return '';}}),[creationReason,setCreationReason]=useState<string|null>(null),[error,setError]=useState(''),[action,setAction]=useState(''),[stamp,setStamp]=useState(''),[success,setSuccess]=useState(''),[full,setFull]=useState(false),memo=useRef<HTMLTextAreaElement>(null);
 useEffect(()=>{try{sessionStorage.setItem(noteKey,note);}catch{}},[note,noteKey]);
 if(query.loading&&!data)return <section className={card} role="status">제출 내용 조회 중…</section>;
 if(!data)return <section className={card} role="alert">{query.error?.message??'요청을 찾을 수 없습니다.'}<DatasetButton onClick={()=>void query.refetch()}>다시 조회</DatasetButton></section>;
 const signature=JSON.stringify([data.revision,data.version,data.contentHash,note,creationReason]),origin=data.provenance,definition=data.content.elementDefinition;
 async function prepare(next:string){if(!data)return;setSuccess('');setError('');commands.discardPreview();if(next==='REQUEST_CHANGES'&&!note.trim()){setError('보완할 항목과 이유를 입력해주세요.');memo.current?.focus();return;}setAction(next);setStamp(signature);if(next==='SUBMIT')await commands.plan('TEMP_SUBMIT',{entityId:id,expectedRevision:data.revision,expectedVersion:data.currentVersion,creationReason:creationReason??data.creationReason,reason:'임시 요소 승인 요청'});else await commands.plan('TEMP_REVIEW',{entityId:id,expectedRevision:data.revision,expectedVersion:data.version,submittedHash:data.submittedHash,action:next,note,reason:next==='APPROVE'?'임시 요소 정규 등록':'임시 요소 보완 요청'});}
 async function apply(){const receipt=await commands.apply();if(!receipt)return;if(receipt.status==='FAILED'){setError(receipt.errorMessage??'다시 조회해주세요.');return;}if(action==='APPROVE'||action==='REQUEST_CHANGES'){
   setNote('');setAction('');
   try{sessionStorage.removeItem(noteKey);}catch{/* The submitted memo is already in the review history. */}
 }setSuccess(receipt.result.status==='APPROVED'?'정규 활동으로 등록했습니다.':receipt.result.status==='PENDING'?'이 버전으로 승인을 요청했습니다.':'보완을 요청했습니다.');await Promise.all([query.refetch(),onRefresh(receipt.result.status as Status)]);}
 const linkClass='temp-link';
 const differing=data.comparison.filter(c=>c.changed||usageCanonical(c.used)!==usageCanonical(c.original));
 const same=data.comparison.filter(c=>!differing.includes(c));
 const event=origin.used.event as {startLabel?:string;endLabel?:string}|null;
 function fieldValue(c:Detail['comparison'][number],v:unknown) {
   if(v==null)return '미설정';
   if(c.key==='type')return actorType(String(v));
   if(c.key==='action')return (ELEMENT_ACTION_TYPES[definition.type]?.actions as Record<string,string>)?.[String(v)]??String(v);
   return value(v,c.key);
 }
 const comparisonColumns: DatasetColumn<Detail['comparison'][number]>[] = [
   {key:'field', label:'항목', rowHeader:true, render:c=>c.key==='customerText'?'고객 안내':c.label},
   {key:'original', label:'활동 원본값', render:c=>fieldValue(c,c.original)},
   {key:'used', label:'일정에서 쓴 값', render:c=>fieldValue(c,c.used)},
   {key:'submitted', label:data.status==='APPROVED'?'승인한 기본값':'요청한 기본값', render:c=>fieldValue(c,c.submitted)},
 ];
 function comparison(items:Detail['comparison']) {
   return <DatasetTable variant="review" aria-label="활동 기본값 비교" className="temp-table">
     <DatasetTableContent columns={comparisonColumns} rows={items} rowKey={row=>row.key}/>
   </DatasetTable>;
 }
 const preparing=commands.loading;
 const confirming=commands.preview && stamp===signature;
 return <article className="temp-panel" aria-label="선택 임시 요청 검토">
 <header className="temp-heading"><div><small>{actorType(definition.type)} · {data.submittedVersion?'제출':'활동'} v{data.version}</small><h2>{data.content.name}</h2></div>
 <span className="temp-badge">{TEMPORARY_STATES[data.status]}</span><RefreshButton title="제출본 다시 불러오기" aria-label="제출본 다시 불러오기" disabled={preparing} onClick={()=>{commands.discardPreview();void query.refetch();}}/></header>
 <div className="temp-reason"><strong>요청 이유</strong><p>{data.creationReason}</p><small>{data.requester.name}</small></div>
 {(data.currentOrigin.sourceChanged||data.currentOrigin.ownerChanged||data.currentOrigin.unavailable)&&<p className="temp-warning">원래 활동이나 일정이 바뀌었거나 조회되지 않습니다. 제출 당시 값으로 비교합니다.</p>}
 <section><div className="temp-heading"><h3>활동 기본값 비교</h3><button className="temp-link" aria-haspopup="dialog" onClick={()=>setFull(true)}>출처·이력 보기</button></div>{differing.length?comparison(differing):<p>모든 항목의 값이 같습니다.</p>}
</section>
 {data.currentVersion!==data.version && data.status!=='APPROVED'&&<p role="alert">제출 후 내용이 바뀌었습니다. 수정한 버전으로 다시 요청하세요.</p>}
 {data.canReview && <section className="temp-actions" aria-label="요청 처리">
 <label>검토 메모 <small>승인 시 선택 · 보완 요청 시 필수</small><textarea ref={memo} aria-label="임시 검토 메모" className={control+' !h-12'} maxLength={1000} value={note} disabled={preparing} onChange={e=>{setNote(e.target.value);setError('');commands.discardPreview();}}/></label>
 {error&&<p role="alert">{error}</p>}
 {!confirming&&<div className="temp-buttons">
 {note.trim()&&<button className="temp-link" disabled={preparing} onClick={()=>void prepare('REQUEST_CHANGES')}>보완 내용 확인</button>}
 <DatasetButton variant="primary" disabled={preparing} onClick={()=>void prepare('APPROVE')}>등록값 미리보기</DatasetButton>
 </div>}</section>}
 {confirming && (action==='SUBMIT'?data.canEdit:data.canReview)&&<section className="temp-confirm" aria-labelledby="temp-confirm-name">
 <header className="temp-confirm-head">
 <small>{action==='APPROVE'?'정규 활동 기본값':action==='SUBMIT'?'승인 요청':'보완 요청'} · v{data.version}</small>
 <h3 id="temp-confirm-name">{data.content.name}</h3>
 </header>
 {action==='APPROVE'?<dl className="temp-confirm-values">{differing.filter(c=>c.key!=='name').map(c=>
 <div key={c.key}><dt>{c.key==='customerText'?'고객 안내':c.label}</dt><dd>{fieldValue(c,c.submitted)}</dd></div>)}</dl>
 :<dl className="temp-confirm-values"><div><dt>{action==='SUBMIT'?'요청 이유':'보완 사유'}</dt><dd>{action==='SUBMIT'?(creationReason??data.creationReason):note}</dd></div></dl>}
 <div className="temp-buttons temp-confirm-footer">{action==='APPROVE'&&<small>기존 일정은 원래 활동을 계속 사용합니다.</small>}<DatasetButton disabled={preparing} onClick={()=>{commands.discardPreview();setAction('');}}>취소</DatasetButton><DatasetButton variant="primary" disabled={preparing} onClick={()=>void apply()}>{action==='APPROVE'?'승인하고 등록':action==='SUBMIT'?'승인 요청':'보완 요청'}</DatasetButton></div></section>}
 {(success||commands.message)&&<p role="status">{success||commands.message}</p>}
 {data.status==='APPROVED'&&<div className="temp-buttons"><Link className={linkClass} to={`/dataset/elements/${id}`}>등록한 활동 보기</Link><DatasetButton disabled={!hasNext} onClick={onNext}>다음 승인 대기 보기</DatasetButton></div>}
 {full&&<JourneyDialog wide title={data.content.name+' · 요청 자료'} onClose={()=>setFull(false)}>
 <div className="temp-record">
 <section><h3>제출 당시 일정과 출처</h3>
 <dl className="temp-record-facts">
 <dt>원래 활동</dt><dd><Link className={linkClass} to={`/dataset/versions?kind=ELEMENT&id=${origin.source.id}&version=${origin.source.version}`}>{origin.source.name} · v{origin.source.version}</Link></dd>
 <dt>사용한 일정</dt><dd>{origin.owner.id?<Link className={linkClass} to={(origin.owner.scope==='USE'?`/dataset/versions?useId=${origin.owner.id}&revision=${origin.owner.version}`:`/dataset/versions?kind=${origin.owner.kind}&id=${origin.owner.id}&version=${origin.owner.version}`)+`&focus=${encodeURIComponent(JSON.stringify(origin.owner.placementPath))}`}>{origin.owner.label||'제출 당시 일정 보기'}</Link>:origin.owner.label||'작성 중인 일정'} {origin.owner.draft&&<small>작성 중 기록</small>}</dd>
 <dt>시각 · 인원</dt><dd>{event?.startLabel?`${event.startLabel} ~ ${event.endLabel??'종료 미정'}`:'시각 미정'} · {origin.used.memberCount==null?'인원 미확인':`여행자 ${origin.used.memberCount}명`}</dd></dl></section>
 <section><h3>검토 이력 <small>{data.events.length}건</small></h3>
 <ol>{data.events.map(e=><li className="temp-log" key={e.id}><div><strong>{({CREATED:'임시 저장',SUBMITTED:'승인 요청',EDITED:'내용 수정',APPROVE:'정규 등록',REQUEST_CHANGES:'보완 요청'} as Record<string,string>)[e.action]??TEMPORARY_STATES[e.status]}</strong> <span>{e.actor.name}</span></div><small>{when(e.recordedAt)} · v{e.versionNumber}</small>{e.note&&<p>{e.note}</p>}</li>)}</ol></section>
 {same.length>0&&<section><h3>값이 같은 항목 <small>{same.length}개</small></h3><dl className="temp-shared">{same.map(c=><div key={c.key}><dt>{c.key==='customerText'?'고객 안내':c.label}</dt><dd>{fieldValue(c,c.submitted)}</dd></div>)}</dl></section>}
 <footer><small>활동 ID {id}</small><a className="temp-link" href={'data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify({definition,references:origin.references},null,2))} download={`활동-${id}-v${data.version}.json`}>제출 원본 다운로드 · v{data.version}</a></footer>
 </div>
 </JourneyDialog>}
 {data.canEdit&&<section className={card}><h3 className="font-semibold">활동 수정·재요청</h3><Link className={linkClass} to={`/dataset/elements/${id}?returnTemporary=${id}`}><EditActionLabel>활동 기본값 수정</EditActionLabel></Link><p className="text-sm text-slate-500">수정한 뒤에는 다시 승인을 요청하세요.</p><label className="grid gap-2 text-sm">요청 이유<input className={control} aria-label="임시 요청 생성 사유" maxLength={500} value={creationReason??data.creationReason} onChange={e=>{setCreationReason(e.target.value);commands.discardPreview();}}/></label><DatasetButton disabled={commands.loading||data.status==='PENDING'||!(creationReason??data.creationReason).trim()} onClick={()=>void prepare('SUBMIT')}>수정한 버전 승인 요청</DatasetButton></section>}
 </article>;
}
