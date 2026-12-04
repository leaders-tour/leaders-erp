import { AppSelect } from '../../components/AppSelect';
import {AdoptionJobResult,AdoptionJobHistory,ADOPTION_JOB_PLAN,ADOPTION_DEPENDENCIES,type AdoptionBatchPlan} from '../../features/dataset/AdoptionJobResult';
import {useState,useEffect,useRef} from 'react';
import {gql,useLazyQuery,useQuery} from '@apollo/client';
import {Link,useSearchParams,useNavigate} from 'react-router-dom';
import {adoptionSame,adoptionInputSchema,usageCanonical,type AdoptionDependency,type UsageValue} from '@tour/validation';
import {useAuth} from '../../features/auth/context';
import {useCatalogWorkspaceCommands,type CommandReceipt} from '../../features/dataset/catalog-workspace-hooks';
import {adoptionStorageKey,adoptionChoiceKey,selectedAdoptionInput,type AdoptionSeed,type AdoptionOptions,type AdoptionPlan} from '../../features/dataset/catalog-adoption';
import { DatasetReviewTable, DatasetButton,DatasetPageHeader,datasetControlClass} from '../../features/dataset/ui';
const OPTIONS=gql`query CatalogAdoptionOptions($input:JSON!){catalogAdoptionOptions(input:$input)}`;

const label=(path:string)=>({name:'이름',customerText:'고객 문구',durationText:'시간 설명',costRuleText:'원가 설명','elementDefinition.fields.operations':'운영 조건·원가','elementDefinition.fields.duration':'소요시간','elementDefinition.participation':'참여 기본값'}[path]??path.replace('elementDefinition.fields.',''));
function value(v:UsageValue,path:string){if(path==='elementDefinition.fields.duration'&&v.present&&typeof v.value==='number')return minutes(v.value);if(!v.present)return '미정·미등록';if(v.value===null)return '값 비움';if(v.value==='')return '빈 문구';if(v.value&&typeof v.value==='object'){const q=v.value as {mode?:string;amount?:number;unit?:string};if(q.mode==='FIXED'&&typeof q.amount==='number')return q.unit==='MIN'?minutes(q.amount):`${q.amount} ${q.unit??''}`;return JSON.stringify(v.value);}return String(v.value);}
function costs(set:AdoptionPlan['rows'][number]['before']['set']){if(!set)return '상세 계산 자료 참조';const known=Object.entries(set.costs).map(([currency,amount])=>`${amount.toLocaleString()} ${currency}`).join(' · ');return [known,!set.costComplete?'미정 원가 있음':!known?'등록 원가 없음':''].filter(Boolean).join(' · ');}
function minutes(amount: number | null | undefined) {
  return amount == null ? '미정' : `${amount.toLocaleString()}분`;
}

function durationChange(before: number | null | undefined, after: number | null | undefined) {
  if (before == null || after == null) return '비교할 시간 미정';
  if (before === after) return '같음';
  return `${Math.abs(after - before)}분 ${after > before ? '증가' : '감소'}`;
}

type Owner = AdoptionOptions['owners'][number];
type Occurrence = Owner['occurrences'][number];
type PlanRow = AdoptionPlan['rows'][number];
type Change = PlanRow['changes'][number];

function samePath(a: string[], b: string[]) {
  return a.length === b.length && a.every((segment, i) => segment === b[i]);
}

function occurrenceName(owner: Owner, occurrence: Occurrence) {
  const matches = owner.occurrences.filter(item => item.name === occurrence.name);
  const index = matches.indexOf(occurrence);
  const multiple = occurrence.position ? (occurrence.total ?? 0)>1 : matches.length>1;
  const number = multiple ? ` · ${occurrence.position || index + 1}번째` : '';
  const clock = owner.clockActivities?.find(item => samePath(item.path, occurrence.placementPath));
  return occurrence.name + number + (clock?.startLabel ? ` · ${clock.startLabel}` : '');
}

function changeName(owner: Owner | undefined, change: Change) {
  const occurrence = owner?.occurrences.find(item => samePath(item.placementPath, change.path)
    && samePath(item.referencePath, change.referencePath ?? []));
  return owner && occurrence ? occurrenceName(owner, occurrence) : '선택한 활동';
}

function wording(count: number) {
  return count ? `고객 문구 ${count}개 변경` : '고객 문구 유지';
}

