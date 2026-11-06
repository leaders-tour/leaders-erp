import type {UsageOwner} from '@tour/validation';
/** Issued text and pinned catalog evidence have separate labels and no editing controls. */
export function PublishedDocumentEvidence({document:d}:{document:NonNullable<UsageOwner['document']>}){
 return <section aria-label="발행 당시 고정 기록" className="grid min-w-0 gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4">
  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">발행 당시 고정 기록</h3><span className="rounded-full bg-white px-3 py-2 text-xs text-sky-800">읽기 전용 · 저장 대상 제외</span></div>
  <p className="text-sm">{d.number??'문서번호 미등록'} · {d.status==='ARCHIVED'?'보관된 발행본':'발행본'} · 원본 v{d.sourceVersion}{d.useRevision!==null?` / 사용본 개정 ${d.useRevision}`:''}</p>
  <p className="text-xs text-slate-500">발행 시각 {d.publishedAt?new Date(d.publishedAt).toLocaleString('ko-KR'):'미기록'}</p>
  <div className="grid gap-2 rounded-lg bg-white p-3"><h4 className="text-sm font-semibold">문서에 저장된 고객 문구</h4>{d.customerTextState==='RECORDED'?d.storedCustomerText.map((t,i)=><p className="whitespace-pre-wrap break-words text-sm" key={i}>{t||'명시적 빈 문구'}</p>):<p className="text-sm text-amber-800">비교 가능한 문서 문구 필드가 없습니다. 원본 문구로 대신 표시하지 않습니다.</p>}</div>
  <p className="text-xs leading-5 text-slate-600">아래 값 비교는 발행본에 명시된 고정 원본·사용본 근거입니다. 위 문서 문구는 그대로 보존되며 자유 문구의 의미 차이는 자동 판정하지 않습니다. 계약 개정·재발행은 별도 업무입니다.</p>
  <details className="text-xs"><summary className="min-h-11 cursor-pointer py-3">저장 스냅샷 확인값</summary><p className="break-all">{d.snapshotHash}</p></details>
 </section>;
}
