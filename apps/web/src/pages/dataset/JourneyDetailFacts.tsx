import { useState } from 'react';
import type { JourneyWorkspaceRow } from '../../features/dataset/journey-workspace';
import { DatasetReviewTable, DatasetButton } from '../../features/dataset/ui';
import { UsageLink } from '../../features/dataset/UsageLink';
import { JourneyIcon } from './JourneyIcon';

function amount(value: number | null, unit: string) {
  return value === null ? '계산 대기' : [value.toLocaleString('ko-KR'), unit].filter(Boolean).join(' ');
}

export function JourneyBasics({ row, onEdit }: { row: JourneyWorkspaceRow; onEdit: () => void }) {
  return <section className="jf-panel" aria-label="여정 기본정보">
    <header><h3>여행 개요</h3><DatasetButton disabled={!row.version} onClick={onEdit}><JourneyIcon name="edit"/>기본정보 수정</DatasetButton></header>
    <dl className="jf-facts">
      <div><dt>여행 기간</dt><dd>{row.nightCount}박 {row.dayCount}일</dd></div>
      <div><dt>일정 배치 기간</dt><dd>{row.totalDays}일</dd></div>
      <div><dt>국가</dt><dd>{row.countries.join(', ') || '연결된 국가 없음'}</dd></div>
      <div><dt>권역</dt><dd>{row.regions.map(r => r.name).join(', ') || '연결된 권역 없음'}</dd></div>
      <div><dt>이동 시간</dt><dd>{amount(row.movement, '분')}</dd></div>
      <div><dt>이동 거리</dt><dd>미확인</dd></div>
    </dl>
    <details className="jf-disclosure"><summary>블록별 원가 내역 <small>{row.blocks.length}개 블록</small></summary>
      {row.blocks.length === 0 && <p>등록된 블록이 없습니다.</p>}
      {row.blocks.map(b => {
        const node = row.nodes.find(n => n.placementPath.length === 1 && n.placementPath[0] === b.path[0]);
        return <details key={b.path[0]} className="jf-cost"><summary>{b.offset + 1}일차 · {String(node?.content.name ?? '이름 미확인')} <small>v{b.version}</small></summary>
          {!b.report ? <p>원가 계산 대기</p> : !b.report.costs.length ? <p>등록된 원가 항목이 없습니다.</p> :
            b.report.costs.map(c => <div key={c.key}><b>{c.name}</b> · {amount(c.amount, c.unit ?? '')} · {c.counted ? '합산' : '합산 제외'}<small>{c.message}</small></div>)}
        </details>;
      })}
    </details>
  </section>;
}

export function JourneyVersions({ row }: { row: JourneyWorkspaceRow }) {
  const nodes = row.nodes.filter(n => n.placementPath.length);
  const differences = nodes.filter(n => n.versionNumber !== n.latestVersion);
  const [changesOnly, setChangesOnly] = useState(differences.length > 0);
  const shown = changesOnly ? differences : nodes;
  return <section className="jf-panel" aria-label="구성 버전 비교">
    <header><h3>블록·활동 원본 버전 비교</h3><small>저장된 여정 v{row.version ?? '미기록'}</small></header>
    <div className="jf-switch" aria-label="비교할 항목">
      <button aria-pressed={changesOnly} onClick={() => setChangesOnly(true)}>버전 차이 {differences.length}</button>
      <button aria-pressed={!changesOnly} onClick={() => setChangesOnly(false)}>전체 {nodes.length}</button>
    </div>
    {shown.length ? <div className="jf-table"><DatasetReviewTable aria-label="여정과 원본의 버전"><thead><tr><th scope="col"><span>일정 항목</span></th><th scope="col"><span>여정이 참조한 버전</span></th><th scope="col"><span>원본의 최신 버전</span></th></tr></thead>
      <tbody>{shown.map(n => <tr key={n.nodeKey}>
        <th scope="row"><strong>{String(n.content.name ?? '이름 미확인')}</strong>
          <small>{n.absoluteDayOffset + 1}일차 · {n.kind === 'BLOCK' ? '블록' : n.content.composition === 'SET' ? '세트' : '활동'}</small>
          <details className="jf-table-id"><summary>원본 ID</summary>{n.entityId}</details>
        </th><td>v{n.versionNumber}</td><td><span className={n.versionNumber !== n.latestVersion ? 'jf-changed' : ''}>v{n.latestVersion}</span></td>
      </tr>)}</tbody></DatasetReviewTable></div> : <p className="jf-empty">{nodes.length ? '모든 항목이 최신 원본과 같은 버전입니다.' : '비교할 블록이나 활동이 없습니다.'}</p>}
  </section>;
}

export function JourneyUsage({ row, onUses }: { row: JourneyWorkspaceRow; onUses: () => void }) {
  return <section className="jf-panel" aria-label="템플릿 사용 현황">
    <header><h3>이 템플릿으로 만든 일정</h3><strong>{row.uses}건</strong></header>
    <p>{row.uses ? '실제 날짜와 참여자를 지정한 사용본을 확인하세요.' : '아직 별도로 저장한 일정이 없습니다.'}</p>
    <div><DatasetButton variant="primary" disabled={!row.version} onClick={onUses}>{row.uses ? '사용본 관리' : '첫 사용본 준비'}<JourneyIcon name="right"/></DatasetButton></div>
    <details className="jf-disclosure"><summary>집계 기준</summary><p>별도로 저장한 사용본만 셉니다. 견적·계약·실제 출발 기록은 연결되지 않았습니다.</p></details>
    <div className="jf-links"><UsageLink kind="JOURNEY" id={row.id}/></div>
  </section>;
}
