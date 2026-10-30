import { gql, useQuery } from '@apollo/client';
import { ELEMENT_FIELDS, POSITION_MODES, applicableElementFields, elementFieldIssues, type ElementField, type ElementFields } from '@tour/validation';
import type { WorkspaceSource } from '../../features/dataset/place-workspace';
import { DatasetButton, datasetControlClass } from '../../features/dataset/ui';
const control = datasetControlClass + ' !h-11 !w-full !min-w-0';
const LOOKUPS = gql`query CatalogElementLookups{catalogElementLookups}`;
interface Lookups { routes: Array<{ entityId: string; usageStatus: string; currentVersion: { content: { name: string } } | null }>; accommodations: Array<{ id: string; name: string; options: Array<{ id: string; roomType: string; level: string; capacity: number | null }> }> }
interface Props { type: string; action: string; fields: ElementFields; places: WorkspaceSource[]; regions: WorkspaceSource[]; onChange: (fields: ElementFields) => void; onNewPlace: (key: string) => void; section: ElementField['section'] }
export function ElementDetailFields(props: Props) {
  const query = useQuery<{ catalogElementLookups: Lookups }>(LOOKUPS, { fetchPolicy: 'network-only' });
  const definitions = applicableElementFields(props.type, props.action, props.fields).filter(field => field.section === props.section), issues = elementFieldIssues(props.type, props.action, props.fields);
  function patch(key: string, value: unknown) { const next = { ...props.fields }; if (value === undefined || value === '') delete next[key]; else next[key] = value; props.onChange(next); }
  function options(field: ElementField, current: string) {
    if (field.target === 'PLACE' || field.target === 'REGION') return (field.target === 'PLACE' ? props.places : props.regions).filter(row => row.usageStatus === 'ACTIVE' || row.id === current).map(row => ({ id: row.id, label: String(row.content.name) + (row.usageStatus === 'ACTIVE' ? '' : ' · 기존 연결 / 사용 안 함') }));
    if (field.target === 'ROUTE') return (query.data?.catalogElementLookups.routes ?? []).filter(row => row.currentVersion && (row.usageStatus === 'ACTIVE' || row.entityId === current)).map(row => ({ id: row.entityId, label: row.currentVersion!.content.name + (row.usageStatus === 'ACTIVE' ? '' : ' · 기존 연결 / 사용 안 함') }));
    const accommodations = query.data?.catalogElementLookups.accommodations ?? [];
    if (field.target === 'ACCOMMODATION') return accommodations.map(row => ({ id: row.id, label: row.name }));
    return (accommodations.find(row => row.id === props.fields.accommodationId)?.options ?? []).map(row => ({ id: row.id, label: `${row.roomType} · ${row.level} · ${row.capacity == null ? '수용인원 미등록' : `${row.capacity}명`}` }));
  }
  const choice = (label: string, value: string, values: Record<string, string>, onChange: (value: string) => void) =>
    <select aria-label={label} className={control} value={value} onChange={e => onChange(e.target.value)}>{!Object.hasOwn(values, 'UNSET') && <option value="">미설정</option>}{Object.entries(values).map(([key, text]) =>
      <option key={key} value={key}>{text}</option>)}</select>;
  const reference = (field: ElementField, value: string, onChange: (value: string) => void) => {
const rows = options(field, value); return <select aria-label={field.label} className={control} value={value} onChange={e => onChange(e.target.value)}>
      <option value="">대상 선택</option>{value && !rows.some(row => row.id === value) && <option value={value}>기존 연결 · 조회 필요</option>}{rows.map(row =>
        <option key={row.id} value={row.id}>{row.label}</option>)}</select>;
};
  function quantity(field: ElementField, value: unknown, onChange: (value: unknown) => void, label = field.label) {
    const q = (value ?? { mode: 'UNSET' }) as { mode: string; amount?: number | null; unit?: string; rule?: string };
    return <div className="grid gap-2">{choice(label + ' 입력 방식', q.mode, { UNSET: '미설정', DEFERRED: '배치 후 결정', FIXED: '고정 수치', ...(field.rules ? { REFERENCE: '참조 규칙' } : {}) }, mode => onChange({ mode: mode || 'UNSET', ...(mode === 'FIXED' ? { amount: null, unit: Object.keys(field.units ?? {})[0] } : mode === 'REFERENCE' ? { rule: Object.keys(field.rules ?? {})[0] } : {}) }))}
      {q.mode === 'FIXED' && <div className="grid grid-cols-[minmax(0,1fr)_minmax(70px,auto)] gap-2">
        <input aria-label={label + ' 수치'} className={control} type="number" min={field.min ?? 0} max={10000000} step={field.integer ? 1 : 'any'} value={q.amount ?? ''} onChange={e => onChange({ ...q, amount: e.target.value === '' ? null : Number(e.target.value) })} />{choice(label + ' 단위', q.unit ?? '', field.units ?? {}, unit => onChange({ ...q, unit }))}</div>}
      {q.mode === 'REFERENCE' && choice(label + ' 참조 규칙', q.rule ?? '', field.rules ?? {}, rule => onChange({ ...q, rule }))}</div>;
  }
  function input(field: ElementField) {
    const value = props.fields[field.key];
    switch (field.kind) {
      case 'choice': { let opts = field.options ?? {}; if (field.key === 'lodgingMode') opts = Object.fromEntries(Object.entries(opts).filter(([key]) => props.type === 'OVERNIGHT' ? key !== 'LINKED' : key !== 'CONDITIONS')); return choice(field.label, typeof value === 'string' ? value : '', opts, v => patch(field.key, v)); }
      case 'clock': return <input aria-label={field.label} className={control} type="time" value={typeof value === 'string' ? value : ''} onChange={e => patch(field.key, e.target.value)} />;
      case 'multi': return <div className="flex flex-wrap gap-2">{Object.entries(field.options ?? {}).map(([key, label]) =>
        <label className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm" key={key}>
          <input aria-label={field.label + ' ' + label} type="checkbox" checked={Array.isArray(value) && value.includes(key)} onChange={e => patch(field.key, e.target.checked ? [...(Array.isArray(value) ? value : []), key] : (Array.isArray(value) ? value : []).filter(item => item !== key))} />{label}</label>)}</div>;
      case 'quantity': return quantity(field, value, v => patch(field.key, v));
      case 'reference': return <div className="grid gap-2">{reference(field, typeof value === 'string' ? value : '', v => patch(field.key, v))}{field.target === 'ACCOMMODATION' && typeof value === 'string' && <a className="min-h-11 py-3 text-sm text-violet-700 underline" href={`/accommodations/${encodeURIComponent(value)}`} target="_blank" rel="noreferrer">숙소 원본 상세 · 새 탭</a>}</div>;
      case 'external': return choice(field.label, typeof value === 'string' ? value : 'UNINTEGRATED', { UNINTEGRATED: '미연동 · 기준정보 없음', DEFERRED: '배치 후 결정' }, v => patch(field.key, v));
      case 'position': { const p = (value ?? { mode: 'UNSET' }) as { mode: string; id?: string }; const modes = field.key === 'startLocation' ? Object.fromEntries(Object.entries(POSITION_MODES).filter(([key]) => key !== 'SAME_START')) : POSITION_MODES; return <div className="grid gap-2">{choice(field.label + ' 방식', p.mode, modes, mode => patch(field.key, { mode: mode || 'UNSET' }))}{['FIXED', 'REGION'].includes(p.mode) && reference({ ...field, label: field.label + ' 대상', target: p.mode === 'REGION' ? 'REGION' : 'PLACE' }, p.id ?? '', id => patch(field.key, { ...p, ...(id ? { id } : { id: undefined }) }))}{p.mode === 'FIXED' && <DatasetButton onClick={() => props.onNewPlace(field.key)}>+ {field.label} 새 장소 등록</DatasetButton>}</div>; }
      case 'limits': {
        const rows = (Array.isArray(value) ? value : []) as Array<{ metric: string; operator: string; amount: number | null; unit: string }>;
        return <div className="grid gap-3">{rows.map((row, index) =>
          <div key={index} className="grid gap-2 rounded-lg border border-slate-200 p-3">
            <div className="grid grid-cols-2 gap-2">{choice(`제한 ${index + 1} 항목`, row.metric, { AGE: '연령', HEIGHT: '신장', WEIGHT: '체중' }, metric => patch(field.key, rows.map((r, i) => i === index ? { ...r, metric, unit: ({ AGE: 'YEAR', HEIGHT: 'CM', WEIGHT: 'KG' } as Record<string, string>)[metric] } : r)))}{choice(`제한 ${index + 1} 비교`, row.operator, { MIN: '이상', MAX: '이하' }, operator => patch(field.key, rows.map((r, i) => i === index ? { ...r, operator } : r)))}</div>
            <div className="flex items-center gap-2">
              <input aria-label={`제한 ${index + 1} 수치`} className={control} type="number" min={0} step="any" value={row.amount ?? ''} onChange={e => patch(field.key, rows.map((r, i) => i === index ? { ...r, amount: e.target.value === '' ? null : Number(e.target.value) } : r))} />
              <span className="shrink-0 text-sm">{({ YEAR: '세', CM: 'cm', KG: 'kg' } as Record<string, string>)[row.unit]}</span>
            </div>
            <DatasetButton onClick={() => patch(field.key, rows.filter((_, i) => i !== index))}>제한 {index + 1} 삭제</DatasetButton>
          </div>)}<DatasetButton disabled={rows.length >= 6} onClick={() => patch(field.key, [...rows, { metric: 'AGE', operator: 'MIN', amount: null, unit: 'YEAR' }])}>+ 참여 제한 추가</DatasetButton>
        </div>;
      }
      case 'resources': {
        const rows = (Array.isArray(value) ? value : []) as Array<{ kind: string; quantity: unknown }>;
        return <div className="grid gap-3">{rows.map((row, index) =>
          <div key={index} className="grid gap-2 rounded-lg border border-slate-200 p-3">{choice(`필요 자원 ${index + 1}`, row.kind, { GUIDE: '가이드', DRIVER: '기사', INSTRUCTOR: '진행 인력', VEHICLE: '차량', ATV: 'ATV', HELMET: '헬멧', HORSE: '말', CAMEL: '낙타', BOAT: '보트' }, kind => patch(field.key, rows.map((r, i) => i === index ? { ...r, kind } : r)))}{quantity({ ...field, units: { COUNT: ['GUIDE', 'DRIVER', 'INSTRUCTOR'].includes(row.kind) ? '명' : row.kind === 'VEHICLE' || row.kind === 'ATV' ? '대' : row.kind === 'HORSE' || row.kind === 'CAMEL' ? '마리' : row.kind === 'BOAT' ? '척' : '개' }, integer: true, rules: { PARTICIPANT_COUNT: '해당 배치 참여 인원' } }, row.quantity, quantity => patch(field.key, rows.map((r, i) => i === index ? { ...r, quantity } : r)), `자원 ${index + 1} 수량`)}<DatasetButton onClick={() => patch(field.key, rows.filter((_, i) => i !== index))}>자원 {index + 1} 삭제</DatasetButton>
          </div>)}<DatasetButton disabled={rows.length >= 9} onClick={() => patch(field.key, [...rows, { kind: 'GUIDE', quantity: { mode: 'DEFERRED' } }])}>+ 필요 자원 추가</DatasetButton>
        </div>;
      }
    }
  }
  const advanced=new Set(['countryRule','regionCondition','parentDestination','timezoneRule']);
  const render=(field:ElementField)=><div className={'grid min-w-0 content-start gap-2 '+(['multi','limits','resources'].includes(field.kind)?'sm:col-span-2':'')} key={field.key}>
    <span className="text-sm font-medium text-slate-600">{field.label}</span>{input(field)}
    {field.hint&&<p className="text-xs leading-5 text-slate-500">{field.hint}</p>}
    {issues.filter(issue=>issue.key===field.key).map(issue=><p key={issue.message} role="alert" className="text-xs text-rose-700">{issue.message}</p>)}
  </div>;
  return <div className="grid min-w-0 gap-5 sm:grid-cols-2">
    {query.error&&<p role="alert" className="text-sm text-rose-700 sm:col-span-2">숙소·경로 기준정보를 조회하지 못했습니다.<DatasetButton onClick={()=>void query.refetch()}>다시 조회</DatasetButton></p>}
    {definitions.filter(field=>!advanced.has(field.key)).map(render)}
    {definitions.some(field=>advanced.has(field.key))&&<details className="border-t border-slate-100 pt-3 sm:col-span-2"><summary className="cursor-pointer py-2 text-sm font-medium text-slate-600">국가 · 권역 · 시간대 조건</summary><div className="mt-4 grid gap-5 sm:grid-cols-2">{definitions.filter(field=>advanced.has(field.key)).map(render)}</div></details>}
  </div>;

}
export function hasSpecificElementFields(type: string, action: string, fields: ElementFields) { return applicableElementFields(type, action, fields).some(field => field.section === 'specific'); }
export function changedElementFieldLabels(before: ElementFields, after: ElementFields) { return Object.keys(before).filter(key => !(key in after)).map(key => ELEMENT_FIELDS.find(field => field.key === key)?.label ?? key); }
