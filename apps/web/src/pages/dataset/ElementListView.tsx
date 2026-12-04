import { AppSelect } from '../../components/AppSelect';
import { RefreshButton } from '../../components/RefreshButton';
import {CatalogRowDetail, DetailFacts} from './CatalogRowDetail';
import {SetMemberFacts, UsageDetail} from './ElementRowFacts';
import {DatasetSearchSection, DatasetFilterChoices, DatasetSearchInput, DatasetSearchPicker} from '../../features/dataset/DatasetSearchSection';
import {DatasetListHeading} from '../../features/dataset/DatasetListHeading';
import {JourneyIcon} from './JourneyIcon';
import {DatasetSortHeader} from '../../features/dataset/DatasetSortHeader';
import {BulkLink} from '../../features/dataset/BulkLink';
import {gql,useQuery} from '@apollo/client';
import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {useNavigate} from 'react-router-dom';
import {catalogSetDefinitionSchema,ELEMENT_ACTION_TYPES,VALUE_STATE_LABEL} from '@tour/validation';
import {createSetSeed} from '../../features/dataset/element-set';
import {useAuth} from '../../features/auth/context';
import {useCatalogWorkspaceCommands} from '../../features/dataset/catalog-workspace-hooks';
import {elementDefinition,type ElementWorkspaceRow} from '../../features/dataset/element-workspace';
import {elementListStateSchema,elementListSelectionSchema,elementListLookups,initialElementList,elementOverview,filterElementList,filterElementUses,listColumns,listColumnLabels,type ElementListState,type ElementListContext,type ElementUsageRow} from '../../features/dataset/element-list';
import {usePlaceWorkspace} from '../../features/dataset/place-workspace-hooks';
import { DatasetTable, DatasetSelectAll, DatasetTableAction, DatasetSelectionBar, DatasetPagination,DatasetButton,DatasetPageHeader,datasetControlClass} from '../../features/dataset/ui';
const QUERY=gql`query CatalogElementListContext{catalogElementListContext}`;
const emptyContext:ElementListContext={scope:'',usages:[],locations:[],heads:[]};
const control=datasetControlClass+' !h-11 !w-full !min-w-0';
function Field({label,children}:{label:string;children:ReactNode}){return <label className="grid min-w-0 gap-2 text-sm text-slate-600">{label}{children}</label>;}
type ElementListProps={rows:ElementWorkspaceRow[];loading:boolean;error:boolean;refetch:()=>Promise<unknown>};
export function ElementListView(props:ElementListProps){
 const {employee}=useAuth();
 const employeeId=employee?.id??'unknown';
 return <EmployeeElementList key={employeeId} employeeId={employeeId} {...props}/>;
}
function EmployeeElementList({rows,loading,error,refetch,employeeId}:ElementListProps&{employeeId:string}){
 const navigate=useNavigate(),commands=useCatalogWorkspaceCommands(),places=usePlaceWorkspace();
 const key=`catalog.element.list.v1:${employeeId}`;
 const [state,setState]=useState(()=>{try{return elementListStateSchema.parse(JSON.parse(sessionStorage.getItem(key)??'{}'));}catch{return initialElementList();}});
 const selectionKey=key+':selection';
 const [selected,setSelected]=useState(()=>{
  try{return elementListSelectionSchema.parse(JSON.parse(sessionStorage.getItem(selectionKey)??'[]'));}
  catch{return [];}
 });
 const [advanced,setAdvanced]=useState(false),[columns,setColumns]=useState(false),[duplicate,setDuplicate]=useState<ElementWorkspaceRow|null>(null),[name,setName]=useState(''),[reason,setReason]=useState(''),[notice,setNotice]=useState('');
 const contextQuery=useQuery<{catalogElementListContext:ElementListContext}>(QUERY,{fetchPolicy:'network-only'}),context=contextQuery.error?undefined:contextQuery.data?.catalogElementListContext;
 const restored=useRef(false),panel=useRef<HTMLElement>(null),detailTrigger=useRef<HTMLButtonElement|null>(null);
 const closeDetail=()=>{setState(s=>({...s,detailKey:undefined}));detailTrigger.current?.focus({preventScroll:true});};
 const showDetail=(id:string,trigger:HTMLButtonElement)=>{detailTrigger.current=trigger;setState(s=>({...s,detailKey:id}));};
 useEffect(()=>{if(duplicate)panel.current?.scrollIntoView({block:'start',behavior:'smooth'});},[duplicate]);
 useEffect(()=>{try{sessionStorage.setItem(key,JSON.stringify(state));}catch{/* The current in-memory view stays usable. */}},[key,state]);
 useEffect(()=>{try{sessionStorage.setItem(selectionKey,JSON.stringify(selected));}catch{/* In-memory selection is still available. */}},[selectionKey,selected]);
 useEffect(()=>{if(!restored.current&&!loading&&(context||contextQuery.error)){restored.current=true;window.scrollTo(0,state.scroll);}},[context,contextQuery.error,loading,state.scroll]);
 const patch=(update:Partial<ElementListState>)=>setState(s=>({...s,...update,page:update.page??1}));
 const go=(id:string)=>{const next={...state,scroll:window.scrollY};try{sessionStorage.setItem(key,JSON.stringify(next));}catch{}setState(next);navigate(`/dataset/elements/${id}`);};
 const ctx=context??emptyContext;
 const index=useMemo(()=>elementListLookups(ctx),[ctx]);
 const filtered=useMemo(()=>state.tab==='SOURCES'?filterElementList(rows,ctx,state,index):[],[rows,ctx,state,index]);
 const uses=useMemo(()=>state.tab==='USES'?filterElementUses(rows,ctx,state,index):[],[rows,ctx,state,index]);
 const total=state.tab==='SOURCES'?filtered.length:uses.length,page=Math.min(state.page,Math.max(1,Math.ceil(total/state.size))),pageSources=filtered.slice((page-1)*state.size,page*state.size),pageUses=uses.slice((page-1)*state.size,page*state.size);
 const sourceDetail=pageSources.find(r=>r.id===state.detailKey);
 const useDetail=pageUses.find(r=>r.key===state.detailKey);
 const selectable=(row:ElementWorkspaceRow)=>row.usageStatus==='ACTIVE'&&row.draftCompleteness==='READY'&&row.editable&&!!row.currentVersionNumber&&(row.composition!=='SET'||catalogSetDefinitionSchema.safeParse((row.content as Record<string,unknown>).setDefinition).success);
 const pageSelectable=pageSources.filter(row=>!!row.currentVersionNumber);
 const selectedOnPage=pageSelectable.filter(row=>selected.some(item=>item.id===row.id)).length;
 const togglePage=()=>setSelected(old=>selectedOnPage===pageSelectable.length?old.filter(item=>!pageSelectable.some(row=>row.id===item.id)):[...old,...pageSelectable.filter(row=>!old.some(item=>item.id===row.id)).map(row=>({id:row.id,version:row.currentVersionNumber!}))].slice(0,200));
 const hiddenSelected=selected.filter(item=>!filtered.some(row=>row.id===item.id)).length;
 const selectedCurrent=selected.every(s=>rows.some(r=>r.id===s.id&&r.currentVersionNumber===s.version&&selectable(r)));
 const needsContext=state.tab==='USES'||Boolean(state.country||state.region||state.owner||state.usage||state.valueState)||['usage','updated'].includes(state.sort);
 const contextUnavailable=!!contextQuery.error&&!context;
 const failed=error||needsContext&&contextUnavailable,busy=loading||needsContext&&contextQuery.loading&&!context;
 const refresh=()=>void Promise.allSettled([refetch(),contextQuery.refetch(),places.refetch()]);
 const select=(field:keyof ElementListState,label:string,options:Array<[string,string]>)=>field==='owner'||field==='place'
   ? <DatasetSearchPicker label={label} options={options.map(([id,text])=>({id,label:text}))} value={String(state[field])} onChange={value=>patch({[field]:value})}/>
   : <Field label={label}><AppSelect aria-label={label} className={control} value={String(state[field])} onChange={e=>patch({[field]:e.target.value})}><option value="">전체</option>{options.map(([v,l])=><option key={v} value={v}>{l}</option>)}</AppSelect></Field>;
 async function copy(){const receipt=await commands.apply();if(!receipt||receipt.status!=='SUCCEEDED')return;const id=(receipt.result as {entityId?:string}).entityId;if(id){setNotice('새 코드의 비활성 초안으로 복제했습니다. 기존 배치와 시험값은 복제하지 않았습니다.');setDuplicate(null);await refetch();go(id);}}
 function sortHeader(field: ElementListState['sort'], label: string) {
   return <DatasetSortHeader key={field} label={label} field={field} sort={state.sort} descending={state.descending} onChange={patch}/>;
 }
 const useColumns = ['code','version','duration','usages','updated'] as const;
 const columnOptions = state.tab === 'SOURCES' ? listColumns : useColumns;
 const visibleUseColumns = state.columns.filter(col => useColumns.some(key => key === col));
 const sourceCodes = useMemo(() => new Map(rows.map(row => [row.id, row.code])), [rows]);
 function columnHeader(col: typeof listColumns[number]) {
   const label = state.tab === 'USES' && col === 'updated' ? '사용처 수정일' : listColumnLabels[col];
   switch(col) {
     case 'usages': return sortHeader('usage',label);
     case 'code': case 'version': case 'duration': case 'updated': return sortHeader(col,label);
     default: return <th scope="col" key={col}>{label}</th>;
   }
 }
 function useCell(use: ElementUsageRow, col: typeof listColumns[number]) {
   switch(col) {
     case 'code': return sourceCodes.get(use.elementId);
     case 'version': return 'v'+use.version;
     case 'duration': return elementOverview(use.content).label('duration').text;
     case 'usages': return index.usageCount(use.elementId)+'곳';
     case 'updated': return index.heads.get(use.ownerKind+':'+use.ownerId)?.updatedAt.slice(0,10) ?? '기록 없음';
   }
 }
 function cell(row:ElementWorkspaceRow,col:typeof listColumns[number]):ReactNode{
  const view=elementOverview(row.content),location=index.locations.get(JSON.stringify([row.id,row.currentVersionNumber]));
  switch(col){
   case'code':return row.code;
   case'version':return row.currentVersionNumber ? 'v'+row.currentVersionNumber : '미기록';
   case'type':return view.def?<><p>{ELEMENT_ACTION_TYPES[view.def.type].label}</p><p className="dataset-table-meta mt-1 text-slate-500">{Object.entries(ELEMENT_ACTION_TYPES[view.def.type].actions).find(([k])=>k===view.def?.action)?.[1]}</p></>:row.composition==='SET'?'세트 구성 기준':<span className="text-amber-800">분류 검토 필요</span>;
   case'place':return !context&&view.placeId?(contextUnavailable?'조회 미확인':'확인 중'):location?<><p>{location.name}</p><p className="dataset-table-meta mt-1 text-slate-500">장소 v{location.version??'미확인'}</p></>:({DEFERRED:'배치 후 결정',SAME_START:'시작 위치와 동일',PREVIOUS_END:'앞 일정 종료 위치 참조',NEXT_START:'다음 일정 시작 위치 참조',REGION:'권역 기준'} as Record<string,string>)[view.placeMode]??'미설정';
   case'duration':{const value=index.valueStates.get(JSON.stringify([row.id,row.currentVersionNumber]))?.find(v=>v.key==='duration');return <><p className="whitespace-nowrap">{value&&['MISSING_DATA','UNINTEGRATED','CALCULATION_ERROR'].includes(value.state)?VALUE_STATE_LABEL[value.state as keyof typeof VALUE_STATE_LABEL]:view.label('duration').text}</p>{view.label('duration').text!==view.label('duration').modeLabel&&<p className="dataset-table-meta mt-1 text-slate-500">{view.label('duration').modeLabel}</p>}</>;}
   case'cost':return <><p>{view.cost}</p><p className="dataset-table-meta mt-1 text-slate-500">실제 총액은 상세에서 시험</p></>;
   case'text':return <p className="max-w-64">{row.content.customerText||'문구 없음'}</p>;
   case'usages':return context?<button className="min-h-11 whitespace-nowrap font-medium text-violet-700 hover:underline" onClick={()=>{patch({tab:'USES',search:'',type:'',composition:'',status:'',review:'',place:'',country:'',region:'',mode:'',valueState:'',min:'',max:'',condition:'',weekday:'',costUnit:'',usage:'',owner:'',difference:'',override:''});patch({search:row.id,tab:'USES'});}}>{ctx.unresolvedOwners?.length?'확인된 ':''}{index.usageCount(row.id)}곳 · {index.usages.get(row.id)?.length??0}배치</button>:contextUnavailable?'조회 미확인':'확인 중';
   case'status':return <span className={'dataset-table-badge inline-flex whitespace-nowrap rounded-full px-3 py-1 '+(row.usageStatus==='ACTIVE'?'bg-emerald-50 text-emerald-800':'bg-slate-100 text-slate-600')}>{row.usageStatus==='ACTIVE'?'사용 중':'사용 중지'}</span>;
   case'settings':return <span className={'dataset-table-badge inline-flex rounded-full px-3 py-1 '+(row.draftCompleteness==='READY'?'bg-emerald-50 text-emerald-800':'bg-amber-50 text-amber-800')}>{row.draftCompleteness==='READY'?'설정됨':'설정 중'}</span>;
   case'operations':return view.ops?({CUSTOM:'개별 운영시간',REFERENCE:'장소·숙소 참조',CLOSED:'운영 안 함',UNRESTRICTED:'자체 시간 제한 없음',UNSET:'운영 미설정'} as Record<string,string>)[view.ops.mode??'UNSET']:'운영조건 미설정';
   case'updated':return index.heads.get(`ELEMENT:${row.id}`)?.updatedAt.slice(0,10)??(context?'기록 없음':'조회 미확인');
  }
 }
 const resetFilters=()=>setState(s=>({...initialElementList(),tab:s.tab,columns:s.columns,size:s.size,sort:s.sort,descending:s.descending,composition:s.composition}));
 const advancedCount=[state.review,state.mode,state.valueState,state.min,state.max,state.costUnit,state.condition,state.weekday,state.usage,state.owner,state.difference,state.override,state.field!=='duration'].filter(Boolean).length;
 const hasFilters=Boolean(advancedCount||state.search||state.type||state.status||state.place||state.country||state.region);
 return <div className="element-list-workspace grid min-w-0 gap-5">
 <DatasetPageHeader breadcrumb="일정 데이터 관리 / 일정요소" title="일정요소" description="여행에 쓸 활동을 찾고 관리해요. 항목을 선택하면 묶어서 작업할 수 있어요." actions={<><BulkLink kind="ELEMENT"/><BulkLink kind="SET"/><DatasetButton onClick={()=>navigate('/dataset/temporary-elements')}>임시 활동 검토</DatasetButton><DatasetButton onClick={()=>go('new-set')}>+ 세트 만들기</DatasetButton><DatasetButton variant="primary" onClick={()=>go('new')}>+ 일정요소 등록</DatasetButton></>}/>
 {notice&&<p role="status" className="rounded-lg bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</p>}
 <div className="dataset-tabs" role="group" aria-label="일정요소 목록 보기">{(['SOURCES','USES'] as const).map(tab=><DatasetButton key={tab} variant={state.tab===tab?'primary':'outline'} aria-pressed={state.tab===tab} onClick={()=>{patch({tab,detailKey:undefined});}}>{tab==='SOURCES'?'활동·세트 원본':'이 활동을 쓰는 곳'}</DatasetButton>)}<span className="text-xs leading-5 text-slate-500">{state.tab==='SOURCES'?'활동과 세트의 최신 버전을 보여줘요.':'현재 세트·블록·여정에 들어 있는 활동을 보여줘요. 고객 견적은 조회 범위에서 제외돼요.'}</span></div>
 {contextUnavailable&&<div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><p role="alert">사용 경로와 연결 근거를 불러오지 못했습니다. 기본 조건으로 원본을 검색할 수 있습니다.</p><DatasetButton disabled={contextQuery.loading} onClick={()=>void contextQuery.refetch().catch(()=>undefined)}>사용 경로 다시 조회</DatasetButton>{state.tab==='SOURCES'&&needsContext&&<DatasetButton onClick={()=>patch({country:'',region:'',owner:'',usage:'',valueState:'',sort:'name'})}>확인되지 않은 조건 해제</DatasetButton>}</div>}
 {Boolean(ctx.unresolvedOwners?.length)&&<p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">미고정 기존 구성 {ctx.unresolvedOwners!.length}개가 있어 사용 경로 집계가 완전하지 않습니다. 확인된 고정 경로만 표시하며, 0건은 실제 미사용 확정이 아닙니다.</p>}
 <DatasetSearchSection title="일정요소 검색" onReset={resetFilters} resetDisabled={!hasFilters}>
 <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[1.5fr_repeat(4,minmax(0,1fr))]"><Field label="이름·ID·고객 문구"><DatasetSearchInput aria-label="일정요소 검색" className={control} placeholder="이름 · ID · 고객 문구" value={state.search} onChange={e=>patch({search:e.target.value})}/></Field>{select('country','국가',[...new Set(ctx.locations.flatMap(l=>l.country?[l.country]:[]))].map(v=>[v,v]))}{select('region','권역',(places.data?.catalogPlaceWorkspace.regions??[]).map(r=>[r.id,String(r.content.name)]))}{select('place','목적지·장소',[['DEFERRED','배치 후 결정'],['UNSET','미설정'],...Array.from(new Map(ctx.locations.map(l=>[l.placeId,l.name]))).map(([id,label]):[string,string]=>[id,label])])}{select('type','요소 유형',Object.entries(ELEMENT_ACTION_TYPES).map(([k,v])=>[k,v.label]))}</div>
 <div className="dataset-search-footer"><DatasetFilterChoices label="사용 상태" value={state.status} options={[['','전체'],['ACTIVE','사용 중'],['INACTIVE','사용 중지']]} onChange={status=>patch({status})}/>
 <button type="button" className="journey-advanced-button" aria-expanded={advanced} onClick={()=>setAdvanced(v=>!v)}>상세 조건{advancedCount>0 && <b>{advancedCount}</b>}<JourneyIcon name="down"/></button></div>
 {advanced&&<div className="grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2 xl:grid-cols-4">{select('field','검사할 값',[['duration','기본 시간'],['distance','거리'],['fuelCost','유류 원가'],['capacity','회차 정원']])}{select('mode','값 설정 방식',[['FIXED','고정값'],['REFERENCE','참조 규칙'],['FORMULA','계산식'],['UNSET','미설정'],['DEFERRED','배치 후 결정'],['NONE','해당 없음']])}{select('valueState','값 확인 상태',Object.entries(VALUE_STATE_LABEL))}{select('review','분류 확인',[['REVIEW_REQUIRED','기존 분류 검토 필요'],['CONFIRMED','유형·세트 기본정보 확인됨']])}<Field label="고정 기본 시간 이상 · 분"><input type="number" min="0" aria-label="고정 기본 시간 이상 · 분" className={control} value={state.min} onChange={e=>patch({min:e.target.value})}/></Field><Field label="고정 기본 시간 이하 · 분"><input type="number" min="0" aria-label="고정 기본 시간 이하 · 분" className={control} value={state.max} onChange={e=>patch({max:e.target.value})}/></Field>{select('costUnit','비용 과금 단위',[['ONCE','발생당'],['CUSTOMER','해당 고객당'],['ALL_PEOPLE','고객+가이드'],['VEHICLE','차량당'],['ROOM','객실당'],['NIGHT','박당'],['ROOM_NIGHT','객실×박당'],['MNT','MNT 고정 단가'],['KRW','KRW 고정 단가']])}{select('condition','운영조건',[['NONE','운영조건 미설정'],['CUSTOM','개별 운영시간'],['REFERENCE','장소·숙소 기준 참조'],['UNRESTRICTED','자체 시간 제한 없음'],['CLOSED','운영 안 함'],['RESERVATION','예약 필요']])}{select('weekday','운영 규칙 요일',['일','월','화','수','목','금','토'].map((v,i)=>[String(i),v+'요일']))}{select('usage','사용처 여부',[['USED','사용 경로 있음'],['NONE','확인된 사용 경로 없음']])}{select('owner','사용처 원본',Array.from(new Map(ctx.usages.map(u=>[u.ownerId,u.ownerName]))).map(([id,label])=>[id,label]))}{state.tab==='USES'&&<>{select('difference','최신 원본과 버전 차이',[['YES','버전 다름'],['NO','같은 버전']])}{select('override','개별값 여부',[['YES','경로에 개별값 있음'],['NO','경로에 개별값 없음']])}</>}<p className="text-xs leading-5 text-slate-500 sm:col-span-2 xl:col-span-4">숫자 비교는 확인된 고정 기본 시간만 분으로 환산합니다. 계산식·참조·미정은 0분으로 취급하지 않습니다. 요일은 저장된 규칙 기준이며 특정 날짜의 예약 가능 판정이 아닙니다.</p></div>}
 </DatasetSearchSection>
 <div data-list-kind={state.tab} className={'catalog-list-detail-layout'+(!busy&&!failed&&(sourceDetail||useDetail)?' has-detail':'')}>
 <section className="min-w-0 rounded-xl border border-slate-200 bg-white">
 <DatasetListHeading title={state.tab==='SOURCES'?'원본 목록':'사용본 목록'} count={busy?'조회 중':failed?'조회 실패':total+'건'}
   mode="filter" groupLabel="요소 구분" value={state.composition} onChange={composition=>patch({composition})}
   choices={[{value:'',label:'전체'},{value:'SINGLE',label:'단일 요소'},{value:'SET',label:'요소 세트'}]}>
   <button type="button" title="열 설정" aria-label="열 설정" aria-expanded={columns} onClick={()=>setColumns(v=>!v)}><JourneyIcon name="columns"/></button>
   <RefreshButton title="새로고침" aria-label="새로고침" disabled={busy} onClick={refresh}/>
 </DatasetListHeading>
 {state.tab==='SOURCES'&&<DatasetSelectionBar count={selected.length} onClear={()=>setSelected([])} note={<>{selected.length>=200&&<span className="text-xs">한 번에 최대 200개까지 선택할 수 있어요.</span>}{hiddenSelected>0&&<span className="text-xs">검색 결과 밖 {hiddenSelected}개 포함</span>}{!selectedCurrent&&<p className="text-xs text-amber-800">세트로 묶으려면 모든 항목이 사용 중·설정 완료 상태이고, 선택한 버전이 최신이어야 합니다.</p>}</>}
   actions={<>{selected.some(item=>rows.some(row=>row.id===item.id&&row.composition!=='SET'))&&<BulkLink kind="ELEMENT" ids={selected.filter(s=>rows.some(r=>r.id===s.id&&r.composition!=='SET')).map(s=>s.id)}/>}{selected.some(item=>rows.some(row=>row.id===item.id&&row.composition==='SET'))&&<BulkLink kind="SET" ids={selected.filter(s=>rows.some(r=>r.id===s.id&&r.composition==='SET')).map(s=>s.id)}/>}<DatasetButton disabled={!selectedCurrent||busy||failed} onClick={()=>{try{const token=createSetSeed(employeeId,selected);go(`new-set?seed=${token}`);}catch(e){setNotice((e as Error).message);}}}>세트로 묶기</DatasetButton></>}/>}
 {columns&&<div className="flex flex-wrap gap-3 border-b border-slate-100 p-5">{columnOptions.map(col=><div key={col} className="flex min-h-11 items-center gap-1"><label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm"><input type="checkbox" checked={state.columns.includes(col)} onChange={e=>patch({columns:e.target.checked?[...state.columns,col]:state.columns.filter(c=>c!==col)})}/>{listColumnLabels[col]}</label>{state.columns.includes(col)&&<button aria-label={`${listColumnLabels[col]} 열 앞으로`} className="min-h-11 px-2 text-violet-700" disabled={state.columns.indexOf(col)===0} onClick={()=>{const next=[...state.columns],i=next.indexOf(col);if(i>0){[next[i-1],next[i]]=[next[i]!,next[i-1]!]};patch({columns:next});}}>←</button>}</div>)}</div>}
 {failed?<p role="status" className="p-6 text-rose-700">{error?'원본 목록을 확인하지 못했습니다. 새로고침해주세요.':'현재 조건의 결과를 확인할 수 없습니다.'}</p>:busy?<p role="status" className="p-6">원본과 사용 경로를 확인하고 있습니다…</p>:total===0?<div className="grid justify-items-center gap-4 p-10"><p>조건에 맞는 {state.tab==='SOURCES'?'원본':'사용본'}이 없습니다.</p><DatasetButton onClick={resetFilters}>조회 조건 해제</DatasetButton><DatasetButton onClick={()=>go('new')}>+ 새 일정요소 등록</DatasetButton></div>:state.tab==='SOURCES'?<div className="dataset-list-scroll"><DatasetTable scroll="parent" className="w-full min-w-[760px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="px-3 py-4"><label className="element-select-control"><DatasetSelectAll label="현재 페이지 전체 선택" total={pageSelectable.length} selected={selectedOnPage} onChange={togglePage}/></label></th>{sortHeader('name','요소 이름')}<th className="px-4 py-4">구분</th>{state.columns.map(columnHeader)}<th className="px-4 py-4">작업</th></tr></thead><tbody>{pageSources.map(row=><tr key={row.id} data-detail-active={sourceDetail?.id===row.id} className={"border-t border-slate-100 align-top hover:bg-violet-50/30"+(selected.some(item=>item.id===row.id)?" element-row-selected":"")}><td className="px-3 py-5"><label className="element-select-control" title={!row.currentVersionNumber?"저장된 버전이 없어 선택할 수 없습니다.":undefined}><input type="checkbox" aria-label={`${row.content.name} 원본 선택`} disabled={!row.currentVersionNumber||(!selected.some(s=>s.id===row.id)&&selected.length>=200)} checked={selected.some(s=>s.id===row.id)} onChange={e=>setSelected(old=>e.target.checked?[...old,{id:row.id,version:row.currentVersionNumber!}]:old.filter(s=>s.id!==row.id))}/></label></td><td className="min-w-48 px-5 py-4"><button className="dataset-row-title text-left font-semibold text-violet-700 hover:underline" aria-pressed={sourceDetail?.id===row.id} onClick={e=>showDetail(row.id,e.currentTarget)}>{row.content.name}</button><p className="dataset-table-meta mt-1 text-slate-500">{row.code} · {row.currentVersionNumber?`v${row.currentVersionNumber}`:'기준 버전 미기록'}</p></td><td className="px-4 py-6"><span className="dataset-table-badge whitespace-nowrap rounded-full bg-slate-100 px-3 py-1">{row.composition==='SET'?'세트':'단일'}</span></td>{state.columns.map(col=><td key={col} className="min-w-24 px-4 py-5">{cell(row,col)}</td>)}<td className="px-4 py-4"><DatasetTableAction disabled={row.composition==='SET'||!elementDefinition(row)} onClick={()=>{commands.discardPreview();setDuplicate(row);setName(row.content.name+' (복사)');setReason('');}}>복제</DatasetTableAction></td></tr>)}</tbody></DatasetTable></div>:<div className="dataset-list-scroll"><DatasetTable scroll="parent" className="w-full min-w-[760px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{sortHeader('name','요소 이름')}{visibleUseColumns.map(columnHeader)}{['사용처 · 전체 배치 경로','원본과 차이','개별값','확인'].map(l=><th className="px-5 py-4" key={l}>{l}</th>)}</tr></thead><tbody>{pageUses.map(u=><tr key={u.key} data-detail-active={useDetail?.key===u.key} className="border-t border-slate-100 align-top"><td className="px-5 py-4"><button className="dataset-row-title text-left font-semibold text-violet-700" aria-pressed={useDetail?.key===u.key} onClick={e=>showDetail(u.key,e.currentTarget)}>{u.content.name}</button><p className="text-xs text-slate-500">사용 v{u.version} / 최신 v{u.latestVersion??'미확인'}</p></td>{visibleUseColumns.map(col=><td key={col}>{useCell(u,col)}</td>)}<td className="max-w-sm px-5 py-5"><p>{u.ownerName} · v{u.ownerVersion}</p><p className="mt-2 text-xs leading-5 text-slate-500">{u.pathLabels.join(' → ')}</p><p className="dataset-table-meta mt-1 text-slate-500">{u.path.length===1?'직접':'간접'} · {u.path.length}단계</p></td><td className="px-5 py-5">{u.differentVersion?'다른 버전 유지':'동일 버전'}</td><td className="px-5 py-5">{u.hasOverride?'경로에 개별값 있음':'개별값 없음'}</td><td className="px-5 py-4"><DatasetTableAction onClick={e=>showDetail(u.key,e.currentTarget)}>배치 확인</DatasetTableAction></td></tr>)}</tbody></DatasetTable></div>}
 <DatasetPagination label="일정요소 목록" page={page} total={total} pageSize={state.size} unit="건"
   status={failed ? '결과 미확인' : busy ? '조회 중' : undefined}
   note="사용처 수는 고유 상위 원본, 배치 수는 경로별 집계"
   onPageChange={page => patch({page})} sizeOptions={[20, 50, 100] as const} onPageSizeChange={size => patch({size})}/>
 </section>
 {!busy&&!failed&&sourceDetail&&<CatalogRowDetail key={sourceDetail.id} title={sourceDetail.content.name}
   meta={[sourceDetail.code,sourceDetail.currentVersionNumber?'v'+sourceDetail.currentVersionNumber:'기준 버전 미기록',sourceDetail.composition==='SET'?'요소 세트':'단일 활동'].join(' · ')}
   editLabel={sourceDetail.composition==='SET'?'구성 편집':'활동 편집'} reviewLabel={sourceDetail.editable?undefined:'원본 검토'} onAction={()=>go(sourceDetail.id)} onClose={closeDetail}>
   {sourceDetail.composition==='SET'?<><SetMemberFacts row={sourceDetail}/><DetailFacts items={[[ '고객 안내',cell(sourceDetail,'text') ]]}/></>:
   <DetailFacts items={[[ '유형',cell(sourceDetail,'type') ],['기본 소요시간',cell(sourceDetail,'duration')],['기본 위치',cell(sourceDetail,'place')],['고객 안내',cell(sourceDetail,'text')]]}/>}
 </CatalogRowDetail>}
 {!busy&&!failed&&useDetail&&<UsageDetail key={useDetail.key} use={useDetail} onEdit={go} onClose={closeDetail}/>}
 </div>
 {duplicate&&<section ref={panel} role="dialog" aria-label="일정요소 복제 확인" aria-modal="false" className="grid gap-4 rounded-xl border border-violet-200 bg-white p-5"><h2 className="font-semibold">원본 복제 · {duplicate.code} v{duplicate.currentVersionNumber}</h2><p className="text-sm text-slate-500">새 ID·코드의 비활성 초안으로 만듭니다. 기본값·문구·고정 참조 근거만 복사하고 기존 배치·승인·시험 결과는 가져오지 않습니다.</p><Field label="새 원본 이름"><input maxLength={120} disabled={commands.loading} className={control} value={name} onChange={e=>{setName(e.target.value);commands.discardPreview();}}/></Field><Field label="복제 사유"><input disabled={commands.loading} className={control} value={reason} onChange={e=>{setReason(e.target.value);commands.discardPreview();}}/></Field><div className="flex flex-wrap gap-3"><DatasetButton disabled={commands.loading} onClick={()=>{setDuplicate(null);commands.discardPreview();}}>취소</DatasetButton><DatasetButton disabled={commands.loading||!name.trim()||!reason.trim()} onClick={()=>void commands.plan('ELEMENT_DUPLICATE',{kind:'ELEMENT',entityId:duplicate.id,expectedVersionNumber:duplicate.currentVersionNumber,name,reason})}>복제할 내용 확인</DatasetButton>{commands.preview&&<DatasetButton variant="primary" disabled={commands.loading} onClick={()=>void copy()}>새 원본 초안으로 복제</DatasetButton>}</div>{commands.message&&<p role="status" className="text-sm">{commands.message}</p>}</section>}
 </div>;
}
