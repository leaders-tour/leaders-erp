import { useEffect, useRef, useState } from 'react';
import { VISIT_REGION_FILTER_LABEL, VISIT_REGION_FILTER_ORDER } from '@tour/domain';
import { AppSelect } from '../../components/AppSelect';
import { useCatalogWorkspaceCommands } from '../../features/dataset/catalog-workspace-hooks';
import { regionValues, type WorkspaceSource } from '../../features/dataset/place-workspace';
import { DatasetButton, DatasetSection, datasetControlClass } from '../../features/dataset/ui';

const field = 'grid min-w-0 gap-2 text-sm font-medium text-slate-600';
type Values = ReturnType<typeof regionValues>;
type Draft = { baseVersion: number | null; values: Values; reason?: string };

export function RegionWorkspaceEditor({ source, regions, draftKey, onSaved }: {
  source: WorkspaceSource | null;
  regions: WorkspaceSource[];
  draftKey: string;
  onSaved: (id: string) => void;
}) {
  const commands = useCatalogWorkspaceCommands();
  const [draft, setDraft] = useState<Draft>(() => {
    if (!source) return { baseVersion: null, values: regionValues(null) };
    try {
      const saved = JSON.parse(sessionStorage.getItem(draftKey) ?? 'null');
      if (saved?.values && 'baseVersion' in saved) return saved;
    } catch { /* The editor also works without session storage. */ }
    return { baseVersion: source?.version ?? null, values: regionValues(source) };
  });
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (!source) return;
    try { sessionStorage.setItem(draftKey, JSON.stringify(draft)); } catch { /* Keep the draft in memory. */ }
  }, [draftKey, draft, source]);

  const { values, reason = '' } = draft;
  const update = (change: Partial<Values>) => setDraft(previous => ({ ...previous, values: { ...previous.values, ...change } }));
  const review = commands.preview;
  async function save() {
    const receipt = await commands.apply();
    if (!receipt || !['SUCCEEDED', 'UNCHANGED'].includes(receipt.status)) return;
    try { sessionStorage.removeItem(draftKey); } catch { /* Storage may be unavailable. */ }
    if (mounted.current) onSaved(receipt.result.entityId);
  }

  return <>
    <DatasetSection title="지역 정보">
      <fieldset className="grid gap-4 md:grid-cols-2" disabled={commands.loading} onChange={commands.discardPreview}>
        <label className={field}>지역 이름<input autoFocus aria-label="지역 이름" className={datasetControlClass} value={values.name} onChange={e => update({ name: e.target.value })}/></label>
        <label className={field}>지역 국가<input className={datasetControlClass} value={values.country} onChange={e => update({ country: e.target.value })}/></label>
        <label className={field}>별칭 · 쉼표 구분<input aria-label="지역 별칭" className={datasetControlClass} value={values.aliases.join(',')} onChange={e => update({ aliases: e.target.value.split(',') })}/></label>
        <label className={field}>상위 지역<AppSelect className={datasetControlClass} value={values.parentRegionId ?? ''} onChange={e => update({ parentRegionId: e.target.value || null })}>
          <option value="">없음</option>{regions.filter(r => r.id !== source?.id).map(r => <option key={r.id} value={r.id}>{r.content.name} · {r.id}</option>)}
        </AppSelect></label>
        <fieldset className="md:col-span-2"><legend className="mb-2 text-sm font-medium text-slate-600">연결할 현장 권역</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">{VISIT_REGION_FILTER_ORDER.map(key => <label key={key} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={values.fieldRegionKeys.includes(key)} onChange={e => update({ fieldRegionKeys: e.target.checked ? [...values.fieldRegionKeys, key] : values.fieldRegionKeys.filter((k: string) => k !== key) })}/>{VISIT_REGION_FILTER_LABEL[key]}
          </label>)}</div>
        </fieldset>
        <label className={field}>설명<textarea className={datasetControlClass} value={values.description ?? ''} onChange={e => update({ description: e.target.value || null })}/></label>
        {source && <label className={field}>변경 사유<input className={datasetControlClass} value={reason} onChange={e => setDraft({ ...draft, reason: e.target.value })}/></label>}
      </fieldset>
    </DatasetSection>
    <section aria-label="지역 저장" className="flex flex-wrap items-center justify-end gap-2 rounded-xl border border-slate-200 bg-white p-4">
      <DatasetButton variant="primary" disabled={commands.loading || !!review || !values.name.trim() || (!!source && !reason.trim())}
        onClick={() => void commands.plan('REGION_SAVE', { kind: 'REGION', entityId: source?.id ?? null, expectedVersionNumber: draft.baseVersion,
          values: { ...values, aliases: values.aliases.map((s: string) => s.trim()).filter(Boolean) }, reason: source ? reason : '지역 등록' })}>지역 저장 미리보기</DatasetButton>
    </section>
    {review && <DatasetSection title="저장 내용 확인">
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        {Object.entries({ '지역 이름': values.name, '국가': values.country, '별칭': values.aliases.filter((s: string) => s.trim()).join(', '),
          '상위 지역': regions.find(r => r.id === values.parentRegionId)?.content.name, '연결할 현장 권역': VISIT_REGION_FILTER_ORDER.filter(key => values.fieldRegionKeys.includes(key)).map(key => VISIT_REGION_FILTER_LABEL[key]).join(', '),
          '설명': values.description, ...(source ? { '변경 사유': reason } : {}) }).map(([label, value]) => <div key={label}><dt className="text-slate-500">{label}</dt><dd className="break-words font-medium">{value || '없음'}</dd></div>)}
      </dl>
      <div className="mt-5 flex justify-end"><DatasetButton variant="primary" disabled={commands.loading} onClick={() => void save()}>{source ? '변경 내용 저장' : '지역 등록'}</DatasetButton></div>
    </DatasetSection>}
    {commands.message && <p role="status">{commands.message}</p>}
  </>;
}
