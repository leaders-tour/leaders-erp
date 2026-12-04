import {useEffect, useId, useRef, type ReactNode} from 'react';
import {DatasetButton} from '../../features/dataset/ui';
import {JourneyIcon} from './JourneyIcon';

interface Props {
  title: string;
  meta: string;
  editLabel: string;
  reviewLabel?: string;
  actionDisabled?: boolean;
  onAction: () => void;
  onClose: () => void;
  children: ReactNode;
}

export function CatalogRowDetail({title, meta, editLabel, reviewLabel, actionDisabled, onAction, onClose, children}: Props) {
  const heading = useId();
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    panel.current?.focus({preventScroll: true});
    panel.current?.scrollIntoView({block: 'nearest'});
  }, []);
  return <aside className="catalog-row-detail" aria-labelledby={heading} ref={panel} tabIndex={-1}
    onKeyDown={event => {if (event.key === 'Escape') onClose();}}>
    <header>
      <div><h2 id={heading}>{title}</h2><p>{meta}</p></div>
      <div className="catalog-detail-actions">
        <DatasetButton variant="primary" className="gap-1.5" data-detail-action="" disabled={actionDisabled} onClick={onAction}>
          {reviewLabel ?? <><JourneyIcon name="edit"/>{editLabel}</>}
        </DatasetButton>
        <button type="button" className="journey-icon-button" aria-label="상세 닫기" onClick={onClose}><JourneyIcon name="close"/></button>
      </div>
    </header>
    {children}
  </aside>;
}

export function DetailFacts({items}: {items: Array<[string, ReactNode]>}) {
  return <dl className="catalog-detail-facts">{items.map(([label, value]) =>
    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
  )}</dl>;
}
