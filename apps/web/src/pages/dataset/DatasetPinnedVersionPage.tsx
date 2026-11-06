import {gql,useQuery} from '@apollo/client';
import {Link,useNavigate} from 'react-router-dom';
import {UsageLink} from '../../features/dataset/UsageLink';
import type {CatalogPinnedVersion} from '../../features/dataset/catalog-pinned-hooks';
import { useState,useRef,useEffect, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useCatalogPinnedVersion, type CatalogPinnedField } from '../../features/dataset/catalog-pinned-hooks';
import type { CatalogSourceKind } from '../../features/dataset/catalog-version-hooks';
import { DatasetButton, DatasetCard, DatasetPageHeader, DatasetPageShell, datasetControlClass } from '../../features/dataset/ui';

const kinds: Array<{ value: CatalogSourceKind; label: string }> = [
  { value: 'REGION', label: '지역' }, { value: 'PLACE', label: '장소' }, { value: 'ROUTE', label: '경로' },
  { value: 'ELEMENT', label: '요소' }, { value: 'BLOCK', label: '블록' }, { value: 'JOURNEY', label: '여정' },
];
const fieldLabels: Record<string, string> = { NAME: '이름', CUSTOMER_TEXT: '고객 문구', DURATION: '시간 설명', COST: '비용 설명',
  START_TIME: '시작 시각 (자정 기준 분)', PARTICIPANTS: '참여자 정의', RESOURCES: '자원 정의' };
