import {useState} from 'react';
import {DatasetButton,datasetControlClass} from '../../features/dataset/ui';
import {useCatalogWorkspaceCommands} from '../../features/dataset/catalog-workspace-hooks';
import type {JourneyWorkspaceRow} from '../../features/dataset/journey-workspace';
import {JourneyDialog} from './JourneyDialog';

export function JourneyDefaultsForm({source,duplicate,onClose,onSaved}:{source:JourneyWorkspaceRow|null;duplicate:boolean;onClose:()=>void;onSaved:(id:string)=>Promise<void>}){
 const commands=useCatalogWorkspaceCommands(),[name,setName]=useState(source?source.name+(duplicate?' · 복사':''):''),[days,setDays]=useState(source?.dayCount??1),[nights,setNights]=useState(source?.nightCount??0),[reason,setReason]=useState(''),[planned,setPlanned]=useState('');
 const payload={kind:'JOURNEY',entityId:source?.id??null,expectedVersionNumber:source?.version??null,name,dayCount:days,nightCount:nights,reason,duplicate},stamp=JSON.stringify(payload),valid=!!name.trim()&&name.length<=120&&!!reason.trim()&&Number.isInteger(days)&&days>=1&&days<=60&&Number.isInteger(nights)&&nights>=0&&nights<=60;
 const apply=async()=>{const result=await commands.apply();if(result&&['SUCCEEDED','UNCHANGED'].includes(result.status))await onSaved((result.result as {entityId:string}).entityId);};
 const title = duplicate ? '여정 복제' : source ? '여정 기본정보 수정' : '여정 등록';
 const control = datasetControlClass + ' !w-full !min-w-0 !h-11';
 const preview = commands.preview && planned === stamp;
 return <JourneyDialog title={title} onClose={onClose} busy={commands.loading}>
   <p className="text-sm text-slate-600">{duplicate ? '현재 구성과 참조 버전을 복사해 새 초안을 만듭니다.'
     : source ? `${source.code} · v${source.version} 원본의 이름과 여행 기간을 수정합니다.` : '새 여정은 사용 중지 상태의 초안으로 등록됩니다.'}</p>
   <label className="grid gap-2 text-sm">여정 이름
     <input aria-label="여정 기본 명칭" className={control} maxLength={120} value={name} onChange={e=>setName(e.target.value)}/>
   </label>
   <div className="grid grid-cols-2 gap-3">
     <label className="grid gap-2 text-sm">표시 박수<input aria-label="여정 표시 박수" type="number" min={0} max={60} className={control} value={nights} onChange={e=>setNights(Number(e.target.value))}/></label>
     <label className="grid gap-2 text-sm">표시 일수<input aria-label="여정 표시 일수" type="number" min={1} max={60} className={control} value={days} onChange={e=>setDays(Number(e.target.value))}/></label>
   </div>
   <label className="grid gap-2 text-sm">변경 사유<input aria-label="여정 변경 사유" maxLength={500} className={control} value={reason} onChange={e=>setReason(e.target.value)}/></label>
   {preview && <div className="rounded-lg bg-slate-50 p-3 text-sm" role="status"><strong>{name} · {nights}박 {days}일</strong>
     <p>{source && !duplicate ? '이 여정의 새 버전으로 저장합니다.' : '별도의 여정 초안으로 저장합니다.'}</p></div>}
   {commands.message && <p role="status" className="text-sm text-violet-800">{commands.message}</p>}
   <footer className="journey-dialog-actions">
     {preview ? <DatasetButton variant="primary" disabled={commands.loading} onClick={()=>void apply()}>확인한 여정 저장</DatasetButton>
       : <DatasetButton variant="primary" disabled={!valid||commands.loading} onClick={()=>{setPlanned(stamp);void commands.plan('JOURNEY_DEFAULTS_SAVE',payload);}}>여정 저장 미리보기</DatasetButton>}
   </footer>
 </JourneyDialog>;
}
