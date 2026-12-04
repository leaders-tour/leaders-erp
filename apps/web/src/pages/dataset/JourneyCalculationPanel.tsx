import { AppSelect } from '../../components/AppSelect';
import {useState,useRef,useEffect} from 'react';
import {gql,useLazyQuery} from '@apollo/client';
import {newJourneyAnalysis,newFormulaRule,journeyMinuteLabel,type calculateJourney,type JourneyAnalysisConfig} from '@tour/validation';
import { DatasetReviewTable, DatasetButton,datasetControlClass} from '../../features/dataset/ui';
import {JourneyIcon} from './JourneyIcon';
import {ElementFormulaEditor} from './ElementFormulaEditor';
import type {JourneyDraft} from './JourneyScheduleEditor';
const QUERY=gql`query CatalogJourneyAnalysis($input:JSON!){catalogJourneyAnalysis(input:$input)}`;
type Report=ReturnType<typeof calculateJourney>;
const control=datasetControlClass+' !h-11 !w-full !min-w-0';
const value=(n:number|null|undefined,unit='')=>n==null?'계산 대기':n.toLocaleString('ko-KR',{maximumFractionDigits:2})+unit;
const labels:Record<string,string>={ITEMIZED:'항목별 원가',REFERENCE:'단가 참조',FORMULA:'계산 규칙',PROVIDED:'회사 제공',NOT_PROVIDED:'회사 미제공',INCLUDED:'기본 가격 포함',NONE:'청구 없음',EXTRA:'별도 청구',DIRECT:'고객 직접 결제',DEFERRED:'미정'};
export function JourneyCalculationPanel({view,draft,journeyId,version,useInput,onEdit,onSelect}:{view:'COMPOSITION'|'ANALYSIS'|'CUSTOMER';draft:JourneyDraft;journeyId:string;version:number;useInput?:(d:JourneyDraft)=>Record<string,unknown>;onEdit:(d:JourneyDraft)=>void;onSelect:(path:string[])=>void}){
 const [fetch,{loading}]=useLazyQuery<{catalogJourneyAnalysis:Report}>(QUERY,{fetchPolicy:'network-only'}),[result,setResult]=useState<Report|null>(null),[basis,setBasis]=useState(''),[error,setError]=useState(''),[day,setDay]=useState(0),[person,setPerson]=useState('ALL'),[selected,setSelected]=useState(''),[confirm,setConfirm]=useState<Report['events'][number]|null>(null),[costRows,setCostRows]=useState<string[]>([]),[occurrence,setOccurrence]=useState(''),request=useRef(0),errorRef=useRef<HTMLParagraphElement>(null);
 const config=draft.analysis??newJourneyAnalysis(),input={journeyId,version,draft,...(useInput?.(draft)??{})},stamp=JSON.stringify(input),stale=stamp!==basis;
 const patch=(p:Partial<JourneyAnalysisConfig>)=>onEdit({...draft,analysis:{...config,...p}});
 async function calculate(){const id=++request.current;setError('');try{const response=await fetch({variables:{input}});if(response.error)throw response.error;if(id===request.current&&response.data){setResult(response.data.catalogJourneyAnalysis);setBasis(stamp);setConfirm(null);}}catch(e){if(id===request.current){setError((e as Error).message);requestAnimationFrame(()=>errorRef.current?.focus());}}}
 const visible=result?.events.filter(e=>(person==='ALL'||e.members?.includes(person))&&(!day||e.start===null||e.end===null||e.start<day*1440&&e.end>(day-1)*1440)).sort((a,b)=>(a.start??Infinity)-(b.start??Infinity))??[],people=result?.days[0]?.peopleRows??[],selectedEvent=visible.find(e=>e.id===selected);
 const memberNames=new Map(people.map(p=>[p.id,p.name])),names=(ids:string[]|null)=>ids===null?'참여 미연결':ids.map(id=>memberNames.get(id)??id).join(', ')||'참여 없음';
 const previewGroups:typeof visible[]= [];for(const e of visible){const last=previewGroups.at(-1);if(last&&e.start!==null&&e.end!==null&&last.some(a=>a.start!==null&&a.end!==null&&a.start<e.end!&&e.start!<a.end)&&last.every(a=>a.members!==null&&e.members!==null&&!a.members.some(id=>e.members!.includes(id))))last.push(e);else previewGroups.push([e]);}
 const opened = useRef(false);
 useEffect(() => {
   if (view !== 'COMPOSITION' && !opened.current) {
     opened.current = true;
     void calculate();
   }
 });
 const inspection = view === 'ANALYSIS';
 const date = result?.days.find(d => d.day === day);
 const customerText = (event: Report['events'][number]) =>
   config.customer.find(c => JSON.stringify(c.path) === event.id)?.text ?? event.currentText;
 const blockNotes = result?.blockMessages.filter(b =>
   (person === 'ALL' || b.members.includes(person)) &&
   (!day || visible.some(e => e.path[0] === b.path[0]) || date?.paths.includes(b.path[0]!))) ?? [];
 const hasBlockNote = (key: string | undefined) => blockNotes.some(b => b.path[0] === key);
 const costTotal = (summary: Report['summary']) =>
   summary.totals.map(t => value(t.amount, ' '+t.unit)).join(' / ') || (summary.complete ? '별도 원가 없음' : '계산 대기');
 function changeDay(next: number) { setDay(next); setConfirm(null); }
 function updateText(text: string) {
   if (!selectedEvent) return;
   patch({customer:[...config.customer.filter(c=>JSON.stringify(c.path)!==selectedEvent.id),
     {path:selectedEvent.path,text,origin:'MANUAL',basis:null}]});
 }
 return <section className="jr-workspace" aria-label={inspection?'일정 점검':'고객 안내'}>
   <header className="jr-heading"><div><h2>{inspection?'날짜별 시간과 비용':'고객 일정표'}</h2>
     <small>{draft.name} · {useInput?'사용 중인 여정':'템플릿 초안'}</small></div>
     <DatasetButton disabled={loading} onClick={()=>void calculate()}><JourneyIcon name="refresh"/>
       {loading?'계산 중…':error?'다시 시도':'다시 계산'}</DatasetButton>
   </header>
   {error && <p role="alert" tabIndex={-1} ref={errorRef} className="jr-warning">{error}</p>}
   {loading && !result && <p role="status">일정을 불러오는 중…</p>}
   {result && stale && <p role="status" className="jr-warning">초안이 바뀌었습니다. 다시 계산하면 점검 결과와 문구 제안이 갱신됩니다.</p>}
   {inspection ? <>
     {result && <>
       <dl className="jr-metrics">
         <div><dt>일정 점검</dt><dd>{result.state==='READY'?'확인 완료':result.state==='ERROR'?'수정 필요':'추가 확인 필요'}</dd><small>활동 {result.executionCount}건</small></div>
         <div><dt>회사 원가{!result.summary.complete && ' · 확인분'}</dt><dd>{costTotal(result.summary)}</dd></div>
         <div><dt>하루 평균 시간 사용률</dt><dd>{value(result.representatives.saturation,'%')}</dd><small>{result.representatives.saturationDays} / {result.days.length}일 계산</small></div>
         <div><dt>하루 평균 피로도</dt><dd>{value(result.representatives.fatigue)}</dd></div>
       </dl>
       {!!result.issues.length && <details className="jr-issues"><summary>확인할 항목 {result.issues.length}건 <small>오류 {result.issues.filter(i=>i.state==='ERROR').length}건</small></summary>
         <ul>{[...result.issues].sort((a,b)=>Number(b.state==='ERROR')-Number(a.state==='ERROR')).map((issue,i)=><li key={i}>
           <strong>{issue.state==='ERROR'?'수정 필요':'확인 필요'}</strong><span>{issue.message}</span>
           {issue.path[0] && <button onClick={()=>onSelect(issue.path)}>블록 보기</button>}
         </li>)}</ul></details>}
       <section><h3>일차별 비교</h3><div className="jr-table-wrap"><DatasetReviewTable aria-label="일차별 시간과 원가"><thead><tr>{['일차','필요 시간','쓸 수 있는 시간','이동 시간','회사 원가¹'].map(label=><th key={label}>{label}</th>)}</tr></thead>
         <tbody>{result.days.map(d=><tr key={d.day} data-selected={day===d.day}><th><button aria-expanded={day===d.day} onClick={()=>changeDay(day===d.day?0:d.day)}>{d.day}일차 <JourneyIcon name={day===d.day?'down':'right'}/></button></th>
           <td>{value(d.needed,'분')}</td><td>{value(config.available.find(a=>a.day===d.day)?.minutes,'분')}</td><td>{value(d.movement,'분')}</td><td>{costTotal(d.costs)}{!d.costs.complete && d.costs.totals.length>0?' (확인분)':''}</td></tr>)}</tbody></DatasetReviewTable></div>
         <small>¹ 자정을 넘는 활동의 비용은 시작일에 포함합니다.</small></section>
       {date && <section className="jr-inset"><h3>{day}일차 참여자별 일정</h3><small>이동 거리 {value(date.distanceKm,'km')} · 여행자 {people.filter(p=>p.kind==='TRAVELER').length}명 · 가이드·직원 등 {people.filter(p=>p.kind!=='TRAVELER').length}명</small>
         {date.peopleRows.length ? date.peopleRows.map(p=><p key={p.id}><strong>{p.name}</strong> · 필요 {value(p.needed,'분')} / 가용 {value(p.available,'분')} · 이동 {value(p.movement,'분')} · 사용률 {value(p.saturation,'%')} · 피로도 {value(p.fatigue)} {p.conflict?'· 시간 겹침':''}</p>) : <p>여행자를 연결한 여정에서 개인별 시간을 확인할 수 있어요.</p>}</section>}
     </>}
<details className="jr-disclosure"><summary className="cursor-pointer py-3 text-sm font-semibold">시간·피로도 계산 설정 <small>{config.available.filter(a=>a.minutes!=null).length}일 입력 · 계산식 {config.fatigue?'있음':'없음'}</small></summary><div className="grid gap-4 pt-3"><div className="grid gap-3 sm:grid-cols-3">{Array.from({length:draft.definition.totalDays},(_,i)=><label className="grid gap-2 text-sm" key={i}>{i+1}일차 (분)<input type="number" aria-label={`여정 ${i+1}일차 가용시간`} className={control} min={0} max={1440} value={config.available.find(a=>a.day===i+1)?.minutes??''} onChange={e=>patch({available:[...config.available.filter(a=>a.day!==i+1),{day:i+1,minutes:e.target.value===''?null:Number(e.target.value)}]})}/></label>)}</div><p className="text-xs text-slate-500">여행자 한 명이 하루에 쓸 수 있는 시간을 입력하세요.</p><div className="flex flex-wrap gap-2"><DatasetButton disabled={!!config.fatigue} onClick={()=>patch({fatigue:newFormulaRule('ONE')})}>피로도 계산식 추가</DatasetButton><DatasetButton disabled={!config.fatigue} onClick={()=>patch({fatigue:null})}>계산식 제거</DatasetButton></div>{config.fatigue&&<><p className="text-xs text-slate-500">duration: 실제 멤버·일차별 필요시간, availableMinutes: 지정 가용시간, movementMinutes: 실제 이동시간. 운영자가 정한 수식만 사용합니다.</p><ElementFormulaEditor rule={config.fatigue} onChange={fatigue=>patch({fatigue})} fields={{}} fieldKey={`journey-fatigue-${journeyId}`}/></>}</div></details>
{result && <details className="jr-disclosure"><summary className="cursor-pointer py-3 text-sm font-semibold">비용 내역과 공통비 <small>{result.costs.length}건 · 묶음 {config.commonCosts.length}개</small></summary><div className="grid gap-3 pt-3">{result.costs.map(c=><label key={c.id} className="flex min-h-11 items-start gap-2 rounded-lg bg-slate-50 p-3 text-sm"><input type="checkbox" aria-label={`${c.id} 공통비 선택`} checked={costRows.includes(c.id)} onChange={e=>setCostRows(rows=>e.target.checked?[...rows,c.id]:rows.filter(id=>id!==c.id))}/><span>{c.name} · {value(c.amount,' '+(c.unit??''))} · {c.counted?'합산':'별도 합산 제외'} · {c.message}</span></label>)}<label className="grid gap-2 text-sm">함께 계산할 비용 이름<input aria-label="여정 공통비 발생명" className={control} value={occurrence} onChange={e=>setOccurrence(e.target.value)}/></label><DatasetButton disabled={stale||costRows.length<2||!occurrence.trim()} onClick={()=>{const rows=result.costs.filter(c=>costRows.includes(c.id));patch({commonCosts:[...config.commonCosts,{id:occurrence.trim(),rows:rows.map(c=>({path:c.path,costId:c.costId}))}]});setCostRows([]);setOccurrence('');}}>같은 비용으로 묶기</DatasetButton>{config.commonCosts.map(c=><div key={c.id} className="flex flex-wrap items-center gap-3 text-sm"><span>{c.id} · {c.rows.length}개 연결</span><DatasetButton onClick={()=>patch({commonCosts:config.commonCosts.filter(o=>o.id!==c.id)})}>공통비 연결 해제</DatasetButton></div>)}</div></details>}
   </> : result && <>
     <div className="jr-toolbar"><label>일차<AppSelect value={day} onChange={e=>changeDay(Number(e.target.value))}><option value={0}>전체 일정</option>{result.days.map(d=><option value={d.day} key={d.day}>{d.day}일차</option>)}</AppSelect></label>
       {people.length>0 && <label>참여자<AppSelect value={person} onChange={e=>{setPerson(e.target.value);setConfirm(null);}}><option value="ALL">전체 참여자</option>{people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</AppSelect></label>}</div>
     <div className="jr-columns"><section><h3>활동별 안내 문구 <small>{visible.length}건</small></h3>
       <div className="jr-activities">{visible.map(e=><button aria-pressed={selectedEvent?.id===e.id} key={e.id} onClick={()=>{setSelected(e.id);setConfirm(null);}}>
         <span><strong>{e.name}</strong><small>{journeyMinuteLabel(e.start)} → {journeyMinuteLabel(e.end)}</small></span>
         {e.review && <small>문구 확인 필요</small>}<JourneyIcon name="edit"/></button>)}</div>
       {!visible.length ? <p>이 조건에 해당하는 활동이 없습니다.</p> : !selectedEvent && <p className="jr-hint">문구를 수정할 활동을 선택하세요.</p>}
       {selectedEvent && <div className="jr-editor"><h4>{selectedEvent.name}</h4>
         <details><summary>시간·참여자·비용 보기</summary><p>{journeyMinuteLabel(selectedEvent.start)} → {journeyMinuteLabel(selectedEvent.end)} · {value(selectedEvent.start===null||selectedEvent.end===null?null:selectedEvent.end-selectedEvent.start,'분')}</p>
           <p>여행자 · {names(selectedEvent.travelers)}</p><p>가이드·직원 등 · {selectedEvent.members===null?'미연결':names(selectedEvent.members.filter(id=>!selectedEvent.travelers?.includes(id)))}</p>
           <p>{selectedEvent.groupLabels.join(' / ')} {labels[selectedEvent.provision]??selectedEvent.provision} · {labels[selectedEvent.customerCharge]??selectedEvent.customerCharge} · {selectedEvent.costMode==='NONE'?'원가 없음':labels[selectedEvent.costMode]??selectedEvent.costMode}</p></details>
         {hasBlockNote(selectedEvent.path[0]) && <p className="jr-warning">이 블록은 블록 전체에 작성한 안내 문구를 표시합니다.</p>}
         <label>이 여정의 안내 문구<textarea rows={3} value={customerText(selectedEvent)} onChange={e=>updateText(e.target.value)}/></label>
         <div className="jr-tools"><DatasetButton disabled={stale||selectedEvent.proposal===null} onClick={()=>setConfirm(selectedEvent)}>제안 문구 비교</DatasetButton>
           {config.customer.some(c=>JSON.stringify(c.path)===selectedEvent.id) && <DatasetButton onClick={()=>patch({customer:config.customer.filter(c=>JSON.stringify(c.path)!==selectedEvent.id)})}>활동 문구로 복원</DatasetButton>}</div>
         {selectedEvent.proposal===null && <small>이 활동에 제안된 문구가 없습니다.</small>}
         {confirm && confirm.id===selectedEvent.id && <div className="jr-inset"><h4>제안 문구</h4><p className="whitespace-pre-wrap">{confirm.proposal}</p><div className="jr-tools"><DatasetButton variant="primary" disabled={stale} onClick={()=>{
           patch({customer:[...config.customer.filter(c=>JSON.stringify(c.path)!==confirm.id),{path:confirm.path,text:confirm.proposal!,origin:'PROPOSAL',basis:confirm.basis}]});setConfirm(null);
         }}>여정 초안에 적용</DatasetButton><DatasetButton onClick={()=>setConfirm(null)}>닫기</DatasetButton></div></div>}
       </div>}
     </section><article className="jr-preview"><h3>고객 안내 미리보기</h3>
       {blockNotes.map(b=><div className="jr-note" key={b.path[0]}><small>블록 전체 안내</small><p>{b.text}</p></div>)}
       {previewGroups.map(group=>group.filter(e=>!hasBlockNote(e.path[0]))).filter(group=>group.length).map(group=><div className="jr-parallel" key={group[0]!.id}>{group.map(e=><div className="jr-note" key={e.id}><small>{journeyMinuteLabel(e.start)} → {journeyMinuteLabel(e.end)} {e.groupLabels.join(' / ')}</small><p>{customerText(e)||'안내 문구 없음'}</p></div>)}</div>)}
       {!visible.length && !blockNotes.length && <p>표시할 일정이 없습니다.</p>}
     </article></div>
   </>}
 </section>;
}
