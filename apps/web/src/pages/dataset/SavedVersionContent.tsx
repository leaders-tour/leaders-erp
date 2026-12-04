import {placementDisplayValue} from '../../features/dataset/placement-display';
import {usageDisplayValue} from '../../features/dataset/usage-display';
import {gql,useQuery} from '@apollo/client';
import {useEffect,useRef} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {catalogElementDefinitionSchema,ELEMENT_ACTION_TYPES,ELEMENT_FIELDS,setSourceMinutes} from '@tour/validation';
import {useCatalogPinnedVersion,type CatalogPinnedField,type CatalogPinnedNode,type CatalogPinnedVersion} from '../../features/dataset/catalog-pinned-hooks';
import type {CatalogSourceKind} from '../../features/dataset/catalog-version-hooks';
import {DatasetButton,DatasetPageHeader,DatasetSection} from '../../features/dataset/ui';
import {JourneyIcon} from './JourneyIcon';

const kinds: Array<{ value: CatalogSourceKind; label: string }> = [
  { value: 'REGION', label: '지역' }, { value: 'PLACE', label: '장소' }, { value: 'ROUTE', label: '경로' },
  { value: 'ELEMENT', label: '일정요소' }, { value: 'BLOCK', label: '블록' }, { value: 'JOURNEY', label: '여정' },
];
const fieldLabels: Record<string, string> = { NAME: '이름', CUSTOMER_TEXT: '고객 안내', DURATION: '소요시간', COST: '비용 설명',
  START_TIME: '시작 시각', PARTICIPANTS: '참여자 정의', RESOURCES: '자원 정의' };
const kindLabel = (value: string) => kinds.find(item => item.value === value)?.label ?? value;
function placementSource(field: CatalogPinnedField, node: CatalogPinnedNode): string {
  if (field.origin === 'UNRESOLVED') return '참조값 미확인';
  if (field.origin === 'ADOPTED') return field.adoptedVersionNumber == null
    ? '원본에서 가져옴' : `원본 v${field.adoptedVersionNumber}에서 가져옴`;
  const source = '이 배치에서 설정';
  if (field.fieldKey === 'CUSTOMER_TEXT' && typeof node.content.customerText === 'string' && node.content.customerText) {
    return `${source} · 원본 문구 “${node.content.customerText}”`;
  }
  if (field.fieldKey === 'DURATION') {
    const minutes = setSourceMinutes({path: node.placementPath, content: node.content});
    if (minutes !== null) return `${source} · 원본 ${minutes}분`;
  }
  return field.adoptedVersionNumber == null ? source : `${source} · 참조 버전 ${field.adoptedVersionNumber}`;
}
const useSnapshot = gql`query UsagePinnedUse($id:ID!,$number:Int){catalogRootUse(id:$id,number:$number)}`;
const subtleLink = 'inline-flex min-h-9 shrink-0 items-center gap-1 rounded px-1 text-xs font-medium text-slate-600 hover:text-violet-700 focus-visible:outline-violet-600';
const rowClass = 'grid min-w-0 gap-1 border-t border-slate-100 py-3 text-sm sm:grid-cols-[8rem_minmax(0,1fr)] sm:gap-4';

