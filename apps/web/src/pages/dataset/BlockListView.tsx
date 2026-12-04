import { AppSelect } from '../../components/AppSelect';
import { RefreshButton } from '../../components/RefreshButton';
import {CatalogRowDetail, DetailFacts} from './CatalogRowDetail';
import {DatasetSearchSection, DatasetFilterChoices, DatasetSearchInput, DatasetSearchPicker} from '../../features/dataset/DatasetSearchSection';
import {DatasetListHeading} from '../../features/dataset/DatasetListHeading';
import {JourneyIcon} from './JourneyIcon';
import {DatasetSortHeader} from '../../features/dataset/DatasetSortHeader';
import {gql,useQuery} from '@apollo/client';
import {usePlaceWorkspace} from '../../features/dataset/place-workspace-hooks';
import type {ElementListContext} from '../../features/dataset/element-list';
import {blockLocationSummary,matchesBlockActivity} from '../../features/dataset/block-list-context';
import {BlockComparisonPanel} from './BlockComparisonPanel';
const CONTEXT=gql`query CatalogElementListContext{catalogElementListContext}`;
import {Fragment,useEffect,useMemo,useRef,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {useEditorSession} from '../../features/dataset/editor-session';
import {BulkLink} from '../../features/dataset/BulkLink';
import {useCatalogVersionPlacements} from '../../features/dataset/catalog-placement-hooks';
import { DatasetTable, DatasetSelectAll, DatasetTableAction, DatasetSelectionBar, DatasetPagination,DatasetButton,DatasetPageHeader,datasetControlClass} from '../../features/dataset/ui';
import {blockListRows,blockListStateSchema,initialBlockList,filterBlocks,blockComposition,blockTimeOverview,blockDaySummaries,type BlockListRow,type BlockListState} from '../../features/dataset/block-list';
import type {CatalogBlockRow} from '../../features/dataset/hooks';
import type {SourceSummary} from '../../features/dataset/catalog-workspace-hooks';
const control=datasetControlClass+' !h-11 !w-full !min-w-0';

function BlockDays({row}:{row:BlockListRow}){
 const query=useCatalogVersionPlacements('BLOCK',row.source?row.id:null,row.source?.currentVersionNumber??null);
 const placements=query.data?.catalogVersionPlacements??[];
 const summaries=useMemo(()=>blockDaySummaries(row.content.blockTime),[row.content.blockTime]);
 const name=(id:string)=>{const p=placements.find(p=>p.placementId===id),override=p?.fields.find(f=>f.fieldKey==='NAME'&&f.hasOverride);return override?String(override.overrideValue??'이름 미정'):String(p?.childVersion.content.name??'활동 이름 확인 필요');};
 if(row.source&&query.loading)return <p role="status">저장된 버전의 일차별 구성을 불러오고 있습니다…</p>;
 if(row.source&&query.error)return <div role="alert">일차별 구성을 불러오지 못했습니다. <DatasetButton onClick={()=>void query.refetch()}>다시 조회</DatasetButton></div>;
 if(row.content.shape==='SET')return <p>기존 블록 세트입니다. 구성 검토 화면에서 내부 블록과 날짜를 확인해주세요.</p>;
 if(!summaries){
  if(row.content.blockTime)return <p role="status">시간 설정을 읽지 못했습니다. 편집 화면에서 기존 구성을 확인해주세요.</p>;
  if(row.source&&!row.content.placementManifest)return <p>이전 구성의 일차별 연결이 아직 확인되지 않았습니다.</p>;
  return <div className="block-days"><p className="block-day-help">이전 구성의 배치 일차입니다. 자정을 넘는 구간과 정확한 시각은 아직 확인되지 않았습니다.</p>{Array.from({length:row.days??1},(_,i)=>{
   const items=row.source?placements.filter(p=>p.dayOffset===i).map(p=>({id:p.placementId,name:name(p.placementId)})):(row.legacy?.placements??[]).filter(p=>p.dayIndex===i+1).map(p=>({id:p.id,name:p.element.name}));
   return <div className="block-day" key={i}><strong>{i+1}일차</strong><div>{items.length?items.map(p=><p key={p.id}>{p.name}</p>):<p className="block-muted">이 일차에 등록된 배치 없음</p>}</div></div>;
  })}</div>;
 }
 return <div className="block-days"><p className="block-day-help">같은 블록 안의 일차별 보기입니다. 날짜를 넘어 이어지는 활동도 전체 구성에는 한 번만 셉니다.</p>{summaries.days.map(day=><div className="block-day" key={day.day}><strong>{day.day}일차</strong><div>{day.entries.length?day.entries.map(entry=><div className="block-day-entry" key={entry.row.executionId}><span>{entry.label}</span><span>{name(entry.row.placementKey)}{entry.continued&&<small>이전 일차에서 이어짐</small>}</span></div>):<p className="block-muted">{summaries.unassigned.length?'이 일차에 배정된 활동 없음 · 일차 미정 활동은 아래에서 확인':'빈 날짜 · 배치된 활동 없음'}</p>}</div></div>)}{summaries.unassigned.length>0&&<div className="block-day"><strong>일차 미정</strong><div>{summaries.unassigned.map(r=><p key={r.executionId}>{name(r.placementKey)} · {r.status==='INVALID'||r.status==='REVIEW_REQUIRED'?'시간 설정 확인 필요':'시작 시각 미정'}</p>)}</div></div>}</div>;
}

export function BlockListView({native,sources,loading,error,refresh,employeeId}:{native:CatalogBlockRow[];sources:SourceSummary[];loading:boolean;error:boolean;refresh:()=>Promise<unknown>;employeeId:string}){
 const navigate=useNavigate(),key=`catalog.block.list.v2:${employeeId}`;
 const [state,setState]=useEditorSession(key,blockListStateSchema,initialBlockList());
 const contextQuery=useQuery<{catalogElementListContext:ElementListContext}>(CONTEXT,{fetchPolicy:'network-only'}),context=contextQuery.error?null:contextQuery.data?.catalogElementListContext??null,places=usePlaceWorkspace(),[comparing,setComparing]=useState(false);
 const placeNames=new Map(places.data?.catalogPlaceWorkspace.places.map(p=>[p.entityId,String(p.content.name??'이름 미정')])??[]);
 const activities=[...new Map((context?.usages??[]).filter(u=>u.ownerKind==='BLOCK').map(u=>[u.elementId,String(u.content.name??u.elementId)])).entries()].sort((a,b)=>a[1].localeCompare(b[1],'ko'));
 const rows=useMemo(()=>blockListRows(native,sources),[native,sources]);
 const filtered=useMemo(()=>{const result=filterBlocks(rows,state).filter(r=>matchesBlockActivity(r,context?.usages??[],state.activity,state.relation));return state.descending?result.reverse():result;},[rows,state,context]);
 const page=Math.min(state.page,Math.max(1,Math.ceil(filtered.length/state.size))),visible=filtered.slice((page-1)*state.size,page*state.size);
 const detail=visible.find(row=>row.id===state.detailKey);
 const detailTrigger=useRef<HTMLButtonElement|null>(null);
 const selected=state.selected.filter(id=>rows.some(r=>r.id===id&&r.source));
 const selectable=visible.filter(r=>r.source),selectedOnPage=selectable.filter(r=>selected.includes(r.id)).length;
 const hiddenSelected=selected.filter(id=>!filtered.some(r=>r.id===id)).length;
 const restored=useRef(false);
 useEffect(()=>{if(!loading&&!error&&!restored.current){restored.current=true;window.scrollTo(0,state.scroll);}},[loading,error,state.scroll]);
 const patch=(update:Partial<BlockListState>)=>setState(s=>({...s,...update,page:update.page??1,scroll:0}));
 const go=(url:string)=>{const next={...state,scroll:window.scrollY};try{sessionStorage.setItem(key,JSON.stringify(next));}catch{/* In-memory view remains usable. */}setState(next);navigate(url);};
 const open=(id:string)=>go(`/dataset/blocks?editor=${encodeURIComponent(id)}`);
 function sortHeader(field: BlockListState['sort'], label: string) {
   return <DatasetSortHeader key={field} label={label} field={field} sort={state.sort} descending={state.descending} onChange={patch}/>;
 }
 function togglePage(){setState(s=>{const current=s.selected.filter(id=>rows.some(r=>r.id===id&&r.source)),ids=selectable.map(r=>r.id);return {...s,selected:selectedOnPage===ids.length?current.filter(id=>!ids.includes(id)):[...new Set([...current,...ids])].slice(0,200)};});}
 const reset=()=>patch({search:'',days:'ALL',status:'ALL',legacyOnly:false,activity:'',relation:'ALL'});
 return <div className="element-list-workspace block-list-workspace grid min-w-0 gap-5">
  <DatasetPageHeader breadcrumb="일정 데이터 관리 / 일정 블록" title="일정 블록" description="" actions={<><DatasetButton variant="primary" onClick={()=>open('new')}>+ 블록 등록</DatasetButton></>}/>
  <DatasetSearchSection title="블록 검색" label="일정 블록 검색" onReset={reset} resetDisabled={!state.search && !state.legacyOnly && state.status==='ALL' && !state.activity && state.days==='ALL' && state.relation==='ALL'}>
   <div className="block-search-fields"><label>블록 이름·코드·ID<DatasetSearchInput aria-label="블록 이름·코드·ID 검색" placeholder="예: 미니사막 또는 BL-001" maxLength={500} className={control} value={state.search} onChange={e=>patch({search:e.target.value})}/></label><DatasetSearchPicker label="포함 활동" ariaLabel="포함 활동 필터" options={activities.map(([id,label])=>({id,label}))} disabled={!context} value={state.activity} onChange={activity=>patch({activity})}/>{state.activity&&<label>포함 범위<AppSelect aria-label="활동 포함 범위" className={control} value={state.relation} onChange={e=>patch({relation:e.target.value as typeof state.relation})}><option value="ALL">직접·세트 안 모두</option><option value="DIRECT">직접 넣은 활동</option><option value="NESTED">세트 안 하위 활동</option></AppSelect></label>}</div><div className="dataset-search-footer"><div className="search-independent-filters"><DatasetFilterChoices label="사용 상태" value={state.status} options={[['ALL','전체'],['ACTIVE','사용 중'],['INACTIVE','사용 중지']]} onChange={status=>patch({status})}/><label><input type="checkbox" checked={state.legacyOnly} onChange={e=>patch({legacyOnly:e.target.checked})}/>이전 구성 확인 필요</label></div></div>{contextQuery.loading&&<p role="status">포함 활동과 장소 근거를 확인하고 있습니다…</p>}{contextQuery.error&&<p role="alert">포함 관계를 불러오지 못했습니다. <DatasetButton onClick={()=>void contextQuery.refetch()}>다시 조회</DatasetButton></p>}{state.activity&&context?.unresolvedOwners?.some(o=>o.kind==='BLOCK')&&<p className="block-muted">이전 구성은 포함 관계가 확인된 범위만 검색됩니다.</p>}
  </DatasetSearchSection>
  <div data-list-kind="BLOCK" className={'catalog-list-detail-layout'+(detail&&!loading&&!error?' has-detail':'')}>
  <section className="block-list-panel" aria-label="일정 블록 목록">
  {comparing&&selected.length>0&&selected.length<=4&&<BlockComparisonPanel rows={rows.filter(r=>selected.includes(r.id))}/>}
  <DatasetListHeading title="블록 목록" count={loading?'조회 중':error?'조회 실패':filtered.length+'건'}
    mode="filter" groupLabel="블록 일수" value={state.days} onChange={days=>patch({days})}
    choices={[{value:'ALL',label:'전체'},{value:'ONE',label:'1일'},{value:'MULTI',label:'2일 이상'}] as const}>
    <RefreshButton title="새로고침" aria-label="새로고침" disabled={loading} onClick={()=>{void refresh();void contextQuery.refetch();}}/>
  </DatasetListHeading>
  {!loading&&!error&&<DatasetSelectionBar count={selected.length} label="선택 블록 작업" onClear={()=>setState(s=>({...s,selected:[]}))}
    note={<>{hiddenSelected>0&&<span>검색 결과 밖 {hiddenSelected}건 포함</span>}<span>비교 최대 4개 · 선택 최대 200개</span></>}
    actions={<><DatasetButton disabled={selected.length>4} onClick={()=>setComparing(v=>!v)}>{comparing?'비교 닫기':'비교하기'}</DatasetButton><BulkLink kind="BLOCK" ids={selected}/></>}/>}
  {loading?<p className="p-6" role="status">블록 목록을 불러오고 있습니다…</p>:error?<div className="p-6" role="alert">블록을 불러오지 못했습니다. <DatasetButton onClick={()=>void refresh()}>다시 조회</DatasetButton></div>:!filtered.length?<div className="block-empty"><h3>조건에 맞는 블록이 없습니다.</h3><p>검색어와 사용 상태를 바꾸거나 새 블록을 등록해보세요.</p><div className="flex flex-wrap gap-2"><DatasetButton onClick={reset}>조회 조건 해제</DatasetButton><DatasetButton onClick={()=>open('new')}>+ 새 블록 등록</DatasetButton></div></div>:<div className="block-table-scroll" role="region" aria-label="블록 비교 표" tabIndex={0}><DatasetTable scroll="parent" className="block-table"><thead><tr><th><label className="element-select-control"><DatasetSelectAll label="현재 페이지 블록 전체 선택" total={selectable.length} selected={selectedOnPage} onChange={togglePage}/></label></th>{sortHeader('name','블록 이름')}{sortHeader('code','코드')}{sortHeader('days','일수')}<th scope="col" title="세트는 한 개의 활동으로 셉니다. 펼친 일차는 별도 블록이 아닙니다.">구성</th><th scope="col">시작 → 종료 장소</th><th scope="col">시간 범위</th><th scope="col">상태</th><th scope="col">사용처</th></tr></thead><tbody>{visible.map(row=>{
   const expanded=state.expanded.includes(row.id),time=blockTimeOverview(row.content),legacy=!row.source||!row.content.blockTime,status=row.source?.usageStatus,ready=row.source?.draftCompleteness==='READY',location=blockLocationSummary(row,context,placeNames);
   return <Fragment key={row.id}><tr className={selected.includes(row.id)?'element-row-selected':''} data-block-id={row.id} data-detail-active={detail?.id===row.id}><td><label className="element-select-control" title={!row.source?'저장된 기준 버전을 먼저 확인해주세요.':undefined}><input type="checkbox" aria-label={`${row.name} 블록 선택`} disabled={!row.source||selected.length>=200&&!selected.includes(row.id)} checked={selected.includes(row.id)} onChange={e=>setState(s=>({...s,selected:e.target.checked?[...selected,row.id]:selected.filter(id=>id!==row.id)}))}/></label></td><td><div className="block-name"><button type="button" aria-pressed={detail?.id===row.id} onClick={e=>{detailTrigger.current=e.currentTarget;setState(s=>({...s,detailKey:row.id}));}}>{row.name}<small className="block-id-line">{row.source?`v${row.source.currentVersionNumber}`:'기준 버전 미기록'}</small></button></div>{row.content.shape==='SET'&&<small>기존 블록 세트</small>}</td><td>{row.code}</td><td>{row.days!==null&&row.days>1?<button type="button" className="block-expand" aria-label={`${row.name} 일차별 보기`} aria-expanded={expanded} aria-controls={'block-days-'+row.id} onClick={()=>setState(s=>({...s,expanded:expanded?s.expanded.filter(id=>id!==row.id):[...s.expanded,row.id].slice(-200)}))}><svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" style={{transform:expanded?'rotate(90deg)':undefined}}><path d="m6 3 5 5-5 5" stroke="currentColor" strokeWidth="1.5"/></svg><span>{row.days}일</span></button>:<span className="block-days-count">{row.days===null?'미정':'1일'}</span>}</td><td>{blockComposition(row)}</td><td><p>{location.start}</p>{location.end!==location.start&&<p className="block-muted">→ {location.end}</p>}</td><td><span className="block-time-range">{time.label}</span><p className="block-muted">{time.note}</p></td><td><span className={'block-status '+(status==='ACTIVE'?'is-active':'')}>{status==='ACTIVE'?'사용 중':status==='INACTIVE'?'사용 중지':'상태 확인 필요'}</span><p className="block-muted">{legacy?'이전 구성 확인 필요':ready?'설정 완료':'설정 중'}</p></td><td>{row.source&&<DatasetTableAction aria-label={row.name+' 사용처 보기'} onClick={()=>go(`/dataset/usage?${new URLSearchParams({kind:'BLOCK',id:row.id})}`)}>보기</DatasetTableAction>}</td></tr>{expanded&&<tr id={'block-days-'+row.id} className="block-expanded-row"><td/><td colSpan={8}><BlockDays row={row}/></td></tr>}</Fragment>;
  })}</tbody></DatasetTable></div>}
  <DatasetPagination label="일정 블록 목록" page={page} total={filtered.length} pageSize={state.size}
    status={loading ? '조회 중' : error ? '결과 미확인' : undefined} disabled={loading || error}
    onPageChange={page => patch({page})} sizeOptions={[20, 50, 100] as const} onPageSizeChange={size => patch({size})}/>
  </section>
  {!loading&&!error&&detail&&<CatalogRowDetail key={detail.id} title={detail.name}
    meta={[detail.code,detail.source?'v'+detail.source.currentVersionNumber:'기준 버전 미기록',detail.days?detail.days+'일':'일수 미정'].join(' · ')}
    editLabel="시간표 편집" reviewLabel={!detail.source?'기준 버전 확인':detail.content.shape==='SET'||(Array.isArray(detail.content.placements)&&detail.content.placements.length>0&&detail.content.blockTime===undefined)?'기존 구성 검토':undefined}
    onAction={()=>open(detail.id)} onClose={()=>{setState(s=>({...s,detailKey:undefined}));detailTrigger.current?.focus({preventScroll:true});}}>
    <DetailFacts items={[['시간 범위',blockTimeOverview(detail.content).label],['구성',blockComposition(detail)],['사용 상태',detail.source?.usageStatus==='ACTIVE'?'사용 중':detail.source?.usageStatus==='INACTIVE'?'사용 중지':'미확인']]}/>
    <section><h3>일차별 활동</h3><BlockDays row={detail}/></section>
  </CatalogRowDetail>}
  </div>
 </div>;
}
