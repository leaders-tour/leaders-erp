import {useState} from 'react';
import {DatasetButton, DatasetHeaderActions} from '../../apps/web/src/features/dataset/ui';
import {JourneyIcon} from '../../apps/web/src/pages/dataset/JourneyIcon';

export function VisitActions() {
  const [page, selectPage] = useState('방문 장소 확인');
  const [drawer, showDrawer] = useState(false);
  return <div className="telemetry-operator">
    <DatasetHeaderActions className="op-header-actions" label="방문·이동 기록 화면">
      {['방문 장소 확인', '판정 기준', '이동 기록'].map(label =>
        <button key={label} className="op-button" aria-current={page === label ? 'page' : undefined} onClick={() => selectPage(label)}>{label}</button>)}
      <button className="op-icon-button" aria-label="연동 상태와 추가 도구" onClick={() => showDrawer(true)}>⋯</button>
    </DatasetHeaderActions>
    {drawer && <div className="op-drawer-backdrop" onClick={() => showDrawer(false)}>
      <section className="op-drawer" role="dialog" aria-label="연동 상태" aria-modal="true" onClick={event => event.stopPropagation()} onKeyDown={event => {if (event.key === 'Escape') showDrawer(false)}}>
        <header><h2>연동 상태 · 처리 결과</h2><button autoFocus className="op-icon-button" aria-label="상세 닫기" onClick={() => showDrawer(false)}>×</button></header>
        <p className="op-note">원천 수집·장소 판정·파생 구간 처리는 별도 단계입니다. 실패한 작업만 다시 확인할 수 있습니다.</p>
      </section>
    </div>}
  </div>;
}

export function JourneyActions() {
  const [action, setAction] = useState('');
  const [visible, setVisible] = useState(true);
  return <div className="journey-list-workspace">
    {visible ? <div className="journey-detail-actions">
      <DatasetButton variant="primary" onClick={() => setAction('여정 편집')}><JourneyIcon name="edit"/>여정 편집</DatasetButton>
      <details className="journey-more">
        <summary aria-label="여정 더 보기" title="여정 더 보기"><JourneyIcon name="more"/></summary>
        <div data-dataset-more-menu>{['기본정보 수정', '복제', '사용한 일정 관리'].map(label => <DatasetButton key={label} onClick={event => {
          event.currentTarget.closest('details').open = false;
          setAction(label);
        }}>{label}</DatasetButton>)}</div>
      </details>
      <button className="journey-icon-button" aria-label="여정 상세 닫기" onClick={() => {setVisible(false);setAction('')}}><JourneyIcon name="close"/></button>
    </div> : <DatasetButton onClick={() => setVisible(true)}>여정 상세 열기</DatasetButton>}
    {action && <small role="status">선택한 작업 · {action}</small>}
  </div>;
}