function repeatedPlacementLabels(nodes: CatalogPinnedNode[]) {
  const placementsByActivity = new Map<string, string[]>();
  for (const node of nodes) {
    if (node.kind !== 'ELEMENT' || !node.placementPath.length) continue;
    const placements = placementsByActivity.get(node.entityId);
    if (placements) placements.push(node.nodeKey);
    else placementsByActivity.set(node.entityId, [node.nodeKey]);
  }

  const labels = new Map<string, string>();
  const ordinals = ['첫', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
  for (const placements of placementsByActivity.values()) {
    if (placements.length < 2) continue;
    placements.forEach((key, index) => {
      labels.set(key, ordinals[index] ? `${ordinals[index]} 번째 배치` : `${index + 1}번째 배치`);
    });
  }
  return labels;
}

function savedRows(node: CatalogPinnedNode) {
  const c = node.content;
  const rows: [string, unknown][] = [['이름', c.name]];
  if (node.kind === 'ELEMENT') {
    const definition = catalogElementDefinitionSchema.safeParse(c.elementDefinition);
    if (definition.success) {
      const {type, action, note} = definition.data;
      const category = ELEMENT_ACTION_TYPES[type];
      const actionLabel = Object.entries(category.actions).find(([key]) => key === action)?.[1];
      rows.push(['활동 유형', [category.label, actionLabel].filter(Boolean).join(' · ')], ['고객 안내', c.customerText], ['직원 메모', note]);
      const fields = definition.data.fields ?? {};
      for (const field of ELEMENT_FIELDS) {
        if (!Object.hasOwn(fields,field.key)) continue;
        const rendered = usageDisplayValue('elementDefinition.fields.'+field.key,{present:true,value:fields[field.key]});
        rows.push([field.label,rendered]);
      }
    } else rows.push(['고객 안내', c.customerText]);
  } else rows.push(['고객 안내', c.customerText]);
  rows.push(['시간 설명', c.durationText], ['비용 설명', c.costRuleText], ['국가', c.country], ['설명', c.description]);
  return rows.filter((entry): entry is [string, string] => typeof entry[1] === 'string' && !!entry[1].trim());
}

export function SavedVersionContent({selected}: {selected?:{kind:CatalogSourceKind;entityId:string;number:number}}) {
  const [params] = useSearchParams();
  const useId = params.get('useId');
  const revision = params.get('revision');
  const validRevision = !revision || (Number.isSafeInteger(Number(revision)) && Number(revision)>0);
  const pinned = useCatalogPinnedVersion(selected ?? null);
  const savedUse = useQuery<{catalogRootUse:{revision:{number:number;snapshot:{tree:CatalogPinnedVersion}}}|null}>(useSnapshot,{
    variables:{id:useId,number:revision ? Number(revision) : undefined},skip:!useId || !validRevision,fetchPolicy:'network-only',
  });
  const query = useId ? savedUse : pinned;
  const saved = savedUse.data?.catalogRootUse?.revision;
  const result = useId ? saved?.snapshot.tree : pinned.data?.catalogPinnedVersion;
  const root = result?.nodes.find(node=>!node.placementPath.length);
  const placementLabels = repeatedPlacementLabels(result?.nodes ?? []);
  const raw = params.get('raw');
  const rawNode = raw ? result?.nodes.find(node=>node.nodeKey===raw) : undefined;
  const focus = params.get('focus');
  const focusRef = useRef<HTMLSpanElement>(null);
  useEffect(()=>{if (result && focus && !raw) focusRef.current?.scrollIntoView({block:'center'});},[result,focus,raw]);
  const detailParams = new URLSearchParams(params);
  detailParams.delete('raw');
  detailParams.set('view','snapshot');
  return <div className="grid min-w-0 gap-3">
    {useId && <DatasetPageHeader breadcrumb="일정 데이터 관리 / 변경 이력" title={String(root?.content.name ?? '사용본')} description={'사용본 개정 '+(saved?.number??revision??'조회 중')+' · 저장 당시 전체'}/>}
    {!validRevision ? <p role="alert">사용본 개정 번호를 확인해주세요.</p> : query.loading ? <p role="status">저장된 버전을 불러오는 중입니다.</p> : query.error ?
      <div role="alert">저장 버전을 조회하지 못했습니다. <DatasetButton onClick={()=>void query.refetch().catch(()=>undefined)}>다시 조회</DatasetButton></div> :
      raw ? <DatasetSection title="원본 데이터" description={rawNode ? String(rawNode.content.name ?? rawNode.entityId)+' · v'+rawNode.versionNumber : undefined}
        actions={<Link className={subtleLink} to={`?${detailParams}`}>저장 내용으로</Link>}>
        {rawNode ? <pre className="max-h-[65vh] overflow-auto whitespace-pre-wrap break-all text-xs">{JSON.stringify(rawNode.content,null,2)}</pre> : <p role="alert">이 버전에서 해당 항목을 찾을 수 없습니다.</p>}
      </DatasetSection> :
        result ? <section aria-label="저장된 버전 내용" className="grid min-w-0 gap-3">
          {result.issues.length > 0 && <aside className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900">
            <h2 className="font-semibold">연결 또는 값 확인 필요 · {result.issues.length}건</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5">{result.issues.map((issue, index) => <li key={index}>
              {issue.placementPath.length > 0 && `${issue.placementPath.length}단계 · `}{issue.fieldPath && `${issue.fieldPath}: `}{issue.message}
            </li>)}</ul>
          </aside>}
          {result.nodes.map(node => {
            const isRoot = node.placementPath.length === 0;
            const focused = JSON.stringify(node.placementPath) === params.get('focus');
            const rows = savedRows(node);
            const placementLabel = placementLabels.get(node.nodeKey);
            const meta = [
              !isRoot && `${node.placementPath.length}단계 · ${kindLabel(node.kind)} · 버전 ${node.versionNumber}`,
              (node.placementId || node.kind === 'BLOCK' || node.kind === 'JOURNEY') && `시작 ${node.absoluteDayOffset + 1}일차 · ${node.dayCount}일 범위`,
              node.fromNodeKey && node.toNodeKey && '같은 구성 안에서 연결하는 이동',
            ].filter(Boolean).join(' · ');
            const rawParams = new URLSearchParams(detailParams);
            rawParams.set('raw', node.nodeKey);
            return <DatasetSection compact key={node.nodeKey} className={focused ? 'ring-2 ring-violet-400' : ''}
              title={<span className="inline-flex flex-wrap items-center gap-2" data-focused-placement={focused || undefined} ref={focused ? focusRef : undefined}>
                {isRoot ? (useId ? '저장된 기본정보' : `버전 ${result.versionNumber} · 기본정보`) : String(node.content.name ?? node.entityId)}
                {placementLabel && <span className="whitespace-nowrap rounded-md bg-violet-50 px-2 py-1 text-xs font-medium text-violet-700">{placementLabel}</span>}
              </span>}
              description={meta} actions={<Link className={subtleLink} to={`?${rawParams}`}>원본 데이터 보기<JourneyIcon name="right"/></Link>}>
              {rows.length > 0 && <dl>{rows.map(([label,value]) => <div key={label} className={rowClass}>
                <dt className="text-slate-600">{label}</dt><dd className="whitespace-pre-wrap break-words font-medium text-slate-900">{value}</dd>
              </div>)}</dl>}
              {node.fields.length > 0 && <div><h3 className="mb-2 text-sm font-semibold">이번 배치의 설정</h3>
                <dl>{node.fields.map(field => <div key={field.fieldKey} className={rowClass}>
                  <dt className="text-slate-600">{fieldLabels[field.fieldKey] ?? field.fieldKey}</dt>
                  <dd className="grid min-w-0 gap-1"><span className="whitespace-pre-wrap break-words font-medium">{placementDisplayValue(field)}</span>
                    <span className="text-xs text-slate-500">{placementSource(field, node)}</span>
                  </dd>
                </div>)}</dl>
              </div>}
              {!rows.length && !node.fields.length && <p className="text-sm text-slate-600">세부 항목은 원본 데이터에서 확인할 수 있습니다.</p>}
            </DatasetSection>;
          })}
        </section> : <p role="status">조회할 저장 내용이 없습니다.</p>}

    {focus && result && !raw && !result.nodes.some(n=>JSON.stringify(n.placementPath)===focus) && <p role="status">이 버전에서 요청한 배치를 찾을 수 없습니다.</p>}
  </div>;
}
