import { AppSelect } from '../../components/AppSelect';
import {completeSingleAction,elementSaveReason,requiredActivityKeys} from './element-editor-simplification';
import {ElementParticipationFields} from './ElementParticipationFields';
import {CustomerPhraseEditor,CustomerPhrasePreview} from './CustomerPhraseEditor';
import {ElementCostEditor} from './ElementCostEditor';
import {locationLayout,locationSectionTitle} from './element-location-layout';
import {UsageLink} from '../../features/dataset/UsageLink';
import {z} from 'zod';
import {useEditorSession} from '../../features/dataset/editor-session';
import {elementPlaceReturn,elementPath,elementTrail} from '../../features/dataset/element-navigation';
import {ElementOperationsEditor} from './ElementOperationsEditor';
import {ElementValuePanel} from './ElementValuePanel';
import { useEffect, useState, useRef, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ElementDetailFields, changedElementFieldLabels } from './ElementDetailFields';
import { elementDraftContentStamp,elementDraftFields, restoredElementDraft, consumeElementPlaceReturn, type ElementEditorDraft } from '../../features/dataset/element-draft';
import { createPlaceReturnContext } from '../../features/dataset/place-workspace';
import { withElementLocaleDefaults, ELEMENT_FIELDS, pruneElementFields, elementFieldIssues, applicableElementFields, type ElementFields, ELEMENT_ACTION_TYPES, catalogElementSaveSchema, type ElementActionType } from '@tour/validation';
import { useAuth } from '../../features/auth/context';
import { useCatalogWorkspaceCommands } from '../../features/dataset/catalog-workspace-hooks';
import { elementDefinition, type ElementWorkspaceRow } from '../../features/dataset/element-workspace';
import { usePlaceWorkspace } from '../../features/dataset/place-workspace-hooks';
import { DatasetSection, DatasetHeaderActions, DatasetButton, datasetControlClass } from '../../features/dataset/ui';
const inputClass = datasetControlClass + ' !h-11 !w-full !min-w-0';
function Field({ label, children }: { label: string; children: ReactNode }) { return <label className="grid min-w-0 gap-2 text-sm text-slate-600">{label}{children}</label>; }
export function ElementWorkspaceEditor({ source, onBack, onSaved,onStatusChanged,onRules,metricsHref,backLabel='목록으로' }: { source: ElementWorkspaceRow | null; onBack: () => void; onSaved: (id: string) => Promise<void>;onStatusChanged:()=>Promise<unknown>;metricsHref:string;backLabel?:string;onRules?:()=>void }) {
  const navigate = useNavigate(), location = useLocation(), returnToken = new URLSearchParams(location.search).get('placeReturn');
  const { employee } = useAuth(), commands = useCatalogWorkspaceCommands(), places = usePlaceWorkspace();
  const original = elementDefinition(source), storageKey = `catalog.element.editor.v1:${employee?.id ?? 'unknown'}:${source?.id ?? 'new'}`;
  const initial: ElementEditorDraft = { name: source?.content.name ?? '', customerText: source?.content.customerText ?? '', type: original?.type ?? '', action: completeSingleAction(original?.type??'',original?.action??''), note: original?.note ?? '', defaultPlaceId: source?.content.defaultPlaceId ?? '', reason: '', expectedVersionNumber: source?.currentVersionNumber ?? null, fields: withElementLocaleDefaults(elementDraftFields(original, source?.content.defaultPlaceId)) };
  const [draft, setDraft] = useState(() => {const restored=restoredElementDraft(storageKey, initial, returnToken, employee?.id ?? 'unknown', source?.id ?? 'new');return {...restored,action:completeSingleAction(restored.type,restored.action),fields:withElementLocaleDefaults(restored.fields)};});
  const [pendingFields, setPendingFields] = useState<{ fields: ElementFields; type: string; action: string; removed: string[] } | null>(null);
  useEffect(() => { if (returnToken) { try { consumeElementPlaceReturn(returnToken, employee?.id ?? 'unknown', source?.id ?? 'new'); } catch {/* Draft is already restored in memory. */ } navigate(elementPath(source?.id??'new',elementTrail(new URLSearchParams(location.search))), { replace: true }); } }, [returnToken, navigate, source?.id, employee?.id,location.search]);
  const saveReview=useRef<HTMLDivElement>(null),editorRoot=useRef<HTMLDivElement>(null);
  const [saved, setSaved] = useState(false);const [editorTab,setEditorTab]=useEditorSession(storageKey+':tab',z.enum(['BASIC','DETAIL','OPERATIONS']),'BASIC');
  const [error, setError] = useState(''), [stamp, setStamp] = useState('');
  const values = { name: draft.name, customerText: draft.customerText || null, defaultPlaceId: draft.fields.startLocation ? ((draft.fields.startLocation as { mode: string; id?: string }).mode === 'FIXED' ? (draft.fields.startLocation as { id: string }).id : null) : draft.defaultPlaceId || null, definition: { schemaVersion: 1, type: draft.type, action: draft.action, participation: 'INHERIT', note: draft.note, fields: draft.fields } };
  const payload = { kind: 'ELEMENT', entityId: source?.id ?? null, expectedVersionNumber: draft.expectedVersionNumber, reason: elementSaveReason(!!source,draft.reason), values }, currentStamp = JSON.stringify([payload,source?.revision]);
  const valid = catalogElementSaveSchema.safeParse(payload); const actions: Record<string, string> = draft.type ? ELEMENT_ACTION_TYPES[draft.type as ElementActionType].actions : {};
  const update = (patch: Partial<typeof draft>) => { setDraft(old => ({ ...old, ...patch })); setError(''); };
  useEffect(() => { try { sessionStorage.setItem(storageKey, JSON.stringify(draft)); } catch {/* In-memory draft remains available. */ } }, [storageKey, draft]);
  const selectedPlace = places.data?.catalogPlaceWorkspace.places.find(place => place.id === values.defaultPlaceId);
  function propose(fields: ElementFields, type = draft.type, action = draft.action) {
    action=completeSingleAction(type,action);
    const next = { ...fields }; if (next.accommodationId !== draft.fields.accommodationId) delete next.roomOptionId;
    const cleaned = pruneElementFields(type, action, next), removed = changedElementFieldLabels(draft.fields, cleaned);
    if (removed.length) { setPendingFields({ fields: cleaned, type, action, removed }); return; }
    update({ fields: cleaned, type, action });
  }
  function newPlace(key: string) {
    if (pendingFields || commands.loading) return;
    try { const elementId = source?.id ?? 'new'; const token = createPlaceReturnContext({ employeeId: employee?.id ?? 'unknown', target: 'ELEMENT', scope: `element:${elementId}:${key}`, returnTo: elementPlaceReturn(elementId,new URLSearchParams(location.search)), draft }); navigate(`/dataset/places/new?returnToken=${encodeURIComponent(token)}&scope=element-${encodeURIComponent(elementId)}`); } catch { setError('장소 등록으로 이동하기 전에 초안을 보존하지 못했습니다. 다시 시도해주세요.'); }
  }
  const sharedParticipationKeys=['reservationRequired','capacity','participationLimits'];
  const detailProps = { localeEntityId:source?.id??null,localeVersion:draft.expectedVersionNumber, hideUnintegrated:true,excludeKeys:sharedParticipationKeys,contextLabel:source?`${source.code} · v${draft.expectedVersionNumber}`:'새 원본 초안',type: draft.type, action: draft.action, fields: draft.fields, places: places.data?.catalogPlaceWorkspace.places ?? [], regions: places.data?.catalogPlaceWorkspace.regions ?? [], onChange: propose, onNewPlace: newPlace };
  const adoptedPlace = source?.content.referenceManifest?.find(ref => ref.fieldPath === 'elementDefinition.fields.startLocation' && ref.referenceEntityId === values.defaultPlaceId);
  const applicableKeys = new Set(applicableElementFields(draft.type, draft.action, draft.fields).map(field => field.key));
  const hiddenFieldIssues = elementFieldIssues(draft.type, draft.action, draft.fields).filter(issue => !applicableKeys.has(issue.key));
  const configured=(key:string)=>{const value=draft.fields[key];return value!==undefined&&value!==''&&value!==null&&(!Array.isArray(value)||value.length>0)&&(typeof value!=='object'||(value as {mode?:string}).mode!=='UNSET');};
  const visibleSpecific=locationLayout(draft.type,draft.action,draft.fields).specific.filter(f=>f.kind!=='external'&&!sharedParticipationKeys.includes(f.key));
  const requiredKeys=requiredActivityKeys(draft.type,draft.action,draft.fields);
  const requiredSpecific=visibleSpecific.filter(f=>requiredKeys.has(f.key));
  const optionalSpecific=visibleSpecific.filter(f=>!requiredKeys.has(f.key));
  const specificCount=optionalSpecific.filter(f=>configured(f.key)).length;
  const archivedFields=ELEMENT_FIELDS.filter(f=>f.kind==='external'&&Object.hasOwn(draft.fields,f.key));
  function editParticipation(){setEditorTab('DETAIL');requestAnimationFrame(()=>{const target=document.getElementById('element-participation-settings') as HTMLDetailsElement|null;if(target){target.open=true;target.scrollIntoView({block:'center',behavior:'auto'});target.querySelector('summary')?.focus();}});}
  const extraFields=applicableElementFields(draft.type,draft.action,draft.fields).filter(f=>f.section==='conditions'&&f.kind!=='external'&&!sharedParticipationKeys.includes(f.key)&&!['customerCharge','costMode','fuelCost','procedureFee','provision'].includes(f.key)&&f.kind!=='operations'&&!(f.key==='resources'&&draft.fields.operations));
  const extraCount=extraFields.filter(f=>configured(f.key)).length;
  const changedLabels=[...(draft.name!==initial.name?['활동 이름']:[]),...(draft.type!==initial.type||draft.action!==initial.action?['활동 종류·세부 활동']:[]),...(draft.customerText!==initial.customerText?['고객 문구']:[]),...(draft.note!==initial.note?['직원 메모']:[]),...Array.from(new Set([...Object.keys(initial.fields),...Object.keys(draft.fields)])).filter(key=>JSON.stringify(initial.fields[key])!==JSON.stringify(draft.fields[key])).map(key=>ELEMENT_FIELDS.find(f=>f.key===key)?.label??key)];
  const dirty=elementDraftContentStamp(draft)!==elementDraftContentStamp(initial);
  function hasUnappliedQuantity(){
    const pending=editorRoot.current?.querySelector<HTMLElement>('[data-quantity-unapplied="true"]');
    if(!pending)return false;
    setError('펼친 값 설정을 먼저 적용하거나 취소해주세요.');
    const area=pending.closest<HTMLElement>('[data-editor-area]')?.dataset.editorArea;
    if(area==='BASIC'||area==='DETAIL'||area==='OPERATIONS')setEditorTab(area);
    requestAnimationFrame(()=>{pending.scrollIntoView({block:'center',behavior:'auto'});pending.querySelector<HTMLElement>('button:not(:disabled)')?.focus();});return true;
  }
  async function prepare() { if (pendingFields||hasUnappliedQuantity()) return; if (!valid.success) { setError(valid.error.issues.map(issue => issue.message).join(' · ')); return; } setStamp(currentStamp); commands.discardPreview(); await commands.plan('ELEMENT_SAVE', payload); }
  useEffect(()=>{if(commands.preview){saveReview.current?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'center'});saveReview.current?.focus({preventScroll:true});}},[commands.preview]);
  async function save() {
    if (pendingFields || stamp !== currentStamp || hasUnappliedQuantity()) return; const receipt = await commands.apply(); if (!receipt || !['SUCCEEDED', 'UNCHANGED'].includes(receipt.status)) return;
    const id = (receipt.result as { entityId?: string })?.entityId; if (!id) { setError('저장 결과의 원본을 확인해주세요.'); return; }
    // Do not permit a second create if saving succeeded but refreshing the list failed.
    setSaved(true);
    try { sessionStorage.removeItem(storageKey); await onSaved(id); } catch { setError('저장은 완료됐습니다. 목록으로 돌아가 다시 조회해주세요.'); }
  }
  return <div ref={editorRoot} className="element-list-workspace element-editor-workspace grid gap-5">
    <header>
      <div className="source-toolbar">
        <button data-page-back type="button" disabled={commands.loading} onClick={onBack}>← {backLabel}</button>
        {source && <DatasetHeaderActions label="활동 원본 조회"><Link to={metricsHref}>실측·지표</Link><UsageLink kind="ELEMENT" id={source.id}/></DatasetHeaderActions>}
      </div>
      <div>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1"><h1 className="min-w-0 break-words text-2xl font-semibold text-slate-900">{source ? source.content.name : '새 활동 등록'}</h1>{source&&<span className="element-source-status">{source.usageStatus==='INACTIVE'?'사용 중지':'사용 중'} · {source.draftCompleteness==='READY'?'사용 준비 완료':'초안'}</span>}</div>
        <p className="mt-2 text-sm text-slate-500">{source ? `활동 원본 · ${source.code} · 기준 버전 ${draft.expectedVersionNumber ?? '미기록'}` : '여기서 정한 값을 여러 일정에서 기본값으로 씁니다.'}</p>
      </div>
    </header>
    <div className="element-editor-tabs dataset-tabs" role="group" aria-label="편집 영역">
      <DatasetButton variant={editorTab==='BASIC'?'primary':'outline'} aria-pressed={editorTab==='BASIC'} onClick={()=>setEditorTab('BASIC')}>활동 설정</DatasetButton>
      <DatasetButton variant={editorTab==='DETAIL'?'primary':'outline'} aria-pressed={editorTab==='DETAIL'} onClick={()=>setEditorTab('DETAIL')}>비용·문구·기타 설정</DatasetButton>
      <DatasetButton variant={editorTab==='OPERATIONS'?'primary':'outline'} aria-pressed={editorTab==='OPERATIONS'} onClick={()=>setEditorTab('OPERATIONS')}>추가 운영조건</DatasetButton>
          {onRules&&<DatasetButton disabled={commands.loading} onClick={()=>{sessionStorage.setItem(storageKey,JSON.stringify(draft));onRules();}}>조건별 문구 설정</DatasetButton>}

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
    <div data-editor-area="BASIC" hidden={editorTab!=='BASIC'} className="element-basic-workspace"><div className="element-editor-layout">
      <fieldset disabled={!!pendingFields || commands.loading || saved} className="element-editor-form grid min-w-0 gap-5 border-0 p-0">
        <DatasetSection title="활동 정보">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><Field label="활동 이름 · 필수">
              <input aria-label="요소 내부 명칭" className={inputClass} maxLength={120} placeholder="예: 현지식 점심" value={draft.name} onChange={e => update({ name: e.target.value })} />
            </Field></div>
            <Field label="활동 종류 · 필수">
              <AppSelect aria-label="요소 행동 유형" className={inputClass} value={draft.type} onChange={e => propose(draft.fields, e.target.value, '')}>
                <option value="">활동 종류 선택</option>{Object.entries(ELEMENT_ACTION_TYPES).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}</AppSelect>
            </Field>
            <Field label={`${({MEAL:'식사 구분',MOVEMENT:'이동 방식',BOARDING:'승하차 구분',LODGING_PROCEDURE:'수속 구분'} as Record<string,string>)[draft.type]??'세부 활동'} · 필수`}>
              {Object.keys(actions).length===1&&draft.action===Object.keys(actions)[0]?<p className="element-single-action">{actions[draft.action]} <span>자동 선택</span></p>:<AppSelect aria-label="요소 세부 행동" className={inputClass} value={draft.action} onChange={e => propose(draft.fields, draft.type, e.target.value)} disabled={!draft.type}>
                <option value="">선택해주세요</option>{Object.entries(actions).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</AppSelect>}
            </Field>

          </div>
        </DatasetSection>
        {(requiredSpecific.length>0||applicableKeys.has('provision'))&&<DatasetSection title="일정에 쓰기 전 확인">

          {requiredSpecific.length>0&&<ElementDetailFields {...detailProps} section="specific" onlyKeys={requiredSpecific.map(f=>f.key)}/>}
          <ElementDetailFields {...detailProps} section="conditions" onlyKeys={['provision']}/>
        </DatasetSection>}
      </fieldset>
      <fieldset disabled={!!pendingFields||commands.loading||saved} className="element-editor-form grid min-w-0 content-start border-0 p-0">
        {draft.type&&<DatasetSection title={locationSectionTitle(draft.type)}>
          <ElementDetailFields {...detailProps} section="location" locationPart="inputs" />
          {places.error && <p role="alert" className="text-sm text-rose-700">장소·권역 조회에 실패했습니다.<DatasetButton onClick={() => void places.refetch()}>다시 조회</DatasetButton>
          </p>}
          {selectedPlace && <p className="text-xs leading-5 text-slate-500">연결 장소 조회 · {String(selectedPlace.content.name)} · {adoptedPlace ? `채택 v${adoptedPlace.referenceVersionNumber} 유지 / 현재 조회 v${selectedPlace.version}` : '저장 시 현재 버전 고정'}</p>}

        </DatasetSection>}
      </fieldset>
    </div></div>
    <div data-editor-area="DETAIL" hidden={editorTab!=='DETAIL'} className="element-basic-workspace"><div className="element-editor-layout">
      <fieldset disabled={!!pendingFields||commands.loading||saved} className="element-editor-form grid min-w-0 content-start border-0 p-0">
        {draft.type&&<DatasetSection title="지역·시간대"><ElementDetailFields {...detailProps} section="location" locationPart="locale"/></DatasetSection>}
        {draft.type && optionalSpecific.length>0 && <details className="element-extra-settings">
          <summary>{ELEMENT_ACTION_TYPES[draft.type as ElementActionType].label} 추가 설정 <span>{specificCount?`${specificCount}개 설정됨`:'필요할 때 설정'}</span></summary>
          <div className="mt-5"><ElementDetailFields {...detailProps} section="specific" excludeKeys={[...sharedParticipationKeys,...requiredSpecific.map(f=>f.key)]}/></div>
        </details>}
        {draft.type&&<ElementParticipationFields {...detailProps}/>}

        {extraFields.length>0&&<details className="rounded-xl border border-slate-200 bg-white p-5">
          <summary className="cursor-pointer py-2 text-sm font-semibold">필요 장비·진행 인력 <span className="element-config-count">{extraCount?`${extraCount}개 설정됨`:'선택 사항'}</span></summary>
          <div className="mt-5">
            <ElementDetailFields {...detailProps} section="conditions" excludeKeys={[...sharedParticipationKeys,'provision']} />
          </div>
          <p className="mt-4 text-xs leading-5 text-slate-500">담당자와 차량은 일정에서 배정합니다.</p>
        </details>}

        <details className="rounded-xl border border-slate-200 bg-white p-5">
          <summary className="cursor-pointer py-1 text-sm font-medium">직원 메모{draft.note.trim() && <span className="element-config-count">작성됨</span>}</summary>
          <div className="mt-4">
            <Field label="설명·비고">
              <textarea aria-label="요소 내부 메모" className={inputClass + ' !h-24 py-3'} value={draft.note} maxLength={2000} onChange={e => update({ note: e.target.value })} />
            </Field>
          </div>
        </details>
      </fieldset>
      <div className="element-editor-secondary">
        <fieldset disabled={!!pendingFields || commands.loading || saved} className="element-editor-form grid min-w-0 border-0 p-0">
        <CustomerPhraseEditor value={draft.customerText} onChange={customerText=>update({customerText})} type={draft.type} action={draft.action} name={draft.name} fields={draft.fields} places={places.data?.catalogPlaceWorkspace.places??[]} placesLoading={places.loading} placesFailed={!!places.error}/>
        <CustomerPhrasePreview value={draft.customerText} type={draft.type} action={draft.action} name={draft.name} fields={draft.fields} places={places.data?.catalogPlaceWorkspace.places??[]} placesLoading={places.loading} placesFailed={!!places.error}/>
        <ElementCostEditor fields={draft.fields} type={draft.type} contextLabel={detailProps.contextLabel} onChange={propose}/>
        </fieldset>

        <details className="element-editor-inspection"><summary>일정에 쓰기 전 확인</summary><ElementValuePanel source={source} definition={values.definition} dirty={dirty} onChanged={onStatusChanged}/></details>
      </div>
    </div>
    {archivedFields.length>0&&<details className="element-extra-settings"><summary>보관된 미연동 설정 <span>{archivedFields.length}개</span></summary><p className="mt-3 text-sm text-slate-500">아직 연결되지 않은 항목입니다. 기존 값은 보관하고, 입력이나 준비 완료 검사에는 사용하지 않습니다.</p><dl className="mt-3 grid gap-2 text-sm">{archivedFields.map(field=><div key={field.key} className="flex flex-wrap justify-between gap-2"><dt>{field.label}</dt><dd>{draft.fields[field.key]==='DEFERRED'?'일정에서 결정':'미연동'}</dd></div>)}</dl></details>}
    </div><fieldset data-editor-area="OPERATIONS" disabled={!!pendingFields||commands.loading||saved} hidden={editorTab!=='OPERATIONS'} className="m-0 min-w-0 border-0 p-0"><ElementOperationsEditor onEditParticipation={editParticipation} fields={draft.fields} baseline={initial.fields} type={draft.type} action={draft.action} definition={values.definition} entityId={source?.id??null} version={draft.expectedVersionNumber} contextLabel={source?`${source.code} · v${draft.expectedVersionNumber}`:'새 원본 초안'} onChange={propose}/></fieldset>
    <section className="element-save-section" aria-label="저장 확인">

      {source?<Field label="변경 사유 · 필수"><input aria-label="요소 변경 사유" className={inputClass} value={draft.reason} placeholder="예: 식사시간을 60분으로 변경" maxLength={500} onChange={e=>update({reason:e.target.value})}/></Field>:<details className="element-registration-note"><summary>등록 메모 (선택)</summary><p className="my-2 text-xs text-slate-500">메모가 없으면 ‘새 일정요소 등록’으로 기록합니다.</p><Field label="등록 메모"><input aria-label="요소 변경 사유" className={inputClass} value={draft.reason} maxLength={500} onChange={e=>update({reason:e.target.value})}/></Field></details>}
      {error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}{commands.message&&<p role="status" className="text-sm">{commands.message}</p>}
      {!valid.success&&<details className="element-save-requirements"><summary>저장에 필요한 입력 확인</summary><ul>{valid.error.issues.map((issue,i)=><li key={i}>{issue.path.join('.')==='reason'?'저장 사유를 입력해주세요.':issue.path.join('.')==='values.name'?'활동 이름을 입력해주세요.':issue.path.join('.').endsWith('.type')?'활동 종류를 선택해주세요.':issue.path.join('.').endsWith('.action')?'세부 활동을 선택해주세요.':issue.message}</li>)}</ul></details>}
      {commands.preview&&<div className="element-save-review" ref={saveReview} tabIndex={-1}>
        <h3>{source?'활동 변경 내용':'등록할 활동'}</h3><p>{draft.name} · {draft.type?ELEMENT_ACTION_TYPES[draft.type as ElementActionType].label:'미선택'} · {source?'새 버전으로 저장':'새 일정요소 등록'}</p>
        <p className="text-xs text-slate-500">기존 일정과 발행 문서는 자동 변경되지 않습니다.</p>{source&&<p className="element-change-summary">변경 항목 · {changedLabels.length?changedLabels.join(' · '):'내용 변경 없음'}</p>}
        {stamp!==currentStamp&&<p role="alert" className="text-sm text-amber-800">입력이 바뀌었습니다. ‘저장 내용 확인’을 다시 눌러주세요.</p>}
        <div className="flex flex-wrap gap-3"><DatasetButton variant="primary" disabled={!!pendingFields||commands.loading||saved||stamp!==currentStamp} onClick={()=>void save()}>일정요소 저장</DatasetButton><DatasetButton disabled={commands.loading} onClick={commands.discardPreview}>계속 편집</DatasetButton></div>
      </div>}
    </section>
    {(!commands.preview||stamp!==currentStamp)&&<footer className="element-editor-footer">
      <p className="text-sm text-slate-500">{saved?'저장 완료':dirty?'저장하지 않은 변경 있음':'활동 초안'}</p>
      <DatasetButton variant="primary" disabled={!!pendingFields || saved || commands.loading || !valid.success || Boolean(source && !source.editable)} onClick={() => void prepare()}>{commands.loading ? '처리 중…' : '저장 내용 확인'}</DatasetButton>
    </footer>}
  </div>;
}