function actionText(change: Change) {
  switch (change.mode) {
    case 'RESET': return '따로 지정한 값을 해제하고 기존 원본값을 사용합니다.';
    case 'REPLACE_TEXT': return '이 일정의 고객 문구를 직접 작성한 내용으로 바꿉니다.';
    case 'KEEP_OVERRIDE': if (change.overrideAfter) return '현재 값을 유지하고 연결된 원본 버전만 갱신합니다.';
  }
  return change.overrideBefore ? '따로 지정한 값을 해제하고 새 원본값을 사용합니다.' : '새 원본값을 사용합니다.';
}

function ChangeSummary({row, owner}: {row: PlanRow; owner?: Owner}) {
  const changes = row.changes.filter(change => change.changed);
  return <article className="adopt-summary">
    <header><h3>{row.name}</h3><small>v{row.version} → v{row.nextVersion}</small></header>
    {changes.map((change,i) => <div className="adopt-diff" key={i}>
      <div><small>{label(change.field)}</small><p>{changeName(owner,change)}</p></div>
      <div className="adopt-values"><span>{value(change.before,change.field)}</span><span aria-label="반영 후">→</span><strong>{value(change.after,change.field)}</strong></div>
      {adoptionSame(change.before,change.after) && <small>{actionText(change)}</small>}
    </div>)}
    {row.after.set && <div className="adopt-total"><span>세트 전체</span><b>{minutes(row.before.set?.minutes)} → {minutes(row.after.set.minutes)}</b><small>{durationChange(row.before.set?.minutes,row.after.set.minutes)}</small></div>}
    <div className="adopt-meta">{row.after.set && <span>예상 원가 · {costs(row.before.set)===costs(row.after.set)?costs(row.after.set):`${costs(row.before.set)} → ${costs(row.after.set)}`}</span>}<span>{wording(changes.filter(c=>c.field==='customerText').length)}</span></div>
  </article>;
}

function ActivityChoices({owner,occurrence,index,choices,texts,allFields,disabled,onChange,onText}: {
  owner:Owner; occurrence:Occurrence; index:number; choices:Record<string,string>; texts:Record<string,string>;
  allFields:boolean; disabled:boolean; onChange:(key:string,mode:string)=>void; onText:(key:string,text:string)=>void;
}) {
  const keyFor = (path:string) => adoptionChoiceKey(owner.entityId,occurrence.placementPath,occurrence.referencePath,path);
  const fields = occurrence.fields.filter(f=>allFields||choices[keyFor(f.path)]||f.hasOverride||!adoptionSame(f.current,f.target));
  if (!fields.length) return null;
  return <section className="adopt-occurrence min-w-0 border-t border-slate-200 py-2">
    <h3 title={[...occurrence.placementPath,...occurrence.referencePath].join(' → ')} className="mb-1 text-sm font-semibold">{occurrenceName(owner,occurrence)}</h3>
    {fields.map(f=>{
      const key=keyFor(f.path), mode=choices[key]??'';
      const kept=value(f.current,f.path), adopted=value(f.target,f.path);
      return <div key={key} className={'grid min-w-0 items-center gap-x-3 gap-y-1 rounded-md px-2 py-1 text-sm sm:grid-cols-[minmax(5rem,0.6fr)_minmax(0,1fr)_minmax(0,1.4fr)] '+(mode?'bg-violet-50':'')}>
        <span className="font-medium">{label(f.path)}</span>
        <span className="min-w-0 break-words text-slate-600" title={`기존 원본 v${f.adoptedVersion} · ${value(f.reference,f.path)}`}>{kept}{!adoptionSame(f.current,f.target)&&<> → <b>{adopted}</b></>}</span>
        <AppSelect aria-label={`배치 ${index+1} ${label(f.path)} 반영 방식`} className={datasetControlClass+' !h-10 !w-full !min-w-0'} disabled={disabled} value={mode} onChange={e=>onChange(key,e.target.value)}>
          <option value="">현재 값 유지</option><option value="ADOPT">새 원본값 사용</option>
          {f.hasOverride&&<option value="KEEP_OVERRIDE">개별 값 유지 · 원본 버전 갱신</option>}
          {f.hasOverride&&<option value="RESET">개별 값 해제 · v{f.adoptedVersion} · {value(f.reference,f.path)}</option>}
          {f.path==='customerText'&&<option value="REPLACE_TEXT">고객 문구 직접 작성</option>}
        </AppSelect>
        {mode==='REPLACE_TEXT'&&<textarea aria-label={`${occurrence.name} 교체 고객 문구`} maxLength={20000} disabled={disabled} className={datasetControlClass+' sm:col-span-3 !h-20 !w-full'} value={texts[key]??''} onChange={e=>onText(key,e.target.value)}/>}
      </div>;
    })}
  </section>;
}

