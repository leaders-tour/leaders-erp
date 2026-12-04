import { DatasetHeaderActions } from '../../features/dataset/ui';
import { Link } from 'react-router-dom';
import type { ElementWorkspaceRow } from '../../features/dataset/element-workspace';
import { UsageLink } from '../../features/dataset/UsageLink';

interface Props {
  source: ElementWorkspaceRow | null;
  title: string;
  version: number | null;
  display?: boolean;
  busy: boolean;
  metricsHref: string;
  backLabel: string;
  onBack: () => void;
  onSwitch?: () => void;
}

export function SetEditorHeader({ source, title, version, display = false, busy, metricsHref, backLabel, onBack, onSwitch }: Props) {
  return <header className="set-editor-heading">
    <div className="source-toolbar">
      <button data-page-back type="button" disabled={busy} onClick={onBack}>← {backLabel}</button>
      {source && <DatasetHeaderActions label="세트 자료 조회">
        <Link to={metricsHref}>실측·지표</Link>
        <UsageLink kind="ELEMENT" id={source.id}/>
      </DatasetHeaderActions>}
    </div>
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <h1 className="min-w-0 break-words text-2xl font-semibold">{title}</h1>
      {source && <span className="element-source-status">{source.usageStatus === 'ACTIVE' ? '사용 중' : '사용 중지'} · {source.draftCompleteness === 'READY' ? '사용 준비 완료' : '초안'}</span>}
    </div>
    <p className="mt-1 text-sm text-slate-500">요소 세트 · {source ? source.code + ' · 편집 기준 v' + version : '새 초안'}</p>
    <nav className="set-editor-views dataset-tabs" aria-label="세트 편집 영역">
      {['구성 편집', '고객 표시'].map((label, index) => {
        const current = display === (index === 1);
        return current ? <span key={label} aria-current="page">{label}</span> :
          <button key={label} type="button" disabled={busy || !onSwitch} onClick={onSwitch}>{label}</button>;
      })}
    </nav>
  </header>;
}