const kindLabel = (value: string) => kinds.find(item => item.value === value)?.label ?? value;
function target(kind: string, entityId: string, number: string) {
  const parsed = Number(number);
  return kinds.some(item => item.value === kind) && entityId.trim() && Number.isSafeInteger(parsed) && parsed > 0 && parsed <= 2147483647
    ? { kind: kind as CatalogSourceKind, entityId: entityId.trim(), number: parsed } : null;
}
function fieldValue(field: CatalogPinnedField): string {
  if (field.state === 'UNRESOLVED') return '미정';
  if (field.value === null) return '명시적 비움 (null)';
  if (field.value === '') return '빈 문자열';
  return typeof field.value === 'string' ? field.value : JSON.stringify(field.value);
}
export function DatasetPinnedVersionPage(): JSX.Element {
  const [params] = useSearchParams();
  // Browser navigation changes the lookup scope and resets only that scope's drafts.
  return <DatasetPinnedVersionContent key={params.toString()} />;
}
function DatasetPinnedVersionContent(): JSX.Element {
  const [params, setParams] = useSearchParams();const navigate=useNavigate();
  const [kind, setKind] = useState(params.get('kind') ?? 'ELEMENT');
  const [entityId, setEntityId] = useState(params.get('id') ?? '');
  const [number, setNumber] = useState(params.get('version') ?? '1');
  const [selected, setSelected] = useState(() => target(params.get('kind') ?? 'ELEMENT', params.get('id') ?? '', params.get('version') ?? '1'));
  const [validation, setValidation] = useState<string | null>(null);
  const useId=params.get('useId');
  const pinned = useCatalogPinnedVersion(useId?null:selected);
  const useQueryResult=useQuery<{catalogRootUse:{revision:{number:number;snapshot:{tree:CatalogPinnedVersion}}}}>(gql`query UsagePinnedUse($id:ID!,$number:Int){catalogRootUse(id:$id,number:$number)}`,{variables:{id:useId,number:Number(params.get('revision'))||undefined},skip:!useId,fetchPolicy:'network-only'});
  const query=useId?useQueryResult:pinned;
  const result=useId?useQueryResult.data?.catalogRootUse.revision.snapshot.tree:pinned.data?.catalogPinnedVersion;
  const focusRef=useRef<HTMLHeadingElement>(null);useEffect(()=>{if(result&&params.get('focus'))focusRef.current?.scrollIntoView({block:'center'});},[result,params]);
  function submit(event: FormEvent) {
    event.preventDefault();
    const next = target(kind, entityId, number);
    if (!next) { setValidation('종류·원본 ID·양의 정수 버전을 확인해주세요.'); return; }
    setValidation(null);
    if (selected?.kind === next.kind && selected.entityId === next.entityId && selected.number === next.number) {
      // Identical variables do not automatically refetch after a transient query failure.
      void query.refetch().catch(() => undefined);
      return;
    }
    setSelected(next);
    setParams({ kind: next.kind, id: next.entityId, version: String(next.number) });
  }
  return (
    <DatasetPageShell>
      <DatasetPageHeader breadcrumb="일정 데이터 관리 / 저장 버전 조회" title="저장 버전 조회"
        description="지정한 버전과 당시 고정한 하위 내용을 확인합니다. 요금·시간 설명은 검증된 계산 결과와 구분해주세요." />
      <DatasetCard className="mt-4 p-4">
        {!useId&&selected&&<UsageLink kind={selected.kind} id={selected.entityId}/>}
        <Link className="inline-flex min-h-11 items-center px-3 text-sm text-violet-700 underline" to="#" onClick={e=>{e.preventDefault();navigate(-1);}}>이전 화면으로</Link>
        {useId?<p className="text-sm">별도 사용본 {useId} · 개정 {params.get('revision')} · 읽기 전용</p>:<form onSubmit={submit} className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm">종류<select className={datasetControlClass} value={kind} onChange={event => setKind(event.target.value)}>
            {kinds.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select></label>
          <label className="grid gap-1 text-sm">원본 ID<input className={datasetControlClass} value={entityId} onChange={event => setEntityId(event.target.value)} /></label>
          <label className="grid gap-1 text-sm">버전<input className={datasetControlClass} inputMode="numeric" value={number} onChange={event => setNumber(event.target.value)} /></label>
          <DatasetButton type="submit" disabled={query.loading}>저장 버전 조회</DatasetButton>
        </form>}
        {validation ? <p role="alert" className="mt-2 text-sm text-red-600">{validation}</p> : null}
      </DatasetCard>
      {query.loading ? <p role="status" className="mt-4">저장된 버전을 조회 중입니다.</p> : query.error ? (
        <p role="alert" className="mt-4 text-red-600">저장 버전을 조회하지 못했습니다. 원본 ID와 버전을 확인해주세요.</p>
      ) : result ? (
        <section className="mt-4 grid gap-3" aria-label="고정 버전 구성">
          <p className="text-sm">조회 기준: {kindLabel(result.kind)} · {result.entityId} · 버전 {result.versionNumber}</p>
          {result.issues.length ? <DatasetCard className="p-3 text-sm text-amber-800">
            <p>미고정 참조·미정 항목 {result.issues.length}개</p>
            <ul className="mt-2 list-disc pl-5">{result.issues.map((issue, index) => <li key={`${issue.code}-${index}`}>
              {issue.placementPath.length ? `${issue.placementPath.length}단계 · ` : ''}{issue.fieldPath ? `${issue.fieldPath}: ` : ''}{issue.message}
            </li>)}</ul>
          </DatasetCard> : null}
          {result.nodes.map(node => <DatasetCard key={node.nodeKey} className={"p-4 "+(JSON.stringify(node.placementPath)===params.get('focus')?'ring-2 ring-violet-400':'')} >
            <h2 ref={JSON.stringify(node.placementPath)===params.get('focus')?focusRef:undefined} className="font-semibold">{node.placementPath.length ? `${node.placementPath.length}단계 · ` : '기준 원본 · '}
              {typeof node.content.name === 'string' ? node.content.name : node.entityId} · 버전 {node.versionNumber}</h2>
            <p className="mt-1 text-xs text-slate-500">{kindLabel(node.kind)}{node.placementId || node.kind === 'BLOCK' || node.kind === 'JOURNEY' ? ` · 상대 ${node.absoluteDayOffset + 1}일차 · ${node.dayCount}일 범위` : ''}</p>
            {node.fromNodeKey && node.toNodeKey ? <p className="mt-1 text-sm">같은 부모에 속한 연결 이동</p> : null}
            <ul className="mt-2 grid gap-1 text-sm">{node.fields.map(field => <li key={field.fieldKey}>
              {fieldLabels[field.fieldKey] ?? field.fieldKey}: <span>{fieldValue(field)}</span> · {field.origin === 'OVERRIDE' ? '개별값' : field.origin === 'ADOPTED' ? '채택값' : '미정 참조'}
              {field.adoptedVersionNumber !== null ? ` · 근거 버전 ${field.adoptedVersionNumber}` : ''}
            </li>)}</ul>
            <details className="mt-2 text-xs text-slate-500"><summary>저장 내용과 배치 경로</summary>
              <p className="mt-1 break-all">{node.placementPath.length ? node.placementPath.join(' / ') : '기준 원본'}</p>
              <pre className="mt-2 whitespace-pre-wrap break-all">{JSON.stringify(node.content, null, 2)}</pre>
            </details>
          </DatasetCard>)}
        </section>
      ) : <p className="mt-4 text-sm text-slate-500">기록된 원본 ID와 버전을 입력해주세요. 조회는 저장 내용을 바꾸지 않습니다.</p>}
    </DatasetPageShell>
  );
}
