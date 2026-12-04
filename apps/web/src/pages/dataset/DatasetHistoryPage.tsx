import {SourceVersionWorkspace} from './SourceVersionWorkspace';
import {SavedVersionContent} from './SavedVersionContent';
import { CATALOG_HISTORY_TARGET } from '../../features/dataset/catalog-version-hooks';
import { AppSelect } from '../../components/AppSelect';
import { RefreshButton } from '../../components/RefreshButton';
import {DatasetSearchSection} from '../../features/dataset/DatasetSearchSection';
import {JourneyIcon} from './JourneyIcon';
import {BulkWorkspaceNav} from './BulkWorkspaceUi';
import {JourneyDialog} from './JourneyDialog';
import {catalogJobHref} from '../../features/dataset/catalog-job-links';
import {useCatalogUsage} from '../../features/dataset/catalog-usage';
import {gql,useLazyQuery,useQuery} from '@apollo/client';
import {useEffect,useRef,useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {bulkKinds,historyKinds,historyKindLabels,historyFilterSchema,ELEMENT_FIELDS,POSITION_MODES} from '@tour/validation';
import {useAuth} from '../../features/auth/context';
import {useCatalogSourceIndex,useCatalogWorkspaceCommands} from '../../features/dataset/catalog-workspace-hooks';
import { DatasetTable, DatasetTableContent, type DatasetColumn, DatasetSelectAll, DatasetReviewTable,  DatasetPagination,DatasetButton,DatasetPageHeader,datasetControlClass} from '../../features/dataset/ui';
const HISTORY=gql`query History($input:JSON!){catalogHistory(input:$input)}`;
const DETAIL=gql`query HistoryDetail($id:ID!){catalogHistoryDetail(id:$id)}`;
const OPTIONS=gql`query RestoreOptions($input:JSON!){catalogRestoreOptions(input:$input)}`;
const PLAN=gql`query RestorePlan($input:JSON!){catalogRestorePlan(input:$input)}`;
const MANAGEMENT=gql`query ManagementPlan($input:JSON!){catalogManagementPlan(input:$input)}`;
type Kind=keyof typeof historyKindLabels;
type Filter=ReturnType<typeof historyFilterSchema.parse>;
type Data=Record<string,unknown>;
interface Target {kind:Kind;entityId:string;currentVersionNumber:number;revision:number;usageStatus:string;draftCompleteness:string;temporaryApproval:string;content:Data;versions:Array<{number:number;recordedAt:string;reason:string}>;management:Array<{label:string;action:string}>;}
interface HistoryRow {id:string;requestId:string;operation:string;status:string;createdAt:string;employeeId:string|null;actorLabel:string;targetId:string|null;targetKind:string|null;targetName?:string|null;errorMessage:string|null;}
interface Detail extends HistoryRow {payload:Data;result:Data|null;before:Data|null;after:Data|null;beforeVersion:number|null;afterVersion:number|null;changes:Array<{path:string;before:unknown;after:unknown}>;attempted:Data|null;hasSavedChanges:boolean;jobRows:Array<{jobId:string;status:string;id:string}>;followups:Array<{id:string;kind:string;status:string}>;audit:{reason:string}|null;}
const card='grid min-w-0 gap-4 rounded-xl border border-slate-200 bg-white p-5',control=datasetControlClass+' !h-11 !w-full !min-w-0',link='inline-flex min-h-11 items-center text-sm text-violet-700 underline';
const statuses:Record<string,string>={SUCCEEDED:'완료',FAILED:'실패',UNCHANGED:'동일값·변경 없음',CONDITION_SKIPPED:'조건 제외',DEPENDENCY_BLOCKED:'의존 미처리',RESULT_UNKNOWN:'결과 확인 중'};
const operations:Record<string,string>={COMPOSITION_APPLY:'선택 부모 구성 저장',COMPOSITION_CREATE_JOB:'구성 작업 등록',FIELD_JOB_CREATE:'현장 자료 작업 등록',FIELD_PLACE_ROW:'방문·표본 장소 저장',FIELD_ROUTE_ROW:'인접 방문 경로 저장',TELEMETRY_JOB_CREATE:'방문·표본 작업 등록',JOB_RESULT_RETRY:'실패 항목 재처리 등록',CSV_CREATE_JOB:'CSV 가져오기 작업 등록',CSV_SOURCE_ROW:'CSV 원본 행 처리',BULK_CREATE_JOB:'원본 대량 작업 등록',BULK_SOURCE_ROW:'원본 기본값 대량 처리',CONTENT_RESTORE:'과거 내용 복원',ELEMENT_SAVE:'요소 기본값 저장',CONTENT:'원본 내용 저장',LIFECYCLE:'사용·준비 상태 변경',PLACE_SAVE:'장소 저장·연결 관리',REGION_SAVE:'지역 저장',BLOCK_TIME_SAVE:'블록 구성·시간 저장',JOURNEY_TIME_SAVE:'여정 시간·구성 저장',JOURNEY_DEFAULTS_SAVE:'여정 기본값 저장',ELEMENT_SET_APPLY:'세트 구성 저장',ELEMENT_SET_SAVE:'세트 구성 저장',CUSTOMER_DISPLAY_SAVE:'고객 표시 저장',PHRASE_RULES_SAVE:'문구 조건 저장',MEAL_RELATIONS_SAVE:'이동·식사 관계 저장',TEMP_CREATE:'임시 활동 생성',TEMP_SUBMIT:'임시 활동 제출',TEMP_REVIEW:'임시 활동 검토',USAGE_APPLY:'원본 변경 선택 반영',USAGE_APPLY_ROW:'변경 반영 대상 저장',USAGE_JOB_CREATE:'반영 작업 등록',USAGE_JOB_RETRY:'반영 작업 재처리',ROOT_CREATE:'사용본 생성',ROOT_SAVE:'사용본 개정',ROOT_CLONE:'사용본 복제',CREATE_SOURCE:'원본 생성',CAPTURE:'기준 버전 기록',PLACEMENTS:'구성 저장',MIGRATE_SOURCE:'기존 자료 이관'};
function caption(path:string){const last=path.split('.').at(-1)!;return ({elementDefinition:'활동 설정',defaultPlaceId:'기본 장소',elementReferenceEvidence:'참조 근거',name:'내부 명칭',customerText:'고객 기본문구',amount:'수치',unit:'단위',currentVersionNumber:'내용 버전',usageStatus:'사용 상태',temporaryApproval:'임시 승인',draftCompleteness:'사용 준비',revision:'관리 버전'} as Record<string,string>)[last]??ELEMENT_FIELDS.find(f=>path.includes(f.key))?.label??path;}
function pretty(v:unknown,key=''):string {if(v==null)return '미정·비움';if(typeof v==='object'){const q=v as {mode?:string;amount?:number|null;unit?:string;id?:string;rule?:string};if(q.mode==='FIXED'&&'amount'in q)return `${q.amount??'미정'} ${q.unit==='MIN'?'분':q.unit==='HOUR'?'시간':q.unit??''}`;if(q.mode&&q.mode in POSITION_MODES)return `${POSITION_MODES[q.mode as keyof typeof POSITION_MODES]}${q.id?' · '+q.id:''}`;if(q.mode==='REFERENCE')return `참조 규칙 · ${q.rule??''} · ${q.unit??''}`;if(Object.keys(v).length===0)return '없음';if(Array.isArray(v))return v.length?`${v.length}개 · ${JSON.stringify(v)}`:'없음';return JSON.stringify(v);}const field=ELEMENT_FIELDS.find(f=>key.includes(f.key));return field?.options?.[String(v)]??({MIN:'분',HOUR:'시간',ACTIVE:'사용 중',INACTIVE:'사용 중지',INCOMPLETE:'초안·재확인 필요',READY:'사용 준비 완료',UNREVIEWED:'미검토',TEMPORARILY_APPROVED:'임시 승인 기록 있음'}as Record<string,string>)[String(v)]??String(v);}
const when=(v:string,zone:string)=>new Date(v).toLocaleString('ko-KR',{timeZone:zone,hour12:false});
export function DatasetHistoryPage(){const [params]=useSearchParams();if(params.has('useId'))return <SavedVersionContent/>;return <HistoryWorkspace key={`${params.get('kind')}:${params.get('id')}`} />;}
function HistoryWorkspace(){
 const {employee}=useAuth(),[params,setParams]=useSearchParams(),kind=historyKinds.safeParse(params.get('kind')),id=params.get('id')??'',selectedKind=kind.success?kind.data:undefined,scoped=!!selectedKind&&!!id,key=`catalog.history.v1:${employee?.id}:${selectedKind??'all'}:${id}`;
 const bulkKind=bulkKinds.safeParse(params.get('bulkKind'));
 const [initial]=useState(()=>{try{return JSON.parse(sessionStorage.getItem(key)??'{}') as {filter?:unknown;selected?:string;scroll?:number};}catch{return {};}}),[filter,setFilter]=useState<Filter>(()=>{const p=historyFilterSchema.safeParse(initial.filter??{});return p.success?p.data:historyFilterSchema.parse({});}),[draft,setDraft]=useState(filter),[savedSelection,setSelected]=useState(initial.selected??''),[picker,setPicker]=useState(params.has('pick')),[error,setError]=useState(''),restored=useRef(false);
 const [filtersOpen,setFiltersOpen]=useState(false);
 const selected=params.get('work')??savedSelection;
 const section=!scoped?'records':params.has('restore')?'restore':params.has('manage')?'manage':params.has('work')||params.has('records')?'records':'versions';
 const query=useQuery<{catalogHistory:{rows:HistoryRow[];total:number;page:number;scope:string;zone:string}}>(HISTORY,{skip:section!=='records',variables:{input:{...filter,...(scoped?{kind:selectedKind,entityId:id}:{})}},fetchPolicy:'network-only'}),target=useQuery<{catalogHistoryTarget:Target}>(CATALOG_HISTORY_TARGET,{variables:{kind:selectedKind??'ELEMENT',id},skip:!scoped,fetchPolicy:'network-only'}),data=query.data?.catalogHistory,t=target.data?.catalogHistoryTarget;
 useEffect(()=>{try{sessionStorage.setItem(key,JSON.stringify({filter,selected,scroll:window.scrollY}));}catch{}},[key,filter,selected]);
 useEffect(()=>{if(data&&!restored.current&&!params.has('restore')){restored.current=true;window.scrollTo(0,initial.scroll??0);}},[data,initial.scroll,params]);
 useEffect(()=>{const save=()=>{try{sessionStorage.setItem(key,JSON.stringify({filter,selected,scroll:window.scrollY}));}catch{}};window.addEventListener('scroll',save,{passive:true});return()=>window.removeEventListener('scroll',save);},[key,filter,selected]);
 async function refreshSource(){await target.refetch();}
 function selectSection(next:string){
   const search=new URLSearchParams(params);
   search.delete('restore');search.delete('manage');search.delete('records');search.delete('work');
   if(next==='versions'){search.delete('view');search.delete('raw');}
   if(next!=='versions')search.set(next,'1');
   setParams(search);
 }
 function clearSelection(){
   setSelected('');
   const next=new URLSearchParams(params);next.delete('work');next.set('records','1');setParams(next,{replace:true});
 }
 function apply(){const parsed=historyFilterSchema.safeParse(draft);if(!parsed.success){setError(parsed.error.issues[0]?.message??'조회 조건을 확인해주세요.');return;}setError('');setFilter({...parsed.data,page:0});setFiltersOpen(false);clearSelection();}
 function choose(work:string){setSelected(work);const next=new URLSearchParams(params);next.set('work',work);setParams(next,{replace:true});}
 return <div className="history-workspace grid min-w-0 gap-5 text-slate-800"><DatasetPageHeader breadcrumb={scoped?'일정 데이터 관리 / 버전 조회':'일정 데이터 관리 / 변경 이력'} title={t?String(t.content.name):scoped?'버전 조회':'전체 변경 이력'} description={t?historyKindLabels[t.kind]:''} actionsLabel="이력 원본 선택" actions={<>
   {t&&<Link to={`/dataset/usage?${new URLSearchParams({kind:t.kind,id:t.entityId})}`}>원본과 사용처 비교</Link>}
   {!scoped&&<button type="button" onClick={()=>setPicker(true)}>원본 선택</button>}
 </>}/>
 {!scoped&&<BulkWorkspaceNav kind={bulkKind.success?bulkKind.data:'ELEMENT'} active="history"/>}
 {picker&&<JourneyDialog title="이력을 볼 원본 선택" onClose={()=>setPicker(false)}><TargetPicker kind={selectedKind??'ELEMENT'} onSelect={(k,v)=>{setParams({...bulkKind.success?{bulkKind:bulkKind.data}:{},kind:k,id:v});setPicker(false);}} onGlobal={()=>{setParams(bulkKind.success?{bulkKind:bulkKind.data}:{});setPicker(false);}}/></JourneyDialog>}
 {target.error&&<p role="alert" className={card}>{target.error.message}</p>}
 {t&&<nav className="history-sections dataset-tabs" aria-label="원본 작업">{([['versions','저장 버전'],['records','작업 기록'],...(section==='restore'?[['restore','과거 값 가져오기'] as const]:[]),['manage','사용 상태·연결']] as const).map(([key,label])=><button key={key} aria-current={section===key?'page':undefined} onClick={()=>selectSection(key)}>{label}</button>)}</nav>}
 {section==='versions'&&t&&<SourceVersionWorkspace source={t}/>}
 {section==='versions'&&target.loading&&!t&&<p role="status">저장 버전을 불러오는 중입니다.</p>}
 {section==='records'&&<>
 {filtersOpen&&<JourneyDialog title="이력 조회 조건" onClose={()=>setFiltersOpen(false)}>
   <DatasetSearchSection embedded label="이력 조회 조건" className="history-filter-form" onSubmit={event=>{event.preventDefault();apply();}}>
<label className="grid gap-2 text-sm">시작일<input type="date" aria-label="이력 시작일" className={control} value={draft.from??''} onChange={e=>setDraft(v=>({...v,from:e.target.value||undefined}))}/></label>
     <label className="grid gap-2 text-sm">종료일<input type="date" aria-label="이력 종료일" className={control} value={draft.to??''} onChange={e=>setDraft(v=>({...v,to:e.target.value||undefined}))}/></label>
     <label className="grid gap-2 text-sm">시간대<AppSelect aria-label="이력 표시 시간대" className={control} value={draft.zone} onChange={e=>setDraft(v=>({...v,zone:e.target.value as Filter['zone']}))}>{['Asia/Ulaanbaatar','Asia/Hovd','Asia/Seoul','UTC'].map(z=><option key={z}>{z}</option>)}</AppSelect></label>
     <label className="grid gap-2 text-sm">작업자 ID<input aria-label="이력 작업자 ID" className={control} placeholder="전체 직원·시스템 / SYSTEM" value={draft.employeeId??''} onChange={e=>setDraft(v=>({...v,employeeId:e.target.value||undefined}))}/></label>
     <label className="grid gap-2 text-sm">작업 종류<AppSelect aria-label="이력 작업 종류" className={control} value={draft.operation??''} onChange={e=>setDraft(v=>({...v,operation:e.target.value||undefined}))}><option value="">전체</option>{Object.entries(operations).map(([op,label])=><option key={op} value={op}>{label}</option>)}</AppSelect></label>
     <label className="grid gap-2 text-sm">처리 결과<AppSelect aria-label="이력 처리 결과" className={control} value={draft.status??''} onChange={e=>setDraft(v=>({...v,status:e.target.value as Filter['status']||undefined}))}><option value="">전체</option>{Object.entries(statuses).map(([s,label])=><option key={s} value={s}>{label}</option>)}</AppSelect></label>
     {error&&<p role="alert">{error}</p>}
     <footer><button type="button" className="dataset-search-reset" onClick={()=>setDraft(historyFilterSchema.parse({}))}>조건 초기화</button><button type="submit" className="history-submit">조회</button></footer>
   </DatasetSearchSection>
 </JourneyDialog>}
 {query.error&&<p role="alert" className={card}>{query.error.message}<DatasetButton onClick={()=>void query.refetch()}>다시 조회</DatasetButton></p>}
 <div className={'history-results'+(selected?' has-selection':'')}><section className="history-list" aria-label="작업 이력 목록">
 <header><h2>작업 이력 <small>{data?.total??'…'}건</small></h2><DatasetButton onClick={()=>{setDraft(filter);setError('');setFiltersOpen(true);}}>조회 조건</DatasetButton></header>
 <p className="history-scope">{[filter.from||filter.to ? `${filter.from??'처음'} ~ ${filter.to??'오늘'}` : '전체 기간',filter.operation&&operations[filter.operation],filter.status&&statuses[filter.status],filter.employeeId,filter.zone].filter(Boolean).join(' · ')}</p>{query.loading&&<p role="status">이력을 조회하고 있습니다…</p>}{data?.rows.map(r=><button key={r.id} aria-pressed={selected===r.id} onClick={()=>choose(r.id)} className="history-record"><span className="flex flex-wrap justify-between gap-2"><strong>{operations[r.operation]??r.operation}</strong><span className="history-result" data-result={r.status}>{statuses[r.status]??r.status}</span></span><span>{when(r.createdAt,filter.zone)} · {r.actorLabel}</span>{!scoped&&<span className="break-all text-xs text-slate-500">{r.targetName??r.targetId??r.targetKind??'대상 미기록'}</span>}</button>)}{data&&!query.error&&!data.rows.length&&<p className="text-sm">조건에 맞는 작업이 없습니다.</p>}<DatasetPagination label="작업 이력 목록" page={filter.page + 1} total={data?.total ?? 0} pageSize={30} unit="건"
   status={query.loading ? '조회 중' : query.error ? '결과 미확인' : undefined} disabled={query.loading}
   onPageChange={page => setFilter(v => ({...v, page: page - 1}))}/></section>
 {selected&&<div className="history-inspector"><button type="button" className="history-back" onClick={clearSelection}>← 작업 목록</button><WorkDetail key={selected} id={selected} zone={filter.zone} outside={!!data&&!data.rows.some(r=>r.id===selected)}/></div>}</div>
 </>}
 {t&&(section==='restore'||section==='manage')&&<RestoreAndManage initialPast={t.versions.find(v=>v.number===Number(params.get('version')))?.number} key={id+section+params.get('version')} manage={section==='manage'} target={t} onSaved={refreshSource}/>}
 </div>;
}
function TargetPicker({kind,onSelect,onGlobal}:{kind:Kind;onSelect:(k:Kind,id:string)=>void;onGlobal:()=>void}){const [k,setK]=useState(kind),[search,setSearch]=useState(''),[id,setId]=useState(''),query=useCatalogSourceIndex(k),rows=(query.data?.catalogSourceIndex??[]).filter(r=>`${r.content.name} ${r.entityId}`.toLowerCase().includes(search.toLowerCase())).slice(0,100);return <section className={card}><div className="grid min-w-0 gap-3 md:grid-cols-3"><label className="grid gap-2 text-sm">대상 종류<AppSelect className={control} value={k} onChange={e=>{setK(e.target.value as Kind);setId('');}}>{Object.entries(historyKindLabels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</AppSelect></label><label className="grid gap-2 text-sm">이름·ID 검색<input className={control} value={search} onChange={e=>setSearch(e.target.value)}/></label><label className="grid gap-2 text-sm">조회할 원본<AppSelect aria-label="이력 대상 원본" className={control} value={id} onChange={e=>setId(e.target.value)}><option value="">선택</option>{rows.map(r=><option key={r.entityId} value={r.entityId}>{String(r.content.name)} · {r.entityId}</option>)}</AppSelect></label></div><div className="flex gap-2"><DatasetButton disabled={!id} onClick={()=>onSelect(k,id)}>이 대상의 이력 조회</DatasetButton><DatasetButton onClick={onGlobal}>공통 작업 로그</DatasetButton></div>{query.error&&<p role="alert">{query.error.message}</p>}</section>;}
function WorkDetail({id,zone,outside}:{id:string;zone:string;outside:boolean}){const q=useQuery<{catalogHistoryDetail:Detail}>(DETAIL,{variables:{id},fetchPolicy:'network-only'}),d=q.data?.catalogHistoryDetail;if(!d)return <section className={card} role={q.error?'alert':'status'}>{q.error?.message??'작업 상세 조회 중…'}</section>;return <article className="history-detail" aria-label="선택 작업 상세"><header><h2>{operations[d.operation]??d.operation}</h2><span className="history-result" data-result={d.status}>{statuses[d.status]??d.status}</span></header>{outside&&<p className="rounded-lg bg-amber-50 p-3 text-sm">현재 조회 조건 밖의 작업입니다.</p>}<p className="history-scope">{d.actorLabel} · {when(d.createdAt,zone)} ({zone})</p><p className="history-version">작업 당시 {d.beforeVersion?`v${d.beforeVersion}`:'기준 미기록'} → {d.afterVersion?`v${d.afterVersion}`:d.status==='FAILED'?'저장 없음' :'저장 버전 미기록'}</p>{d.status==='FAILED'?<div className="grid gap-3 rounded-lg bg-rose-50 p-4 text-sm"><strong>저장에 실패했습니다.</strong><p>{d.errorMessage}</p><details><summary className="cursor-pointer py-2">입력값과 당시 기준 보기</summary><pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs">{JSON.stringify({attempted:d.attempted,basis:d.before},null,2)}</pre></details></div>:d.status==='RESULT_UNKNOWN'?<p className="rounded-lg bg-amber-50 p-3">결과 확인 중입니다. 같은 요청 ID로 결과를 확인하기 전 성공·실패를 확정하지 않습니다.</p>:<div className="grid gap-3"><div className="hidden grid-cols-3 gap-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-500 md:grid"><span>변경 항목</span><span>변경 전</span><span>저장 후</span></div>{d.changes.map((r,i)=><div key={i} className="grid min-w-0 gap-3 border-b pb-3 text-sm md:grid-cols-3"><strong className="break-words">{caption(r.path)}</strong><div className="min-w-0 break-words"><span className="block text-xs text-slate-500 md:hidden">이전</span><ValueContent value={r.before} path={r.path}/></div><div className="min-w-0 break-words text-violet-800"><span className="block text-xs text-slate-500 md:hidden">저장 후</span><ValueContent value={r.after} path={r.path}/></div></div>)}{!d.changes.length&&<p className="text-sm">{d.status==='UNCHANGED'?'값이 같아 저장하지 않았습니다.':'항목별 변경 기록이 없습니다.'}</p>}</div>}<section className="history-reason"><h3>변경 사유</h3><p>{d.audit?.reason??String(d.payload.reason??'기록 없음')}</p></section>{(d.operation.startsWith('USAGE_JOB_')||['COMPOSITION_CREATE_JOB','CSV_CREATE_JOB','BULK_CREATE_JOB','FIELD_JOB_CREATE','TELEMETRY_JOB_CREATE','JOB_RESULT_RETRY'].includes(d.operation))&&typeof d.result?.id==='string'&&<Link className={link} to={catalogJobHref(d.operation,d.payload,String(d.result.id))}>관련 작업 결과</Link>}{d.jobRows.map(r=><Link key={r.id} className={link} to={catalogJobHref(d.operation,d.payload,r.jobId)}>관련 대량 작업 · {statuses[r.status]??r.status}</Link>)}{d.followups.length>0&&<p className="text-xs text-slate-500">후속 계산/연결 작업 {d.followups.length}건 · 원본 저장 결과와 구분됩니다.</p>}{d.targetId&&historyKinds.safeParse(d.targetKind).success&&<Link className={link} to={`/dataset/history?kind=${d.targetKind}&id=${encodeURIComponent(d.targetId)}&work=${encodeURIComponent(id)}`}>이 원본의 변경 이력 보기</Link>}<details className="history-ids"><summary>기록 식별자</summary><p>작업 {id}<br/>요청 {d.requestId}<br/>작업자 {d.employeeId??'시스템'}<br/>대상 {d.targetId??'미기록'}</p></details></article>;}
interface OptionRow {key:string;label:string;paths:string[];current:Data;past:Data;changed:boolean;}
interface RestoreOptions {currentVersion:number;revision:number;pastVersion:number;rows:OptionRow[];}
interface RestorePlan {planHash:string;changed:boolean;currentVersion:number;historicalVersion:number;nextVersion:number;changes:Array<{path:string;before:unknown;after:unknown}>;references:unknown[];beforeReferences:unknown[];warnings:string[];placementCount:number;}
function RestoreAndManage({target:t,onSaved,manage,initialPast}:{manage:boolean;initialPast?:number;target:Target;onSaved:()=>Promise<void>}){
 const {employee}=useAuth(),key=`catalog.${manage?'manage':'restore'}.v1:${employee?.id}:${t.kind}:${t.entityId}`,[draft,setDraft]=useState(()=>{try{const v=JSON.parse(sessionStorage.getItem(key)??'{}') as {past?:number;fields?:string[];reason?:string};if(initialPast && v.past!==initialPast)return {past:initialPast,fields:[] as string[],reason:''};return {past:typeof v.past==='number'?v.past:t.versions.find(v=>v.number<t.currentVersionNumber)?.number??t.currentVersionNumber,fields:Array.isArray(v.fields)?v.fields.filter(f=>typeof f==='string'):[],reason:typeof v.reason==='string'?v.reason:''};}catch{return {past:initialPast??t.currentVersionNumber,fields:[] as string[],reason:''};}}),[all,setAll]=useState(false),[plan,setPlan]=useState<RestorePlan|null>(null),[notice,setNotice]=useState(''),[intent,setIntent]=useState(''),commands=useCatalogWorkspaceCommands(),[preparePlan,{loading:comparing,error:planError}]=useLazyQuery<{catalogRestorePlan:RestorePlan}>(PLAN,{fetchPolicy:'network-only'}),[management,{loading:planningLink}]=useLazyQuery<{catalogManagementPlan:Data}>(MANAGEMENT,{fetchPolicy:'network-only'}),options=useQuery<{catalogRestoreOptions:RestoreOptions}>(OPTIONS,{skip:manage,variables:{input:{kind:t.kind,entityId:t.entityId,historicalVersion:draft.past}},fetchPolicy:'network-only'}),rows=options.data?.catalogRestoreOptions.rows??[];
 useEffect(()=>{try{sessionStorage.setItem(key,JSON.stringify(draft));}catch{}},[key,draft]);
 useEffect(()=>{if(!manage)void options.refetch();commands.discardPreview();setPlan(null);},[t.currentVersionNumber]);
 function patch(v:Partial<typeof draft>){setDraft(d=>({...d,...v}));commands.discardPreview();setPlan(null);setNotice('');}
 const base={kind:t.kind,entityId:t.entityId,expectedVersionNumber:t.currentVersionNumber,expectedRevision:t.revision,reason:draft.reason},input={...base,historicalVersion:draft.past,fields:draft.fields};
 async function prepare(){setIntent('RESTORE');setNotice('');commands.discardPreview();try{const result=await preparePlan({variables:{input}});const p=result.data?.catalogRestorePlan;if(!p)return;setPlan(p);await commands.plan('CONTENT_RESTORE',{...input,planHash:p.planHash});}catch(e){setNotice((e as Error).message);}}
 const savingManagement=useRef(false);
 async function saveManagement(){
   if(savingManagement.current||!draft.reason.trim())return;
   savingManagement.current=true;
   setNotice('');
   try{
     let preview:typeof commands.preview|undefined=commands.preview;
     if(!preview){
       if(intent==='ACTIVE'||intent==='INACTIVE'){
         preview=await commands.plan('LIFECYCLE',{kind:t.kind,entityId:t.entityId,expectedRevision:t.revision,usageStatus:intent,reason:draft.reason});
       }else{
         const result=await management({variables:{input:{...base,action:intent}}});
         if(result.data)preview=await commands.plan('PLACE_SAVE',result.data.catalogManagementPlan);
       }
     }
     if(preview)await apply(preview);
   }catch(error){setNotice((error as Error).message);}
   finally{savingManagement.current=false;}
 }
 async function apply(preview=commands.preview){const r=await commands.applyPrepared(preview);if(!r)return;if(r.status==='FAILED'){setNotice(r.errorMessage??'저장하지 못했습니다. 선택과 사유를 유지하고 다시 비교해주세요.');return;}setNotice(r.status==='UNCHANGED'?'같은 값이므로 새 버전을 만들지 않았습니다.':intent==='RESTORE'?`선택한 값을 새 버전으로 저장했습니다.`:`${managementLabels[intent]} 작업을 저장했습니다.`);setPlan(null);if(manage){setIntent('');setDraft(v=>({...v,reason:''}));}await onSaved();if(!manage)await options.refetch();}
 const reasonField=<label className="grid gap-2 text-sm">{manage?'변경 사유':'이 값을 다시 쓰는 이유'} · 필수<textarea aria-label={manage?'상태·연결 변경 사유':'복원 관리 사유'} className={control+' !h-24'} maxLength={500} value={draft.reason} onChange={e=>patch({reason:e.target.value})}/></label>;
 const differences=rows.filter(row=>row.changed);
 const selectedRows=rows.filter(row=>draft.fields.includes(row.key));
 const visibleRows=rows.filter(row=>all||row.changed||draft.fields.includes(row.key));
 const restoreColumns: DatasetColumn<OptionRow>[] = [
   {
     key:'field', label:'항목', rowHeader:true,
     headerCell:<th scope="col"><label><DatasetSelectAll label="표시된 항목 전체 선택" total={visibleRows.length}
       selected={selectedRows.length} onChange={checked=>patch({fields:checked?visibleRows.map(row=>row.key):[]})}/>항목</label></th>,
     render:row=><label><input type="checkbox" aria-label={`복원 선택 ${row.label}`} checked={draft.fields.includes(row.key)}
       onChange={e=>patch({fields:e.target.checked?[...draft.fields,row.key]:draft.fields.filter(f=>f!==row.key)})}/>{row.label}</label>,
   },
   ...(['current','past'] as const).map(key=>({
     key, label:key==='current'?`현재 값 · v${t.currentVersionNumber}`:`가져올 값 · v${draft.past}`,
     render:(row:OptionRow)=>{
       const entries=Object.entries(row[key]);
       return entries.map(([path,v])=><div key={path}>
         {entries.length>1&&<small>{caption(path)} </small>}<ValueContent value={v} path={path}/>
       </div>);
     },
   })),
 ];
 const busy=comparing||commands.loading||planningLink;
 const lifecycle=t.usageStatus==='ACTIVE'?'INACTIVE':'ACTIVE';
 const managementLabels:Record<string,string>={ACTIVE:'사용 재개',INACTIVE:'사용 중지',CLEAR_CLASSIFICATION:'지역 분류 해제',UNLINK_LODGING:'숙소 연결 해제'};
 const managementEffects:Record<string,string>={
   ACTIVE:'필수 정보를 확인한 뒤 새 일정에서 선택할 수 있게 합니다.',
   INACTIVE:'새 일정에서 선택할 수 없습니다. 기존 일정은 쓰던 값을 유지합니다.',
   CLEAR_CLASSIFICATION:'이 장소에 지정된 지역과 상위 장소에서 가져온 지역 분류를 해제합니다.',
   UNLINK_LODGING:'이 장소의 숙소 연결과 역할을 해제합니다.'
 };
 function selectManagement(next:string){
   commands.discardPreview();
   commands.clearMessage();
   setNotice('');
   setIntent(next);
 }
 const regionCount=Array.isArray(t.content.placeRegions)?t.content.placeRegions.length:0;
 const classification=t.content.classification as {parentId?:string;mode?:string}|null;
 const hasLodging=Boolean(t.content.accommodationId||t.content.accommodationParent||t.content.lodgingRole);
 const alreadyUnlinked:Record<string,boolean>={
   CLEAR_CLASSIFICATION:!regionCount&&!classification?.parentId&&classification?.mode==='CLEARED',
   UNLINK_LODGING:!hasLodging
 };
 const linkStates:Record<string,string>={
   CLEAR_CLASSIFICATION:classification?.parentId?`상위 장소에서 가져옴 · 지역 ${regionCount}개`:`연결된 지역 ${regionCount}개`,
   UNLINK_LODGING:hasLodging?'연결됨':'연결 없음'
 };
 function closeComparison(){
   commands.discardPreview();
   commands.clearMessage();
   setPlan(null);
 }
 return <>{!manage&&<section aria-label="과거 값 가져오기">
   <fieldset className="restore-layout" disabled={busy}>
     <section className="restore-panel">
       <header className="restore-heading">
         <h2>가져올 항목</h2>
         <RefreshButton title="현재 값 다시 조회" aria-label="현재 값 다시 조회"
           onClick={()=>{closeComparison();void options.refetch();void onSaved();}}/>
       </header>
       <div className="restore-source">
         <label>가져올 버전 <AppSelect aria-label="복원 참고 버전" className={datasetControlClass}
           value={draft.past} onChange={e=>patch({past:Number(e.target.value),fields:[]})}>
           {t.versions.map(v=><option key={v.number} value={v.number}>v{v.number}{v.number===t.currentVersionNumber?' (현재)':''}</option>)}
         </AppSelect></label>
         <Link className="restore-link" to={`/dataset/versions?kind=${t.kind}&id=${t.entityId}&version=${draft.past}`}>버전 내용 보기</Link>
       </div>
       {options.loading?<p role="status">두 버전을 비교하고 있습니다…</p>:options.error?<p role="alert">{options.error.message}</p>:<>
         <div className="restore-tools"><strong>달라진 항목 {differences.length}개</strong>
           <label><input type="checkbox" checked={all} onChange={e=>setAll(e.target.checked)}/> 같은 값도 표시</label>
         </div>
         {!visibleRows.length&&<p className="restore-empty">{t.versions.length===1?'처음 저장한 버전입니다.':`현재 v${t.currentVersionNumber}와 값이 같습니다.`}</p>}
         {!!visibleRows.length && <DatasetTable variant="review" className="restore-table" aria-label="가져올 값 선택">
           <DatasetTableContent columns={restoreColumns} rows={visibleRows} rowKey={row=>row.key}
             isSelected={row=>draft.fields.includes(row.key)}/>
         </DatasetTable>}
       </>}
     </section>
     <section className="restore-panel restore-selection">
       <h2>저장할 항목 <small>{selectedRows.length}개</small></h2>
       {selectedRows.length?<ul>{selectedRows.map(row=><li key={row.key}>{row.label}</li>)}</ul>:<p className="restore-hint">가져올 값에 체크하세요.</p>}
       {reasonField}
       <DatasetButton variant="primary" disabled={busy||!selectedRows.length||!draft.reason.trim()||options.loading||!!options.error}
         onClick={()=>void prepare()}>저장 전 미리보기</DatasetButton>
     </section>
   </fieldset>
   {plan&&commands.preview&&<JourneyDialog title="새 버전 미리보기" wide busy={commands.loading} onClose={closeComparison}>
     <div className="restore-confirm">
       <header><h3>{String(t.content.name)}</h3><p>{plan.changed?`현재 v${plan.currentVersion} → 새 버전 v${plan.nextVersion}`:'현재 버전 유지'}</p></header>
       {plan.changes.length?<div className="min-w-0 overflow-x-auto"><DatasetReviewTable className="restore-table"><thead><tr><th scope="col">항목</th><th scope="col">현재 값</th><th scope="col">저장할 값</th></tr></thead>
         <tbody>{plan.changes.map(c=><tr key={c.path}><th scope="row">{caption(c.path)}</th><td><ValueContent value={c.before} path={c.path}/></td><td><ValueContent value={c.after} path={c.path}/></td></tr>)}</tbody>
       </DatasetReviewTable></div>:<p>선택한 값이 현재 값과 같습니다.</p>}
       <section className="history-reason"><h3>변경 사유</h3><p>{draft.reason}</p></section>
       {(plan.placementCount>0||plan.references.length>0||plan.beforeReferences.length>0)&&<details className="history-ids"><summary>연결된 구성 확인 · 배치 {plan.placementCount}개</summary>
         <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words">{JSON.stringify({현재:plan.beforeReferences,가져올값:plan.references},null,2)}</pre>
       </details>}
       {plan.warnings.map(w=><p key={w}>{w}</p>)}
       {(notice||commands.message)&&<p role="status">{notice||commands.message}</p>}
       <footer><DatasetButton disabled={commands.loading} onClick={closeComparison}>다시 선택</DatasetButton>
         <DatasetButton variant="primary" disabled={commands.loading} onClick={()=>void apply()}>{commands.loading?'저장 중…':plan.changed?`v${plan.nextVersion}로 저장`:'현재 버전 유지'}</DatasetButton></footer>
     </div>
   </JourneyDialog>}
 </section>}{manage&&<section aria-label="사용 상태 연결 관리">
   <div className="restore-panel manage-actions">
     <div className="history-status-group">
       <div className="manage-status">
         <h2>새 일정에서 사용</h2>
         <p data-active={t.usageStatus==='ACTIVE'}>{pretty(t.usageStatus)}</p>
       </div>
       <DatasetButton disabled={employee?.role!=='ADMIN'||busy} onClick={()=>selectManagement(lifecycle)}>{managementLabels[lifecycle]}</DatasetButton>
     </div>
     {employee?.role!=='ADMIN'&&<p className="restore-hint">관리자가 사용 상태를 변경할 수 있습니다.</p>}
     <p className="text-xs text-slate-500">준비 상태 · {pretty(t.draftCompleteness)}</p>
     <section className="manage-links"><div className="manage-row">
       <h2><HistoryUsage kind={t.kind} id={t.entityId}/></h2>
       <Link className="history-usage" to={`/dataset/usage?kind=${t.kind}&id=${t.entityId}`}>사용처 보기 →</Link>
     </div></section>
     {t.management.length>0&&<section className="manage-links"><h2>장소 연결</h2>
       {t.management.map(m=><div className="manage-row" key={m.action}>
         <dl><dt>{m.action==='CLEAR_CLASSIFICATION'?'지역 분류':'숙소'}</dt><dd>{linkStates[m.action]}</dd></dl>
         {!alreadyUnlinked[m.action]&&<DatasetButton disabled={busy} onClick={()=>selectManagement(m.action)}>{managementLabels[m.action]??m.label}</DatasetButton>}
       </div>)}
     </section>}
   </div>
   {intent&&<JourneyDialog title={managementLabels[intent]??'연결 변경'} busy={busy} onClose={()=>selectManagement('')}>
     <div className="restore-confirm">
       <header><h3>{String(t.content.name)}</h3><p>{intent==='ACTIVE'||intent==='INACTIVE'?`${pretty(t.usageStatus)} → ${pretty(intent)}`:`${linkStates[intent]} → 연결 해제`}</p></header>
       <p>{managementEffects[intent]}</p>
       <fieldset disabled={busy}>{reasonField}</fieldset>
       {(notice||commands.message)&&<p role="alert">{notice||commands.message}</p>}
       <footer><DatasetButton disabled={busy} onClick={()=>selectManagement('')}>취소</DatasetButton>
         <DatasetButton variant="primary" disabled={busy||!draft.reason.trim()} onClick={()=>void saveManagement()}>
           {busy?'저장 중…':managementLabels[intent]}
         </DatasetButton></footer>
     </div>
   </JourneyDialog>}
 </section>}
 {(!manage||!intent)&&(notice||commands.message||planError)&&<p role={planError?'alert':'status'} className="rounded-lg bg-slate-50 p-3 text-sm">{notice||commands.message||planError?.message}</p>}
 </>;
}

function ValueContent({value,path}:{value:unknown;path:string}){const text=pretty(value,path);return text.length>240?<details><summary className="cursor-pointer py-2 text-violet-700">전체 값·고정 구성 펼치기</summary><pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs">{JSON.stringify(value,null,2)}</pre></details>:<>{text}</>;}
function HistoryUsage({kind,id}:{kind:Kind;id:string}){const q=useCatalogUsage({kind,entityId:id}),r=q.data?.catalogUsageReport;return <span>{q.error?'사용처 조회 실패':r?`연결된 사용처 ${r.counts.owners}곳`:'사용처 확인 중…'}</span>;}
