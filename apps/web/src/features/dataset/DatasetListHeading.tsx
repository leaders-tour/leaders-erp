import type {ReactNode} from 'react';

interface ListHeadingProps<T extends string> {
  title: string;
  count: string;
  titleId?: string;
  mode: 'filter' | 'view';
  groupLabel: string;
  choices: readonly {value: T; label: string; icon?: ReactNode; disabled?: boolean}[];
  value: T;
  onChange: (value: T) => void;
  children?: ReactNode;
}

export function DatasetListHeading<T extends string>({
  title, titleId, count, mode, groupLabel, choices, value, onChange, children,
}: ListHeadingProps<T>) {
  return <header className="dataset-list-heading">
    <div className="dataset-list-caption"><h2 id={titleId}>{title}</h2><span role="status">{count}</span></div>
    <div className="dataset-list-controls">
      <div className={'dataset-list-choices dataset-list-' + mode} role="group" aria-label={groupLabel}>
        {choices.map(choice => <button key={choice.value} type="button"
          disabled={choice.disabled} aria-pressed={value === choice.value} onClick={() => onChange(choice.value)}>
          {choice.icon}{choice.label}
        </button>)}
      </div>
      {children && <div className="dataset-list-actions">{children}</div>}
    </div>
  </header>;
}