type ClockEvent = PlanRow['before']['clocks'][number]['rows'][number];

function gapsAfter(events: ClockEvent[]) {
  const gaps = new Map<string, {id:string; gap:number}>();
  if (events.some(event=>event.start===null || event.end===null)) return gaps;
  const ordered = [...events].sort((a,b)=>a.start!-b.start!);
  let latestEnd = -Infinity;
  for (const [index,event] of ordered.entries()) {
    latestEnd = Math.max(latestEnd,event.end!);
    const next=ordered[index+1];
    if (next && latestEnd===event.end && next.start!>=latestEnd) {
      gaps.set(event.executionId,{id:next.executionId,gap:next.start!-latestEnd});
    }
  }
  return gaps;
}

function TimeComparison({before, after, owner, onPick}: {owner?: Owner; onPick?:(path:string[])=>void} & Pick<AdoptionPlan['rows'][number], 'before' | 'after'>) {
  if (!after.clocks.length && !before.clocks.length) {
    return <p className="text-sm text-slate-600">이 일정에는 시간표가 없습니다. 전체 소요시간은 ‘변경 전후’에서 확인하세요.</p>;
  }
  const clocks = new Map([...before.clocks, ...after.clocks].map(clock => [JSON.stringify(clock.path), clock]));
  return <div className="grid min-w-0 gap-4">{Array.from(clocks, ([key, clock]) => {
    const oldRows = before.clocks.find(c => JSON.stringify(c.path) === key)?.rows ?? [];
    const newRows = after.clocks.find(c => JSON.stringify(c.path) === key)?.rows ?? [];
    const oldGaps=gapsAfter(oldRows), newGaps=gapsAfter(newRows);
    const executions = new Map([...oldRows, ...newRows].map(r => [r.executionId, r]));
    const times = [...oldRows, ...newRows].flatMap(r => [r.start, r.end]).filter((n): n is number => n !== null);
    const first = Math.min(...times), last = Math.max(...times);
    function slot(r: typeof oldRows[number] | undefined, proposed: boolean) {
      if (!r) return <span>배치 없음</span>;
      return <div className="grid min-w-0 gap-1"><span>{r.startLabel} → {r.endLabel}</span>
        {r.start !== null && r.end !== null && last > first && <div aria-hidden="true" className="relative h-1.5 rounded bg-slate-100">
          <span className={'absolute h-full rounded '+(proposed ? 'bg-violet-500' : 'bg-slate-400')} style={{left:`${100*(r.start-first)/(last-first)}%`,width:`${100*(r.end-r.start)/(last-first)}%`}}/>
        </div>}</div>;
    }
    return <section key={key} className="grid gap-2"><h3 className="font-semibold">{clock.name}</h3>
      {executions.size ? <div className="overflow-x-auto"><DatasetReviewTable aria-label="활동별 반영 전후 시각" className="table-fixed"><thead className="text-xs text-slate-500"><tr><th>활동</th><th>현재 시각</th><th>반영 후 시각</th></tr></thead>
        <tbody>{Array.from(executions, ([id,event],index) => {
          const prior=oldRows.find(r=>r.executionId===id), next=newRows.find(r=>r.executionId===id);
          const path=[...clock.path,event.placementKey];
          const occurrence=owner?.occurrences.find(o=>samePath(o.placementPath,path)&&!o.referencePath.length);
          const name=owner&&occurrence?occurrenceName(owner,occurrence):owner?.clockActivities?.find(c=>samePath(c.path,path))?.name??`활동 ${index+1}`;
          const oldGap=oldGaps.get(id), newGap=newGaps.get(id);
          const endDelta=prior?.end!=null&&next?.end!=null?next.end-prior.end:0;
          return <tr key={id} className="border-t border-slate-200 align-top"><th scope="row" className="break-words py-3 pr-2">{occurrence&&onPick?<button className="min-h-11 text-left text-violet-700" onClick={()=>onPick(path)}>{name}</button>:name}</th>
            <td className="py-3 pr-2">{slot(prior,false)}</td><td className="py-3">{slot(next,true)}
              {!!endDelta&&<small className="block text-violet-700">{Math.abs(endDelta)}분 {endDelta<0?'일찍':'늦게'} 종료</small>}
              {oldGap&&newGap&&oldGap.id===newGap.id&&oldGap.gap!==newGap.gap&&<small className="block">다음 활동까지 {newGap.gap}분 ({newGap.gap>oldGap.gap?'+':''}{newGap.gap-oldGap.gap}분)</small>}
            </td></tr>;
        })}</tbody></DatasetReviewTable></div>
        : <p className="text-sm text-slate-500">배치 시각 미정</p>}</section>;
  })}</div>;
}
const card='grid min-w-0 gap-4 rounded-xl border border-slate-200 bg-white p-5';
export function DatasetAdoptionPage(){const [p]=useSearchParams(),{employee}=useAuth(),kind=p.get('kind')??'',id=p.get('id')??'';const [seed]=useState<AdoptionSeed|null>(()=>{try{const r=adoptionInputSchema.parse({...JSON.parse(sessionStorage.getItem(adoptionStorageKey(employee?.id,kind,id))??'null'),reason:'선택 범위 조회'});return {target:r.target,owners:r.owners};}catch{return null;}});
 const jobId=p.get('jobId');if(jobId)return <AdoptionJobResult key={jobId} id={jobId} autoRun={p.get('start')==='1'}/>;if(p.get('history')==='1')return <AdoptionJobHistory/>;
 return seed?<AdoptionView seed={seed}/>:<DatasetPageHeader breadcrumb="일정 데이터 관리 / 원본과 사용처 비교" title="선택한 일정에 원본값 반영" description="사용처에서 반영할 배치를 선택해주세요." actions={<Link to={`/dataset/usage?kind=${kind}&id=${id}`}>사용처로</Link>}/>;}
