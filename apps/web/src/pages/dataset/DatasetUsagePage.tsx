import {usageFieldLabel as fieldLabel, usageDisplayValue} from '../../features/dataset/usage-display';
import {useQuery} from '@apollo/client';
import {CATALOG_HISTORY_TARGET} from '../../features/dataset/catalog-version-hooks';
import { AppSelect } from '../../components/AppSelect';
import { RefreshButton } from '../../components/RefreshButton';
import {DatasetSearchSection, DatasetSearchInput} from '../../features/dataset/DatasetSearchSection';
import {DatasetListHeading} from '../../features/dataset/DatasetListHeading';
import {BulkIcon} from './BulkWorkspaceUi';
import {adoptionSeed,adoptionStorageKey} from '../../features/dataset/catalog-adoption';
import {useState,useEffect,useRef} from 'react';
import {Link,useSearchParams,useNavigate} from 'react-router-dom';
import {usageSelectionKey,type UsageOwner} from '@tour/validation';
import {useAuth} from '../../features/auth/context';
import {useEditorSession} from '../../features/dataset/editor-session';
import {defaultUsageFilters,filterUsageOwners,selectedUsage,useCatalogUsage,usageFiltersSchema,type UsageFilters} from '../../features/dataset/catalog-usage';
import {PublishedDocumentEvidence} from '../../features/dataset/PublishedDocumentEvidence';
import { DatasetTable, DatasetSelectAll, DatasetReviewTable,  DatasetSelectionBar, DatasetPagination,DatasetButton,DatasetPageHeader,datasetControlClass} from '../../features/dataset/ui';
const labels:Record<string,string>={REGION:'지역',PLACE:'장소',ROUTE:'경로',ELEMENT:'요소·세트',BLOCK:'블록',JOURNEY:'여정',SOURCE:'원본',USE:'별도 사용본',DOCUMENT:'연결 문서'};
function sourceHref(kind:string,id:string,version:number,path:string[]=[]) {return `/dataset/versions?${new URLSearchParams({kind,id,version:String(version),focus:JSON.stringify(path)})}`;}
function versionNumber(raw: string | null) {
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

export function DatasetUsagePage() {
  const [params] = useSearchParams();
  const kind = params.get('kind') ?? '', id = params.get('id') ?? '';
  if (!Object.keys(labels).slice(0,6).includes(kind) || !id) return <div className="rounded-xl bg-white p-6"><h1 className="text-xl font-semibold">원본과 사용처 비교</h1><p className="my-3">원본 상세에서 비교할 원본을 선택해주세요.</p><Link to="/dataset/elements">일정요소 목록으로</Link></div>;
  return <UsageView key={kind+':'+id} kind={kind} id={id}/>;
}

function UsageView({kind,id}: {kind:string;id:string}) {
 const [params,setParams] = useSearchParams();
 // Older entry links carried the source's open version. Only an explicit comparison is pinned.
 const version = versionNumber(params.get('to')) ?? (params.has('from') ? versionNumber(params.get('version')) : undefined);
 const q = useCatalogUsage({kind,entityId:id,targetVersion:version});
 const r = q.data?.catalogUsageReport;
 const history = useQuery<{catalogHistoryTarget: {currentVersionNumber:number; versions:{number:number}[]}}>(
   CATALOG_HISTORY_TARGET, {variables:{kind,id},fetchPolicy:'cache-and-network'}
 );
 const source = history.data?.catalogHistoryTarget;
 const versions = source?.versions ?? [];
 const target = version ?? r?.target.version ?? source?.currentVersionNumber;
 function chooseVersion(number: string) {
   const next = new URLSearchParams(params);
   next.delete('version');
   next.delete('from');
   next.set('to', number);
   setParams(next);
 }
 return <div className="usage-workspace"><DatasetPageHeader breadcrumb="일정 데이터 관리 / 원본과 사용처 비교"
   title={r?.target.name ?? '원본과 사용처 비교'}
   description={labels[kind] ?? kind}
   actionsLabel="원본 자료 조회" actions={<>
     {(r || version) && <Link to={sourceHref(kind,id,r?.target.version??version!)}>원본 보기</Link>}
     <Link to={`/dataset/history?kind=${kind}&id=${id}`}>버전 조회</Link>
   </>}/>
 <section aria-label="비교 버전 선택" className="flex flex-wrap items-end gap-x-5 gap-y-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
   <label className="grid gap-1 text-sm font-medium">사용처와 비교할 원본
     <AppSelect value={target ?? ''} disabled={!versions.length} onChange={e=>chooseVersion(e.target.value)}>
       {!versions.some(v=>v.number===target) && <option value={target ?? ''}>{target ? `v${target}` : '버전 선택'}</option>}
       {versions.map(v=><option key={v.number} value={v.number}>v{v.number}{v.number===source?.currentVersionNumber?' (최신)':''}</option>)}
     </AppSelect>
   </label>
   <details className="usage-inline-detail ml-auto self-center"><summary>원본 ID</summary><p className="usage-id">{id}</p></details>
   {history.error && <div role="alert" className="flex items-center gap-2 text-sm">버전 목록을 불러오지 못했습니다.<DatasetButton onClick={()=>void history.refetch().catch(()=>undefined)}>다시 조회</DatasetButton></div>}
 </section>
 <UsageReport key={version ?? 'head'} kind={kind} id={id} version={version} q={q}/>
 </div>;
}

function UsageReport({kind,id,version,q}: {kind:string;id:string;version?:number;q:ReturnType<typeof useCatalogUsage>}) {
 const navigate=useNavigate(),{employee}=useAuth(),r=q.data?.catalogUsageReport;
 const [stored,set]=useEditorSession<UsageFilters>(`catalog.usage.v1:${employee?.id}:${kind}:${id}:${version??'head'}`,usageFiltersSchema,defaultUsageFilters),[review,setReview]=useState(false),[notice,setNotice]=useState('');
 const stamp=r?JSON.stringify([r.target.version,r.owners.map(o=>[o.key,o.version,o.occurrences.map(x=>x.key)])]):null,s={...stored,selected:stored.basis===stamp?stored.selected:[]};
 const patch=(v:Partial<UsageFilters>)=>set(x=>({...x,...v,...(v.selected?{basis:stamp}: {})})),filter=(v:Partial<UsageFilters>)=>patch({...v,page:1});
 const filtered=filterUsageOwners(r?.owners??[],s),page=Math.min(s.page,Math.max(1,Math.ceil(filtered.length/10))),visible=filtered.slice((page-1)*10,page*10),selected=selectedUsage(r?.owners??[],s.selected),active=filtered.find(o=>o.key===s.active)??null;
 const restored=useRef(false);useEffect(()=>{if(r&&!restored.current){restored.current=true;window.scrollTo(0,stored.scroll);}},[r,stored.scroll]);
 const selectedOwners=new Set(selected.map(x=>x.owner.key)),inView=new Set(filtered.flatMap(o=>o.occurrences.map(x=>usageSelectionKey(o.key,x.key)))),outside=selected.filter(x=>!inView.has(usageSelectionKey(x.owner.key,x.occurrence.key))).length;
 function adoption(){if(!r)return;try{sessionStorage.setItem(adoptionStorageKey(employee?.id,kind,id),JSON.stringify(adoptionSeed({kind:r.target.kind as never,entityId:id,version:r.target.version,expectedHead:r.target.currentHead??r.target.version},selected)));navigate(`/dataset/adoption?kind=${kind}&id=${id}`);}catch{setNotice('선택 범위를 보관하지 못했습니다. 브라우저 저장 공간을 확인해주세요.');}}
 function toggle(owner:UsageOwner,checked:boolean){const keys=owner.occurrences.map(x=>usageSelectionKey(owner.key,x.key));patch({selected:checked?[...new Set([...s.selected,...keys])]:s.selected.filter(k=>!keys.includes(k))});}
 const pick=(name:string,key:keyof UsageFilters,options:Array<[string,string]>)=><label className="grid min-w-0 gap-2 text-sm"><span>{name}</span><AppSelect className={datasetControlClass+' !h-11 !w-full !min-w-0'} value={String(s[key])} onChange={e=>filter({[key]:e.target.value})}>{options.map(([v,l])=><option key={v} value={v}>{l}</option>)}</AppSelect></label>;
 const selectableResultKeys=new Set(filtered.filter(owner=>!owner.readOnly).flatMap(owner=>owner.occurrences.map(o=>usageSelectionKey(owner.key,o.key))));
 const editablePage=visible.filter(o=>!o.readOnly);
 const pageKeys=editablePage.flatMap(o=>o.occurrences.map(x=>usageSelectionKey(o.key,x.key)));
 const pageSelected=pageKeys.filter(k=>s.selected.includes(k)).length;
 const detailRef=useRef<HTMLElement>(null);
 const filteredExtras=[s.kind,s.difference,s.scope,s.connection,s.override].filter(Boolean).length;
 const listCurrent=(owner:UsageOwner)=>{
   const values=owner.occurrences.map(o=>{
     const f=o.fields.find(f=>f.path==='배치.실행 소요시간')??o.fields.find(f=>f.path==='elementDefinition.fields.duration')??o.fields.find(f=>f.path==='elementDefinition.fields.duration.amount')??o.fields.find(f=>f.path!=='customerText'&&f.path!=='name');
     return f?{label:fieldLabel(f.path),text:usageDisplayValue(f.path,f.current)}:null;
   }).filter((x):x is {label:string;text:string}=>!!x);
   const unique=[...new Map(values.map(v=>[v.label+':'+v.text,v])).values()];
   return unique.length===1?<span title={unique[0]!.label}>{unique[0]!.text}</span>:unique.length>1?<span title={unique.map(v=>v.label+' · '+v.text).join(' / ')}>여러 값 <small>{unique.length}종 · 상세 확인</small></span>:<span className="usage-muted">확인 필요</span>;
 };
 const hasOwners = Boolean(r?.owners.length);
 const resetFilters = () => filter({search:'',kind:'',scope:'',difference:'',connection:'',override:'',selectedOnly:false});
 const hasFilters = Boolean(s.search || s.kind || s.scope || s.difference || s.connection || s.override || s.selectedOnly);
 function refresh() {
   setNotice('');
   void q.refetch().then(() => {
     patch({selected:[]});
     setReview(false);
     setNotice('사용처를 다시 조회했습니다.');
   }).catch(() => undefined);
 }
 const refreshButton = <RefreshButton aria-label="사용처 다시 조회" title="사용처 다시 조회 · 선택 해제" onClick={refresh}/>;
 const openOwner = (owner: UsageOwner) => {
   patch({active:owner.key});
   if (window.matchMedia('(max-width: 1023px)').matches) {
     requestAnimationFrame(() => detailRef.current?.focus());
   }
 };
 return <>
 {q.loading?<p role="status" className="usage-empty">사용처를 확인하고 있어요…</p>:q.error?<div role="alert" className="usage-warning">사용처를 불러오지 못했습니다.<p>{q.error.message}</p><DatasetButton onClick={()=>void q.refetch()}>다시 조회</DatasetButton></div>:r&&<>
   {!hasOwners && <section className="usage-no-owners" aria-label="사용처 목록">
     <header><h2>사용처 <small>0곳</small></h2>{refreshButton}</header>
     <p>현재 확인된 사용처가 없습니다.</p>
   </section>}
 {stored.selected.length>0&&stored.basis!==stamp&&<p role="status" className="usage-warning">비교 기준이 바뀌었습니다. 반영할 배치를 다시 선택해주세요.</p>}
 {notice&&<p role="status" className="usage-muted">{notice}</p>}
 {hasOwners && <>
 <div className={'usage-workbench'+(active?' has-detail':'')}><section className="usage-list" aria-label="사용처 목록"><DatasetListHeading title="사용처 목록" count={filtered.length+'곳'} mode="filter" groupLabel="사용처 선택 범위"
    choices={[{value:'all',label:'전체'},{value:'selected',label:'선택 항목만'}]} value={s.selectedOnly?'selected':'all'} onChange={v=>filter({selectedOnly:v==='selected'})}>{refreshButton}</DatasetListHeading>
    <DatasetSearchSection label="사용처 검색" embedded>
      <div className="usage-search-row"><label className="usage-search-input"><span className="sr-only">사용처 이름·ID</span><DatasetSearchInput aria-label="사용처 검색" placeholder="사용처 이름·ID 검색" value={s.search} onChange={e=>filter({search:e.target.value})}/></label></div><details className="usage-advanced"><summary className="dataset-search-disclosure">검색 조건{filteredExtras?` · ${filteredExtras}개 적용`:''}</summary><div>{pick('사용처 종류','kind',[['','전체'],...Object.entries(labels).slice(0,6)])}{pick('차이 구분','difference',[['','전체'],['VERSION','원본 버전 다름'],['VALUE','사용값 다름'],['SAME','버전·값 같음']])}{pick('조회 범위','scope',[['','전체'],['SOURCE','원본'],['USE','별도 사용본'],['DOCUMENT','연결 문서']])}{pick('연결 방식','connection',[['','직접 + 간접'],['DIRECT','직접'],['INDIRECT','간접']])}{pick('개별 수정값','override',[['','전체'],['YES','있음'],['NO','없음']])}</div></details>
      {hasFilters && <button className="usage-reset" type="button" onClick={resetFilters}>조건 초기화</button>}
    </DatasetSearchSection>
    <DatasetSelectionBar count={selected.length} label="선택한 사용처 작업"
      summary={selectedOwners.size+'곳 · '+selected.length+'배치 선택'}
      onClear={()=>patch({selected:[],selectedOnly:false,page:1})}
      actions={<>
        {[...selectableResultKeys].some(key=>!s.selected.includes(key)) &&
          <DatasetButton onClick={()=>patch({selected:[...new Set([...s.selected,...selectableResultKeys])]})}>검색 결과 모두 선택</DatasetButton>}
        {outside>0&&<DatasetButton onClick={()=>filter({search:'',scope:'',kind:'',connection:'',difference:'',override:'',selectedOnly:true})}>조건 밖 {outside}배치 확인</DatasetButton>}
      </>}/>

 <div className="usage-table-scroll dataset-list-scroll"><DatasetTable scroll="parent" className="usage-owner-table"><caption className="sr-only">사용처별 현재 값과 참조 버전</caption><thead><tr><th><DatasetSelectAll label="현재 페이지 전체 선택" total={pageKeys.length} selected={pageSelected} onChange={checked=>patch({selected:checked?[...new Set([...s.selected,...pageKeys])]:s.selected.filter(k=>!pageKeys.includes(k))})}/></th><th>사용처</th><th>현재 값</th><th>원본 참조</th><th>차이</th></tr></thead><tbody>{visible.map(o=>{const count=o.occurrences.filter(x=>s.selected.includes(usageSelectionKey(o.key,x.key))).length;return <tr key={o.key} data-active={active?.key===o.key} data-selected={count>0}><td><DatasetSelectAll label={`${o.name} 사용처 선택`} total={o.occurrences.length} selected={count} disabled={o.readOnly} onChange={checked=>toggle(o,checked)}/></td><td><button className="usage-owner-name dataset-row-title" type="button" aria-label={`${o.name} 상세 열기`} aria-pressed={active?.key===o.key} onClick={()=>openOwner(o)}>{o.name}</button><small>{labels[o.scope]} · {labels[o.kind]} {o.scope==='USE'?'개정':'v'}{o.version} · {o.occurrences.length}배치</small><small>{o.occurrences.some(x=>x.direct)?(o.occurrences.some(x=>!x.direct)?'직접·간접 연결':'직접 연결'):'간접 연결'}{o.readOnly?' · 읽기 전용':''}</small></td><td>{listCurrent(o)}{o.occurrences.some(x=>x.hasOverride)&&<small className="usage-override">개별 수정값 있음</small>}</td><td>{[...new Set(o.occurrences.map(x=>x.version))].map(v=><span className="usage-ref-version" key={v}>v{v}</span>)}<small>대상 v{r.target.version}</small></td><td><div className="usage-badges">{o.occurrences.some(x=>x.versionDifferent)&&<span>버전 다름</span>}{o.occurrences.some(x=>x.valueDifferent)&&<span>값 다름</span>}{o.occurrences.some(x=>x.issues.length||x.fields.some(f=>f.valueDifferent===null))&&<span className="usage-issue-badge">확인 필요</span>}{!o.occurrences.some(x=>x.versionDifferent||x.valueDifferent||x.issues.length||x.fields.some(f=>f.valueDifferent===null))&&<span className="usage-same">같음</span>}</div></td></tr>;})}</tbody></DatasetTable></div>{!filtered.length&&<p className="usage-empty">{r.owners.length?'조건에 맞는 사용처가 없습니다.':'현재 확인된 사용처가 없습니다.'}<button type="button" onClick={()=>filter({search:'',scope:'',kind:'',connection:'',difference:'',override:'',selectedOnly:false})}>조건 초기화</button></p>}<div className="usage-list-footer"><span>사용처 {r.counts.owners}곳 · {r.counts.placements}배치 (발행 문서 제외) · 버전 차이 {r.counts.versionDifferent}곳 · 값 차이 {r.counts.valueDifferent}곳 · 개별 수정 {r.counts.overrides}곳</span><DatasetPagination label="사용처 목록" page={page} total={filtered.length} pageSize={10} unit="곳" onPageChange={page => patch({page})}/></div></section>
 {active&&<section ref={detailRef} tabIndex={-1} className="usage-detail" aria-label="사용처 상세"><div className="usage-section-heading"><div><span className="usage-eyebrow">사용처별 값 비교</span><h2>{active.name}</h2></div><DatasetButton className="usage-icon" aria-label="사용처 상세 닫기" title="닫기" onClick={()=>patch({active:null})}><BulkIcon name="close"/></DatasetButton></div><div className="usage-detail-meta"><span>{labels[active.scope]} · {labels[active.kind]} {active.scope==='USE'?'개정':'v'}{active.version} · {active.occurrences.length}배치</span>{active.scope!=='DOCUMENT'&&<Link onClick={()=>patch({scroll:window.scrollY})} to={active.scope==='USE'?`/dataset/versions?useId=${active.id}&revision=${active.version}&returnUsage=${encodeURIComponent(kind+':'+id)}`:sourceHref(active.kind,active.id,active.version)}>구성 보기 →</Link>}</div>{active.document&&<PublishedDocumentEvidence document={active.document}/>}
 <div className="usage-occurrences">{active.occurrences.map(o=><article key={o.key} className="usage-occurrence"><div className="usage-occurrence-heading"><label><input type="checkbox" disabled={active.readOnly} aria-label={`${active.name} ${o.day}일차 ${o.key} 배치 선택`} checked={s.selected.includes(usageSelectionKey(active.key,o.key))} onChange={e=>{const k=usageSelectionKey(active.key,o.key);patch({selected:e.target.checked?[...new Set([...s.selected,k])]:s.selected.filter(x=>x!==k)});}}/>{o.day}일차 · {o.direct?'직접':'간접'} 배치</label>{o.hasOverride&&<span className="usage-override">개별 수정값 유지</span>}</div><p className="usage-path">{o.labels.join(' → ')}</p><div className="usage-occurrence-tools"><span>참조 v{o.version} → 대상 v{r.target.version}</span>{active.scope!=='DOCUMENT'&&<Link onClick={()=>patch({scroll:window.scrollY})} to={active.scope==='USE'?`/dataset/versions?useId=${active.id}&revision=${active.version}&focus=${encodeURIComponent(JSON.stringify(o.path))}`:sourceHref(active.kind,active.id,active.version,o.path)}>배치 보기 →</Link>}</div>
 {o.fields.length>0?<div className="usage-compare-scroll"><DatasetReviewTable className="usage-compare-table"><caption className="sr-only">기존 원본값·현재 사용값·반영할 원본값 비교</caption><thead><tr><th>항목</th><th>참조한 원본값</th><th>{active.readOnly?'발행 당시':'이곳에서 쓴 값'}</th><th>비교 기준<small>원본 v{r.target.version}</small></th></tr></thead><tbody>{o.fields.map((f,i)=><tr key={f.path+i} data-different={f.valueDifferent}><th>{fieldLabel(f.path)}{f.origin==='OVERRIDE'&&<small className="usage-override">개별 수정</small>}{f.origin==='UNRESOLVED'&&<small className="usage-override">확인 필요</small>}</th><td>{usageDisplayValue(f.path,f.reference)}{f.adoptedVersion!==null&&<small>기준 v{f.adoptedVersion}</small>}</td><td data-override={f.origin==='OVERRIDE'}>{usageDisplayValue(f.path,f.current)}</td><td>{usageDisplayValue(f.path,f.target)}</td></tr>)}</tbody></DatasetReviewTable></div>:<p className="usage-empty">비교할 값이 없습니다. 버전과 경로 근거를 확인해주세요.</p>}
 <details className="usage-subdetails"><summary>배치·참조 근거</summary><p className="usage-id">사용처 ID · {active.id}</p><p className="usage-id">{o.path.join(' → ')||'사용본 루트'}{o.referencePath.length?' / '+o.referencePath.join(' → '):''}</p>{o.fields.map((f,i)=><p key={f.path+i}>{fieldLabel(f.path)} · {f.origin==='UNRESOLVED'?'적용값 확인 필요':f.valueDifferent?'현재값과 대상값 다름':'값 같음'} · {f.versionDifferent?'채택 근거 버전 다름':'참조 근거 유지'}</p>)}</details>{o.issues.length>0&&<details className="usage-warning"><summary>이 배치 확인 필요 {o.issues.length}건</summary>{o.issues.map((x,i)=><p key={i}>{x}</p>)}</details>}</article>)}</div></section>}
 </div></>}
 {!r.complete && <details className="usage-warning"><summary>연결을 확인하지 못한 기록 {r.issues.length}건</summary>{r.issues.map((issue,index)=><p key={index}>{issue.owner} · {issue.message}</p>)}</details>}
 <details aria-label="발행·계약본 보호" className="usage-document-note"><summary>발행·계약본은 반영 대상에서 제외</summary><div><p>{r.documents.scope}</p><p>발행·계약본은 현재 사용처 수와 반영 대상에 포함하지 않습니다.</p><p>{r.documents.contracts?.scope}</p></div></details>
 {selected.length>0 && <footer className="usage-save-bar"><div><strong>선택 {selectedOwners.size}곳 · {selected.length}배치</strong><small>선택만으로 값이 바뀌지 않습니다.</small></div><DatasetButton disabled={!selected.length} onClick={()=>setReview(!review)} aria-expanded={review}>선택 범위{review?' 닫기':' 확인'}</DatasetButton><DatasetButton variant="primary" disabled={!selected.length} onClick={adoption}>반영할 항목 선택 →</DatasetButton></footer>}{review&&selected.length>0&&<section aria-label="선택 범위 확인" className="usage-selection-review"><div className="usage-section-heading"><h2>다음 단계에서 검토할 배치</h2><DatasetButton className="usage-icon" aria-label="선택 범위 닫기" onClick={()=>setReview(false)}><BulkIcon name="close"/></DatasetButton></div>{selected.map(({owner,occurrence:o})=><p key={usageSelectionKey(owner.key,o.key)}><strong>{owner.name}</strong> · {owner.scope==='USE'?'개정':'v'}{owner.version}<small>{o.labels.join(' → ')} · 참조 v{o.version} → 대상 v{r.target.version} · {o.hasOverride?'개별 수정값 유지':'원본값 검토'}</small></p>)}</section>}
 </>}</>;
}
