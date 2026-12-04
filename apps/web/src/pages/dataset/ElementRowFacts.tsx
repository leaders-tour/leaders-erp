import {Link} from 'react-router-dom';
import {placementDisplayValue} from '../../features/dataset/placement-display';
import {useCatalogPinnedVersion, type CatalogPinnedNode} from '../../features/dataset/catalog-pinned-hooks';
import {elementOverview, type ElementUsageRow} from '../../features/dataset/element-list';
import type {ElementWorkspaceRow} from '../../features/dataset/element-workspace';
import {DatasetButton} from '../../features/dataset/ui';
import {CatalogRowDetail, DetailFacts} from './CatalogRowDetail';

const labels: Record<string, string> = {NAME:'이름', CUSTOMER_TEXT:'고객 안내', DURATION:'소요시간', COST:'원가', START_TIME:'시작 시각', PARTICIPANTS:'참여자', RESOURCES:'자원'};
function nodeValue(node: CatalogPinnedNode, key: string, fallback: string) {
  const field = node.fields.find(f => f.fieldKey === key);
  return field ? placementDisplayValue(field) : fallback;
}
function duration(content: Record<string, unknown>) {
  return content.elementDefinition ? elementOverview(content as ElementWorkspaceRow['content']).label('duration').text : String(content.durationText || '미정');
}

export function SetMemberFacts({row}: {row: ElementWorkspaceRow}) {
  const query = useCatalogPinnedVersion(row.currentVersionNumber ? {kind:'ELEMENT', entityId:row.id, number:row.currentVersionNumber} : null);
  const tree = query.data?.catalogPinnedVersion;
  if (!row.currentVersionNumber) return <p>구성 버전 미기록</p>;
  if (query.error) return <p role="alert">구성을 불러오지 못했습니다. <DatasetButton onClick={() => void query.refetch()}>다시 조회</DatasetButton></p>;
  if (!tree) return <p role="status">구성 조회 중…</p>;
  const members = tree.nodes.filter(n => n.placementPath.length === 1);
  return <section><h3>세트 구성 <small>{members.length}개</small></h3>
    {members.length ? <ol className="catalog-members">{members.map(n => <li key={n.nodeKey}>
      <span>{nodeValue(n,'NAME',String(n.content.name))}</span>
      <small>v{n.versionNumber} · {nodeValue(n,'DURATION',duration(n.content))}</small>
    </li>)}</ol> : <p>{tree.issues.some(i => i.code === 'UNPINNED_COMPOSITION') ? '하위 활동의 버전 미기록' : '등록된 활동 없음'}</p>}
  </section>;
}

export function UsageDetail({use, onEdit, onClose}: {use: ElementUsageRow; onEdit: (id:string) => void; onClose: () => void}) {
  const query = useCatalogPinnedVersion({kind:use.ownerKind, entityId:use.ownerId, number:use.ownerVersion});
  const node = query.data?.catalogPinnedVersion.nodes.find(n => n.kind === 'ELEMENT' && n.placementPath.length === use.path.length && n.placementPath.every((id,i) => id === use.path[i]));
  return <CatalogRowDetail title={node ? nodeValue(node,'NAME',String(node.content.name)) : use.content.name}
    meta="배치 상세" editLabel="원본 편집" actionDisabled={!node || !!query.error} onAction={()=>{if(node) onEdit(node.entityId);}} onClose={onClose}>
    {query.error ? <p role="alert">배치값을 불러오지 못했습니다. <DatasetButton onClick={() => void query.refetch()}>다시 조회</DatasetButton></p> :
      query.loading ? <p role="status">배치값 조회 중…</p> : node ? <UsageFacts use={use} node={node}/> : <p role="status">이 일정 버전에서 해당 배치를 찾을 수 없습니다.</p>}
  </CatalogRowDetail>;
}

function UsageFacts({use, node}: {use: ElementUsageRow; node: CatalogPinnedNode}) {
  const defaults: Array<[string,string]> = [['NAME',String(node.content.name)],['DURATION',duration(node.content)],['CUSTOMER_TEXT',String(node.content.customerText || '문구 없음')]];
  const keys = [...new Set([...defaults.map(([key]) => key), ...node.fields.map(f => f.fieldKey)])];
  return <>
    <div className="catalog-detail-location"><strong>{use.ownerName} · v{use.ownerVersion}</strong><p>{use.pathLabels.join(' → ')}</p></div>
    <section><h3>이 배치에 쓰인 값</h3><DetailFacts items={keys.map(key => {
      const field = node.fields.find(f => f.fieldKey === key);
      const origin = field?.origin === 'OVERRIDE' ? '개별값' : field?.origin === 'ADOPTED' ? '채택값' : field ? '미정' : '참조 원본';
      return [labels[key] ?? key, <>{field ? placementDisplayValue(field) : defaults.find(([k]) => k === key)?.[1]} <small>{origin}</small></>];
    })}/></section>
    <p className="catalog-version-note">사용 v{node.versionNumber} · 최신 {node.entityId===use.elementId && use.latestVersion ? 'v'+use.latestVersion : '미확인'}</p>
    <Link className="journey-text-button" to={'/dataset/versions?'+new URLSearchParams({kind:use.parentKind,id:use.parentId,version:String(use.parentVersion)})}>상위 원본의 저장된 구성 보기</Link>
  </>;
}