function AdoptionView({seed}:{seed:AdoptionSeed}){const navigate=useNavigate(),{employee}=useAuth(),draftKey=adoptionStorageKey(employee?.id,seed.target.kind,seed.target.entityId)+':form',basis=usageCanonical(seed);function prior(){try{const old=JSON.parse(sessionStorage.getItem(draftKey)??'null');return old?.basis===basis?old:null;}catch{return null;}}const options=useQuery<{catalogAdoptionOptions:AdoptionOptions}>(OPTIONS,{variables:{input:{...seed,reason:'선택 범위 조회'}},fetchPolicy:'network-only'}),dependencies=useQuery<{catalogAdoptionDependencyOptions:Array<AdoptionDependency&{parentName:string;childName:string;baseVersion:number}>}>(ADOPTION_DEPENDENCIES,{variables:{input:{input:{...seed,reason:'의존 경로 조회'},links:[]}},fetchPolicy:'network-only'}),[readPlan,query]=useLazyQuery<{catalogAdoptionJobPlan:AdoptionBatchPlan}>(ADOPTION_JOB_PLAN,{fetchPolicy:'network-only'}),commands=useCatalogWorkspaceCommands(),[choices,setChoices]=useState<Record<string,'KEEP_OVERRIDE'|'ADOPT'|'RESET'|'REPLACE_TEXT'>>(()=>prior()?.choices??{}),[texts,setTexts]=useState<Record<string,string>>(()=>prior()?.texts??{}),[reason,setReason]=useState<string>(()=>prior()?.reason??''),[links,setLinks]=useState<AdoptionDependency[]>(()=>prior()?.links??[]),[batch,setBatch]=useState<AdoptionBatchPlan|null>(null),[plan,setPlan]=useState<AdoptionPlan|null>(null),[selected,setSelected]=useState(0),[tab,setTab]=useState('changes'),[receipt,setReceipt]=useState<CommandReceipt|null>(null),[error,setError]=useState(''),[uncertain,setUncertain]=useState(false),[saving,setSaving]=useState(false),saveLock=useRef(false),[allFields,setAllFields]=useState(false),[activityIndex,setActivityIndex]=useState(0),[calculatedKey,setCalculatedKey]=useState(''),[retry,setRetry]=useState(0);const data=options.data?.catalogAdoptionOptions,current=data?selectedAdoptionInput(seed,data,choices,reason,texts):null,busy=saving||commands.loading||query.loading;
 useEffect(()=>{try{sessionStorage.setItem(draftKey,JSON.stringify({basis,choices,reason,links,texts}));}catch{/* Current draft remains in memory. */}},[basis,choices,reason,links,texts,draftKey]);
 function change(key:string,mode:string){setChoices(v=>{const next={...v};if(mode)next[key]=mode as 'KEEP_OVERRIDE'|'ADOPT'|'RESET'|'REPLACE_TEXT';else delete next[key];return next;});commands.discardPreview();setError('');setUncertain(false);}
 async function readComparison(input: NonNullable<typeof current>){
   const valid=adoptionInputSchema.parse(input);
   const r=await readPlan({variables:{input:{input:valid,links}}});
   if(!r.data) throw Error('비교 결과를 불러오지 못했습니다.');
   return r.data.catalogAdoptionJobPlan;
 }
 const inputKey=usageCanonical({input:current?{...current,reason:'저장 전 비교'}:null,links});
 const fresh=calculatedKey===inputKey;
 useEffect(()=>{
   let cancelled=false;
   if(!current?.owners.length){setPlan(null);setBatch(null);setCalculatedKey(inputKey);return;}
   setBatch(null);
   const timer=window.setTimeout(async()=>{
     try{
       const next=await readComparison({...current,reason:'저장 전 비교'});
       if(cancelled)return;
       setPlan(next.comparison);setBatch(next);setCalculatedKey(inputKey);setError('');
     }catch(e){if(!cancelled){setBatch(null);setError((e as Error).message);setCalculatedKey(inputKey);}}
   },350);
   return ()=>{cancelled=true;window.clearTimeout(timer);};
 },[inputKey,retry]);
 async function apply(){
   if(!fresh||!batch||!plan||!current||!reason.trim()||saveLock.current)return;
   saveLock.current=true;setSaving(true);setError('');
   try{
     let prepared=uncertain?commands.preview:null;
     if(!prepared){
       const valid=adoptionInputSchema.parse(current);
       const next=await readComparison(valid);
       if(usageCanonical({...next.comparison,reason:''})!==usageCanonical({...plan,reason:''}) || usageCanonical(next.order)!==usageCanonical(batch.order)){
         throw Error('비교한 일정이 달라졌습니다. 변경 내용을 다시 확인하세요.');
       }
       prepared=(await commands.plan('USAGE_JOB_CREATE',{input:valid,links,planHash:next.planHash,reason:valid.reason}))??null;
       if(!prepared)return;
     }
     const r=await commands.applyPrepared(prepared);
     if(!r){setUncertain(true);return;}
     setReceipt(r);setUncertain(false);
     if(!['SUCCEEDED','UNCHANGED'].includes(r.status))setError(r.errorMessage??'반영 기준을 다시 확인해주세요.');
     else navigate(`/dataset/adoption?jobId=${r.result.id}&start=1`);
   }catch(e){setReceipt(null);setError('재검토 필요 · '+(e as Error).message);setBatch(null);}
   finally{saveLock.current=false;setSaving(false);}
 }
 const activeOwner=data?.owners[selected];
 const displayRows:PlanRow[]=(data?.owners??[]).map(owner=>{
   const computed=plan?.rows.find(r=>r.id===owner.entityId&&r.scope===owner.scope);
   const summary=owner.summary??{set:null,clocks:[],issues:[]};
   return computed??{id:owner.entityId,name:owner.name,kind:owner.kind,scope:owner.scope,version:owner.expectedVersion,nextVersion:owner.expectedVersion,changed:false,changes:[],before:summary,after:summary,analysis:null};
 });
 const row=displayRows[selected], occurrence=activeOwner?.occurrences[activityIndex];
 const back=`/dataset/usage?kind=${seed.target.kind}&id=${seed.target.entityId}`;
 return <div className="adoption-workspace grid min-w-0 gap-4 text-slate-800"><DatasetPageHeader breadcrumb="일정 데이터 관리 / 원본과 사용처 비교" title="선택한 일정에 원본값 반영" description={`원본 · ${plan?.target.name??data?.owners[0]?.occurrences[0]?.name??'조회 중'} · v${seed.target.version}${seed.target.version!==seed.target.expectedHead ? ` (최신 v${seed.target.expectedHead})` : ''}`} actions={<><Link className="inline-flex min-h-11 items-center px-3 text-sm text-violet-700 underline" to="/dataset/adoption?history=1">작업 이력</Link><Link className="inline-flex min-h-11 items-center px-3 text-sm text-violet-700 underline" to={back}>사용처 다시 선택</Link></>}/>
 {options.loading&&<p role="status">선택한 배치의 값을 불러오는 중…</p>}{options.error&&<div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4"><p>{options.error.message}</p><DatasetButton onClick={()=>void options.refetch()}>다시 조회</DatasetButton></div>}
 {(error||commands.message)&&<p role={error?"alert":"status"} className={`rounded-xl border p-4 text-sm ${error||receipt?.status==='FAILED'?'border-rose-200 bg-rose-50':'border-emerald-200 bg-emerald-50'}`}>{error||commands.message} {(error||uncertain||receipt?.status==='FAILED')&&' 입력·선택은 유지됩니다.'}{error&&<DatasetButton onClick={()=>setRetry(n=>n+1)}>다시 계산</DatasetButton>}</p>}
 {row&&activeOwner&&<><section className={card} aria-label="반영 대상 비교"><div className="flex items-center justify-between"><h2 className="text-lg font-semibold">반영 대상 {displayRows.length}곳</h2><span className="text-sm">{fresh?wording(plan?.customerCount??0):'다시 계산 중'}</span></div><div className="overflow-x-auto"><DatasetReviewTable aria-label="반영할 사용처" className="adopt-targets"><thead><tr><th>사용처</th><th>값 변경 전후</th><th>버전 변경 전후</th><th>고객 문구</th></tr></thead><tbody>{displayRows.map((r,i)=><tr key={r.scope+r.id} data-selected={selected===i}><td><button className="dataset-row-title" type="button" aria-pressed={selected===i} onClick={()=>{setSelected(i);setActivityIndex(0);}}>{r.name}<small className="block">{r.kind==='BLOCK'?'일정 블록':r.kind==='JOURNEY'?'여정 템플릿':'일정 요소·세트'}</small></button></td><td>{!r.changes.length&&'현재 값 유지'}{r.changes.filter(c=>c.field!=='customerText').map((c,j)=><p key={j}>{label(c.field)} · {value(c.before,c.field)} → <b>{value(c.after,c.field)}</b>{c.overrideAfter&&' · 개별값 유지'}</p>)}</td><td>v{r.version} → v{r.nextVersion}</td><td>{wording(r.changes.filter(c=>c.changed&&c.field==='customerText').length)}</td></tr>)}</tbody></DatasetReviewTable></div></section><div className="adopt-review"><section tabIndex={-1} className={card} aria-busy={!fresh} aria-label="사용처 변경 전후">
 <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">{row.name}</h2><span role="status" className="text-sm">{!fresh?'다시 계산 중':error?'확인 필요':'저장 전 미리보기'}</span></div>
 <div className="adopt-tabs dataset-tabs" role="group" aria-label="반영 결과 보기">{[['changes','일정 변화'],['basis','계산 근거']].map(([id,text])=><DatasetButton key={id} aria-pressed={tab===id} variant="ghost" onClick={()=>setTab(id!)}>{text}</DatasetButton>)}</div>
 {tab==='changes'&&<><ChangeSummary row={row} owner={data?.owners.find(o=>o.scope===row.scope&&o.entityId===row.id)}/>{(row.after.clocks.length>0||row.before.clocks.length>0)&&<TimeComparison onPick={path=>{const index=activeOwner.occurrences.findIndex(o=>samePath(o.placementPath,path)&&!o.referencePath.length);if(index>=0)setActivityIndex(index);}} owner={data?.owners.find(o=>o.entityId===row.id&&o.scope===row.scope)} before={row.before} after={row.after}/>}</>}
 {tab==='basis'&&<div className="grid min-w-0 gap-3 text-sm">
 <dl className="grid gap-2"><div><dt className="text-xs text-slate-500">반영 후 예상 원가</dt><dd>{costs(row.after.set)}</dd></div>
 {row.after.issues.map((issue,i)=><div key={i}><dt className="text-xs text-slate-500">확인할 항목</dt><dd>{issue.message}</dd></div>)}</dl>
 {batch&&links.length>0&&<p>저장 순서 · {batch.order.map(key=>displayRows.find(r=>`${r.scope}:${r.id}`===key)?.name).join(' → ')}</p>}
 {row.changes.map((c,i)=><p key={i}>{changeName(data?.owners.find(o=>o.scope===row.scope&&o.entityId===row.id),c)} · {label(c.field)} · v{c.referenceBefore} → v{c.referenceAfter} · {actionText(c)}</p>)}
 <details><summary className="cursor-pointer py-2 font-medium">상세 계산 자료 보기</summary><pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 text-xs">{JSON.stringify({before:row.before,after:row.after,integrated:row.analysis},null,2)}</pre></details></div>}</section>
 <aside className={card+' adopt-edit'} aria-label="반영할 내용">
 <h2 className="text-lg font-semibold">바꿀 항목</h2>
 {activeOwner.occurrences.length>1&&<label className="grid gap-1 text-sm">활동<AppSelect aria-label="반영할 활동" className={datasetControlClass+' !w-full'} value={activityIndex} onChange={e=>setActivityIndex(Number(e.target.value))}>{activeOwner.occurrences.map((o,i)=><option key={i} value={i}>{occurrenceName(activeOwner,o)}</option>)}</AppSelect></label>}
 <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={allFields} onChange={e=>setAllFields(e.target.checked)}/>같은 값도 보기</label>
 {occurrence&&<ActivityChoices owner={activeOwner} occurrence={occurrence} index={activityIndex} choices={choices} texts={texts} allFields={allFields} disabled={saving||commands.loading||!!receipt||uncertain} onChange={change} onText={(key,text)=>{setTexts(t=>({...t,[key]:text}));commands.discardPreview();}}/>}
 <p role="status" className="border-t pt-3 text-sm">{!fresh?'선택한 값으로 다시 계산 중':error?'입력 내용을 확인하세요':batch&&plan?.writeCount?'저장 전':'바꿀 항목을 선택하세요'}</p>
 {row.after.issues.map((issue,i)=><p key={i}>{issue.message}</p>)}
 </aside></div>
 <section aria-label="하위 일정 연결">{(links.length>0||!!dependencies.data?.catalogAdoptionDependencyOptions.length)&&<details><summary className="cursor-pointer py-2 font-semibold">하위 일정 버전 연결{links.length ? ` · ${links.length}건 선택` : ' (선택)'}</summary><p className="text-sm text-slate-500">상위 일정에서 새로 저장할 하위 버전을 쓰려면 두 일정 모두 바꿀 값을 선택하세요.</p>{dependencies.error&&<p role="alert">{dependencies.error.message}</p>}{dependencies.data?.catalogAdoptionDependencyOptions.map(d=>{const selected=links.some(l=>usageCanonical(l)===usageCanonical({parentKey:d.parentKey,childKey:d.childKey,placementPath:d.placementPath}));return <label key={usageCanonical(d)} className="flex min-h-11 items-start gap-3 rounded-lg border border-slate-200 p-3 text-sm"><input type="checkbox" className="mt-1" disabled={busy||!!receipt||uncertain} checked={selected} onChange={e=>{const link={parentKey:d.parentKey,childKey:d.childKey,placementPath:d.placementPath};setLinks(v=>e.target.checked?[...v,link]:v.filter(l=>usageCanonical(l)!==usageCanonical(link)));setPlan(null);commands.discardPreview();}}/><span><strong>{d.childName} 저장 성공 → {d.parentName}</strong><span className="mt-1 block break-all text-xs text-slate-500">하위 기준 v{d.baseVersion} · 배치 {d.placementPath.join(' / ')}</span></span></label>;})}{dependencies.data?.catalogAdoptionDependencyOptions.length===0&&<p className="text-sm">선택된 부모 사이에 연결할 하위 저장이 없습니다. 각 일정은 따로 저장합니다.</p>}</details>}{dependencies.error&&<p role="alert">연결할 일정을 불러오지 못했습니다. <button className="underline" onClick={()=>void dependencies.refetch()}>다시 조회</button></p>}</section>
 <footer className={card+' adopt-save'} aria-label="저장할 변경">
 <label className="grid gap-1 text-sm font-medium">변경 사유 (필수)<textarea aria-label="반영 변경 사유" maxLength={500} required disabled={saving||uncertain} className={datasetControlClass+' !h-16 !w-full'} value={reason} onChange={e=>setReason(e.target.value)}/></label>
 <div className="grid gap-2"><small>{wording(plan?.customerCount??0)}</small><DatasetButton variant="primary" disabled={busy||!fresh||!batch||!!receipt||!reason.trim()||!plan?.writeCount} onClick={()=>void apply()}>{saving?'저장 중…':uncertain?'저장 상태 다시 확인':`일정 ${plan?.writeCount??0}곳에 저장`}</DatasetButton></div></footer></>}
 </div>;
}
