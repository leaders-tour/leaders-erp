import {UsageLink} from '../../features/dataset/UsageLink';
import {z} from 'zod';
import {useEditorSession} from '../../features/dataset/editor-session';
import {elementPlaceReturn,elementPath,elementTrail} from '../../features/dataset/element-navigation';
import {ElementOperationsEditor} from './ElementOperationsEditor';
import {ElementValuePanel} from './ElementValuePanel';
import { useEffect, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ElementDetailFields, changedElementFieldLabels, hasSpecificElementFields } from './ElementDetailFields';
import { elementDraftContentStamp,elementDraftFields, restoredElementDraft, consumeElementPlaceReturn, type ElementEditorDraft } from '../../features/dataset/element-draft';
import { createPlaceReturnContext } from '../../features/dataset/place-workspace';
import { pruneElementFields, elementFieldIssues, applicableElementFields, type ElementFields, ELEMENT_ACTION_TYPES, catalogElementSaveSchema, type ElementActionType } from '@tour/validation';
import { useAuth } from '../../features/auth/context';
import { useCatalogWorkspaceCommands } from '../../features/dataset/catalog-workspace-hooks';
import { elementDefinition, type ElementWorkspaceRow } from '../../features/dataset/element-workspace';
import { usePlaceWorkspace } from '../../features/dataset/place-workspace-hooks';
import { DatasetButton, datasetControlClass } from '../../features/dataset/ui';
const inputClass = datasetControlClass + ' !h-11 !w-full !min-w-0';
function Card({ title, children }: { title: string; children: ReactNode }) {
  return <section className="grid min-w-0 gap-5 rounded-xl border border-slate-200 bg-white p-5">
    <h2 className="text-base font-semibold text-slate-900">{title}</h2>{children}</section>;
}
function Field({ label, children }: { label: string; children: ReactNode }) { return <label className="grid min-w-0 gap-2 text-sm text-slate-600">{label}{children}</label>; }
export function ElementWorkspaceEditor({ source, onBack, onSaved,onStatusChanged,onRules,backLabel='목록으로 · 초안 유지' }: { source: ElementWorkspaceRow | null; onBack: () => void; onSaved: (id: string) => Promise<void>;onStatusChanged:()=>Promise<unknown>;backLabel?:string;onRules?:()=>void }) {
  const navigate = useNavigate(), location = useLocation(), returnToken = new URLSearchParams(location.search).get('placeReturn');
  const { employee } = useAuth(), commands = useCatalogWorkspaceCommands(), places = usePlaceWorkspace();
  const original = elementDefinition(source), storageKey = `catalog.element.editor.v1:${employee?.id ?? 'unknown'}:${source?.id ?? 'new'}`;
  const initial: ElementEditorDraft = { name: source?.content.name ?? '', customerText: source?.content.customerText ?? '', type: original?.type ?? '', action: original?.action ?? '', note: original?.note ?? '', defaultPlaceId: source?.content.defaultPlaceId ?? '', reason: '', expectedVersionNumber: source?.currentVersionNumber ?? null, fields: elementDraftFields(original, source?.content.defaultPlaceId) };
  const [draft, setDraft] = useState(() => restoredElementDraft(storageKey, initial, returnToken, employee?.id ?? 'unknown', source?.id ?? 'new'));
  const [pendingFields, setPendingFields] = useState<{ fields: ElementFields; type: string; action: string; removed: string[] } | null>(null);
  useEffect(() => { if (returnToken) { try { consumeElementPlaceReturn(returnToken, employee?.id ?? 'unknown', source?.id ?? 'new'); } catch {/* Draft is already restored in memory. */ } navigate(elementPath(source?.id??'new',elementTrail(new URLSearchParams(location.search))), { replace: true }); } }, [returnToken, navigate, source?.id, employee?.id,location.search]);
  const [saved, setSaved] = useState(false);const [editorTab,setEditorTab]=useEditorSession(storageKey+':tab',z.enum(['BASIC','OPERATIONS']),'BASIC');
  const [error, setError] = useState(''), [stamp, setStamp] = useState(''), [testText, setTestText] = useEditorSession(storageKey+':test',z.string().max(2000),''), [tested, setTested] = useState<{ input: string; text: string } | null>(null);
  const values = { name: draft.name, customerText: draft.customerText || null, defaultPlaceId: draft.fields.startLocation ? ((draft.fields.startLocation as { mode: string; id?: string }).mode === 'FIXED' ? (draft.fields.startLocation as { id: string }).id : null) : draft.defaultPlaceId || null, definition: { schemaVersion: 1, type: draft.type, action: draft.action, participation: 'INHERIT', note: draft.note, fields: draft.fields } };
  const payload = { kind: 'ELEMENT', entityId: source?.id ?? null, expectedVersionNumber: draft.expectedVersionNumber, reason: draft.reason, values }, currentStamp = JSON.stringify([payload,source?.revision]);
  const valid = catalogElementSaveSchema.safeParse(payload); const actions: Record<string, string> = draft.type ? ELEMENT_ACTION_TYPES[draft.type as ElementActionType].actions : {};
  const update = (patch: Partial<typeof draft>) => { setDraft(old => ({ ...old, ...patch })); setError(''); };
  useEffect(() => { try { sessionStorage.setItem(storageKey, JSON.stringify(draft)); } catch {/* In-memory draft remains available. */ } }, [storageKey, draft]);
  const selectedPlace = places.data?.catalogPlaceWorkspace.places.find(place => place.id === values.defaultPlaceId);
  function propose(fields: ElementFields, type = draft.type, action = draft.action) {
    const next = { ...fields }; if (next.accommodationId !== draft.fields.accommodationId) delete next.roomOptionId;
    const cleaned = pruneElementFields(type, action, next), removed = changedElementFieldLabels(draft.fields, cleaned);
    if (removed.length) { setPendingFields({ fields: cleaned, type, action, removed }); return; }
    update({ fields: cleaned, type, action });
  }
  function newPlace(key: string) {
    if (pendingFields || commands.loading) return;
    try { const elementId = source?.id ?? 'new'; const token = createPlaceReturnContext({ employeeId: employee?.id ?? 'unknown', target: 'ELEMENT', scope: `element:${elementId}:${key}`, returnTo: elementPlaceReturn(elementId,new URLSearchParams(location.search)), draft }); navigate(`/dataset/places/new?returnToken=${encodeURIComponent(token)}&scope=element-${encodeURIComponent(elementId)}`); } catch { setError('장소 등록으로 이동하기 전에 초안을 보존하지 못했습니다. 다시 시도해주세요.'); }
  }
  const detailProps = { contextLabel:source?`${source.code} · v${draft.expectedVersionNumber}`:'새 원본 초안',type: draft.type, action: draft.action, fields: draft.fields, places: places.data?.catalogPlaceWorkspace.places ?? [], regions: places.data?.catalogPlaceWorkspace.regions ?? [], onChange: propose, onNewPlace: newPlace };
  const adoptedPlace = source?.content.referenceManifest?.find(ref => ref.fieldPath === 'elementDefinition.fields.startLocation' && ref.referenceEntityId === values.defaultPlaceId);
  const applicableKeys = new Set(applicableElementFields(draft.type, draft.action, draft.fields).map(field => field.key));
  const hiddenFieldIssues = elementFieldIssues(draft.type, draft.action, draft.fields).filter(issue => !applicableKeys.has(issue.key));
  const dirty=elementDraftContentStamp(draft)!==elementDraftContentStamp(initial);
  const testStamp = JSON.stringify([values, testText]);
  async function prepare() { if (pendingFields) return; if (!valid.success) { setError(valid.error.issues.map(issue => issue.message).join(' · ')); return; } setStamp(currentStamp); commands.discardPreview(); await commands.plan('ELEMENT_SAVE', payload); }
  async function save() {
    if (pendingFields || stamp !== currentStamp) return; const receipt = await commands.apply(); if (!receipt || !['SUCCEEDED', 'UNCHANGED'].includes(receipt.status)) return;
    const id = (receipt.result as { entityId?: string })?.entityId; if (!id) { setError('저장 결과의 원본을 확인해주세요.'); return; }
    // Do not permit a second create if saving succeeded but refreshing the list failed.
    setSaved(true);
    try { sessionStorage.removeItem(storageKey); await onSaved(id); } catch { setError('저장은 완료됐습니다. 목록으로 돌아가 다시 조회해주세요.'); }
  }
  return <div className="grid gap-5">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <p className="text-xs text-slate-500">일정 데이터 관리 / 일정요소 / 원본 {source ? '편집' : '등록'}</p>
        <h1 className="mt-2 text-2xl font-semibold text-slate-900">{source ? source.content.name : '일정요소 등록'}</h1>
        <p className="mt-2 text-sm text-slate-500">{source ? `${source.code} · 기준 버전 ${draft.expectedVersionNumber ?? '미기록'}` : '최소 행동 하나를 새 원본으로 등록합니다.'} · 기존 일정은 자동 변경하지 않습니다.</p>
      </div>
      <DatasetButton disabled={commands.loading} onClick={onBack}>{backLabel}</DatasetButton>
    {source&&<UsageLink kind="ELEMENT" id={source.id}/>}</header>
    <div className="flex flex-wrap items-center gap-3">
      <DatasetButton variant={editorTab==='BASIC'?'primary':'outline'} aria-pressed={editorTab==='BASIC'} onClick={()=>setEditorTab('BASIC')}>기본 설정</DatasetButton><DatasetButton variant={editorTab==='OPERATIONS'?'primary':'outline'} aria-pressed={editorTab==='OPERATIONS'} onClick={()=>setEditorTab('OPERATIONS')}>운영조건</DatasetButton>
          {onRules&&<DatasetButton disabled={commands.loading} onClick={()=>{sessionStorage.setItem(storageKey,JSON.stringify(draft));onRules();}}>문구 조건 · 초안 유지</DatasetButton>}
      <span className="text-sm text-slate-500">단일 요소 · 참여 대상은 상위 일정에서 상속</span>
    </div>
    {source && !source.editable && <p role="alert" className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">기존 구성과 기준 버전을 먼저 검토·이관해야 저장할 수 있습니다. 입력 초안은 유지됩니다.</p>}
    {source?.classification === 'REVIEW_REQUIRED' && <p role="status" className="rounded-lg bg-amber-50 p-4 text-sm leading-6 text-amber-900">이전 분류는 검토가 필요합니다. 이름으로 행동을 추측하지 않습니다. 유형과 세부 행동을 직접 선택해 새 버전으로 저장해주세요.{source.suggestedType && ` 기존 코드의 후보: ${ELEMENT_ACTION_TYPES[source.suggestedType as ElementActionType].label}`}</p>}
    {!!hiddenFieldIssues.length && <div role="alert" className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">현재 유형·조건에 맞지 않는 보존 초안 항목이 있습니다.<DatasetButton onClick={() => propose(draft.fields)}>해당하지 않는 초안 항목 정리</DatasetButton>
    </div>}
    {pendingFields && <section role="alert" className="grid gap-3 rounded-xl border border-amber-200 bg-amber-50 p-5">
      <h2 className="font-semibold">유형·조건 변경 확인</h2>
      <p className="text-sm">변경하면 다음 초안 항목을 지웁니다: {pendingFields.removed.join(' · ')}. 저장된 이전 버전은 유지됩니다.</p>
      <div className="flex flex-wrap gap-3">
        <DatasetButton onClick={() => { update({ fields: pendingFields.fields, type: pendingFields.type, action: pendingFields.action }); setPendingFields(null); }}>변경하고 이전 항목 지우기</DatasetButton>
        <DatasetButton onClick={() => setPendingFields(null)}>변경 취소</DatasetButton>
      </div>
    </section>}
    <div hidden={editorTab!=='BASIC'}><div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
      <fieldset disabled={!!pendingFields || commands.loading} className="grid min-w-0 gap-5 border-0 p-0">
        <Card title="기본정보">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="내부 명칭 · 필수">
              <input aria-label="요소 내부 명칭" className={inputClass} maxLength={120} value={draft.name} onChange={e => update({ name: e.target.value })} />
            </Field>
            <Field label="요소 유형 · 필수">
              <select aria-label="요소 행동 유형" className={inputClass} value={draft.type} onChange={e => propose(draft.fields, e.target.value, '')}>
                <option value="">유형 선택</option>{Object.entries(ELEMENT_ACTION_TYPES).map(([key, value]) =>
                  <option key={key} value={key}>{value.label}</option>)}</select>
            </Field>
            <Field label="세부 행동 · 하나 선택">
              <select aria-label="요소 세부 행동" className={inputClass} value={draft.action} onChange={e => propose(draft.fields, draft.type, e.target.value)} disabled={!draft.type}>
                <option value="">행동 선택</option>{Object.entries(actions).map(([key, label]) =>
                  <option key={key} value={key}>{label}</option>)}</select>
            </Field>
            <div className="grid gap-2 text-sm text-slate-600">
              <span>사용 상태</span>
              <p className="flex min-h-11 items-center rounded-lg bg-slate-50 px-3">{source?.usageStatus === 'INACTIVE' ? '사용 안 함' : '사용 중'} · {source?.draftCompleteness==='READY'&&!dirty?'사용 준비 완료':'초안 설정 중'}</p>
            </div>
          </div>
          <p className="text-xs leading-5 text-slate-500">탑승과 하차, 체크인과 체크아웃은 각각 다른 요소입니다. 유형을 바꾸면 세부 행동을 다시 선택합니다.</p>
          <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">참여 대상 기본값 · 상위 일정 참여자 상속<br />
            <span className="text-xs">실제 여행자·조·차량 배정은 일정 배치에서 결정합니다.</span>
          </div>
        </Card>
        <Card title="위치 · 시간 · 거리">
          <ElementDetailFields {...detailProps} section="location" />
          {places.error && <p role="alert" className="text-sm text-rose-700">장소·권역 조회에 실패했습니다.<DatasetButton onClick={() => void places.refetch()}>다시 조회</DatasetButton>
          </p>}
          {selectedPlace && <p className="text-xs leading-5 text-slate-500">연결 장소 조회 · {String(selectedPlace.content.name)} · {adoptedPlace ? `채택 v${adoptedPlace.referenceVersionNumber} 유지 / 현재 조회 v${selectedPlace.version}` : '저장 시 현재 버전 고정'}</p>}
          <p className="text-xs leading-5 text-slate-500">연결 일정은 같은 참여자·차량의 실제 흐름에서 결정합니다. 참조 규칙이 있어도 실제 장소나 시간은 확정된 값이 아닙니다.</p>
        </Card>
        {draft.type && hasSpecificElementFields(draft.type, draft.action, draft.fields) && <Card title={`${ELEMENT_ACTION_TYPES[draft.type as ElementActionType].label} 상세 설정`}>
          <ElementDetailFields {...detailProps} section="specific" />
        </Card>}
        <details className="rounded-xl border border-slate-200 bg-white p-5">
          <summary className="cursor-pointer py-2 text-sm font-semibold">제공 · 청구 · 자원 기본조건</summary>
          <div className="mt-5">
            <ElementDetailFields {...detailProps} section="conditions" />
          </div>
          <p className="mt-4 text-xs leading-5 text-slate-500">필요 조건을 기록합니다. 실제 담당자·차량 배정이나 예약 확정이 아닙니다.</p>
        </details>
        <Card title="고객 기본문구">
          <Field label="기본문구">
            <textarea aria-label="요소 고객 기본문구" className={inputClass + ' !h-28 resize-y py-3'} maxLength={500} value={draft.customerText} onChange={e => update({ customerText: e.target.value })} />
          </Field>
          <p className="text-xs leading-5 text-slate-500">문구를 편집해도 유형·장소·시간·비용은 바뀌지 않습니다. 저장된 기존 일정의 문구도 유지합니다.</p>
        </Card>
        <details className="rounded-xl border border-slate-200 bg-white p-5">
          <summary className="cursor-pointer py-1 text-sm font-medium">내부 메모</summary>
          <div className="mt-4">
            <Field label="설명·비고">
              <textarea aria-label="요소 내부 메모" className={inputClass + ' !h-24 py-3'} value={draft.note} maxLength={2000} onChange={e => update({ note: e.target.value })} />
            </Field>
          </div>
        </details>
      </fieldset>
      <aside className="grid min-w-0 gap-5">
        <ElementValuePanel source={source} definition={values.definition} dirty={dirty} onChanged={onStatusChanged}/>
        <Card title="적용값 미리보기">
          <span className="w-fit rounded-full bg-violet-50 px-3 py-1 text-xs text-violet-700">테스트 · 저장되지 않음</span>
          <Field label="시험 메모">
            <input aria-label="요소 시험 메모" className={inputClass} value={testText} onChange={e => setTestText(e.target.value)} placeholder="이번 확인에만 사용할 메모" />
          </Field>
          <DatasetButton variant="primary" onClick={() => setTested({ input: testStamp, text: draft.customerText || '기본문구가 없습니다.' })}>기본문구 미리보기</DatasetButton>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-3 text-sm">
            <dt className="text-slate-500">행동</dt>
            <dd>{draft.type ? ELEMENT_ACTION_TYPES[draft.type as ElementActionType].label : '미선택'}{draft.action ? ` · ${Object.entries(actions).find(([key]) => key === draft.action)?.[1] ?? ''}` : ''}</dd>
            <dt className="text-slate-500">위치</dt>
            <dd className="break-words">{selectedPlace ? String(selectedPlace.content.name) : values.defaultPlaceId ? '기존 연결 · 장소 조회 필요' : '배치 후 결정'}</dd>
            <dt className="text-slate-500">참여</dt>
            <dd>상위 일정 참여자 상속</dd>
          </dl>{tested && <div className="rounded-lg bg-violet-50 p-4">{tested.input === testStamp ? <>
            <p className="whitespace-pre-wrap break-words text-base font-semibold text-violet-700">{tested.text}</p>{testText && <p className="mt-3 break-words text-xs text-slate-500">시험 메모 · {testText}</p>}</> : <p role="status" className="text-sm text-amber-800">입력이 바뀌었습니다. 미리보기를 다시 실행해주세요.</p>}</div>}<p className="text-xs leading-5 text-slate-500">현재 입력한 자유 문구를 확인합니다. 값·수식과 운영조건은 각 설정에서 별도로 검사하며, 이 미리보기는 원본이나 실제 일정을 저장하지 않습니다.</p>
        </Card>
        <Card title="저장 전 확인">
          <Field label="변경 사유 · 필수">
            <input aria-label="요소 변경 사유" className={inputClass} value={draft.reason} maxLength={500} onChange={e => update({ reason: e.target.value })} />
          </Field>
          <p className="text-sm leading-6 text-slate-600">원본 초안으로 저장합니다. 사용 가능한 상태 전환과 승인은 별도이며, 기존 배치·발행·계약 문서는 변경하지 않습니다.</p>{error && <p role="alert" className="text-sm text-rose-700">{error}</p>}{commands.message && <p role="status" className="text-sm">{commands.message}</p>}{commands.preview && <div className="grid gap-3 rounded-lg bg-violet-50 p-4">
            <p className="text-sm">{draft.name} · {draft.type ? ELEMENT_ACTION_TYPES[draft.type as ElementActionType].label : '미선택'} · 원본 {source ? '새 버전' : '등록'}</p>{stamp !== currentStamp && <p role="alert" className="text-sm text-amber-800">변경된 입력을 다시 미리보기 해주세요.</p>}<DatasetButton variant="primary" disabled={!!pendingFields || commands.loading || stamp !== currentStamp} onClick={() => void save()}>확인 후 원본 저장</DatasetButton>
            <DatasetButton disabled={commands.loading} onClick={commands.discardPreview}>확인 취소</DatasetButton>
          </div>}</Card>
      </aside>
    </div>
    </div><fieldset disabled={!!pendingFields||commands.loading||saved} hidden={editorTab!=='OPERATIONS'} className="m-0 min-w-0 border-0 p-0"><ElementOperationsEditor fields={draft.fields} baseline={initial.fields} type={draft.type} action={draft.action} definition={values.definition} entityId={source?.id??null} version={draft.expectedVersionNumber} contextLabel={source?`${source.code} · v${draft.expectedVersionNumber}`:'새 원본 초안'} onChange={propose}/><div className="mt-5 grid gap-3 rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">원본 저장 전 확인</h2><Field label="변경 사유 · 필수"><input aria-label="운영조건 변경 사유" className={inputClass} value={draft.reason} maxLength={500} onChange={e=>update({reason:e.target.value})}/></Field><p className="text-sm leading-6 text-slate-600">운영조건과 다른 탭의 미저장 변경을 같은 원본 새 버전에 함께 저장합니다. 오른쪽 시험값·결과는 저장하지 않습니다. 기존 일정·문구·발행본·계약은 자동 변경하지 않습니다.</p>{error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}{commands.message&&<p role="status" className="text-sm">{commands.message}</p>}{commands.preview&&<div className="grid gap-3 rounded-lg bg-violet-50 p-4"><p className="text-sm">{draft.name} · 원본 전체 초안 저장</p>{stamp!==currentStamp&&<p role="alert" className="text-sm text-amber-800">입력이 바뀌었습니다. 저장을 다시 미리보기 해주세요.</p>}<DatasetButton variant="primary" disabled={!!pendingFields||commands.loading||stamp!==currentStamp} onClick={()=>void save()}>운영조건 확인 후 원본 저장</DatasetButton><DatasetButton onClick={commands.discardPreview}>운영조건 저장 확인 취소</DatasetButton></div>}</div></fieldset>
    <footer className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-sm text-slate-500">원본 1건 · {source ? '같은 ID에 새 내용 버전' : '새 ID로 등록'}</p>
      <DatasetButton variant="primary" disabled={!!pendingFields || saved || commands.loading || !valid.success || Boolean(source && !source.editable)} onClick={() => void prepare()}>{commands.loading ? '처리 중…' : source ? '새 버전 저장 미리보기' : '등록 미리보기'}</DatasetButton>
    </footer>
  </div>;
}
