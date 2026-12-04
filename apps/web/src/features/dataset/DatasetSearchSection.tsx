import {useId, useState, type FormEventHandler, type InputHTMLAttributes, type ReactNode} from 'react';
import {JourneyIcon} from '../../pages/dataset/JourneyIcon';

type SearchSectionProps = {
  title?: string;
  label?: string;
  actions?: ReactNode;
  onReset?: () => void;
  resetDisabled?: boolean;
  children: ReactNode;
  className?: string;
  embedded?: boolean;
  onSubmit?: FormEventHandler<HTMLFormElement>;
};

export function DatasetSearchSection({title, label = title, actions, onReset, resetDisabled, children, className = '', embedded, onSubmit}: SearchSectionProps) {
  const classes = 'dataset-search ' + (embedded ? 'dataset-search-embedded ' : 'dataset-search-panel ') + className;
  const content = <>
    {(title || actions || onReset) && <div className="dataset-search-heading">
      {title && <h2>{title}</h2>}
      <div className="dataset-search-actions">
        {onReset && <button type="button" className="dataset-search-reset" aria-label="검색 조건 초기화" disabled={resetDisabled} onClick={onReset}>조건 초기화</button>}
        {actions}
      </div>
    </div>}
    {children}
  </>;
  return onSubmit ? <form aria-label={label} className={classes} onSubmit={onSubmit}>{content}</form>
    : <section className={classes} aria-label={label}>{content}</section>;
}

export function DatasetSearchInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return <span className="dataset-query-input"><JourneyIcon name="search"/><input type="search" {...props}/></span>;
}

export function DatasetFilterChoices<T extends string>({label, value, options, onChange}: {
  label: string; value: T; options: ReadonlyArray<readonly [T, string]>; onChange: (value: T) => void;
}) {
  const name = useId();
  return <fieldset className="dataset-filter-choices"><legend className="sr-only">{label}</legend><span aria-hidden="true">{label}</span>
    {options.map(([v,text]) => <label key={v}><input className="sr-only" type="radio" name={name} value={v}
      checked={value === v} onChange={() => onChange(v)}/><span>{text}</span></label>)}
  </fieldset>;
}

type PickerOption = {id: string; label: string; key?: string; detail?: string};
export function DatasetSearchPicker({label, ariaLabel = label, options, value, onChange, disabled, emptyLabel = '전체', searchHint = '이름 또는 ID 검색', clearLabel}: {
  label: string; ariaLabel?: string; options: PickerOption[]; value: string; onChange: (id: string) => void; disabled?: boolean; emptyLabel?: string; searchHint?: string; clearLabel?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(-1);
  const selected = options.find(o => o.id === value);
  const term = query.trim().toLocaleLowerCase();
  const matches = options.filter(o => ([o.label, o.detail, o.id].join(' ')).toLocaleLowerCase().includes(term));
  const choices = term || (clearLabel && !value) ? matches : [null, ...matches];

  function start() { setQuery(''); setIndex(-1); setOpen(true); }
  function choose(o: PickerOption | null) { onChange(o?.id ?? ''); setOpen(false); }
  function move(next: number) {
    setIndex(next);
    document.getElementById(id + '-' + next)?.scrollIntoView({block: 'nearest'});
  }
  return <div className="grid min-w-0 gap-1.5 dataset-source-picker">
    <label htmlFor={id}>{label}</label>
    <div className="dataset-source-input"><input id={id} disabled={disabled} role="combobox" aria-label={ariaLabel} aria-autocomplete="list"
      autoComplete="off" aria-expanded={open} aria-controls={id + '-list'}
      aria-activedescendant={open && index >= 0 ? id + '-' + index : undefined}
      placeholder={open ? searchHint : emptyLabel} value={open ? query : selected?.label ?? value}
      onFocus={start} onClick={() => { if (!open) start(); }} onBlur={() => setOpen(false)}
      onChange={e => { setOpen(true); setQuery(e.target.value); setIndex(-1); }}
      onKeyDown={e => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Escape') { setOpen(false); return; }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          if (!open) { start(); return; }
          if (choices.length) move(e.key === 'ArrowDown' ? Math.min(index + 1, choices.length - 1) : Math.max(0, index - 1));
        }
        const option = choices[index];
        if (e.key === 'Enter' && open && option !== undefined) { e.preventDefault(); choose(option); }
      }}/><span className="dropdown-marker" aria-hidden="true"/></div>
    <div className="dataset-source-options" hidden={!open}>
      <ul id={id + '-list'} role="listbox" aria-label={label}>
        {open && choices.map((o, i) => <li key={o ? (o.key ?? o.id) : ''} role="option" id={id + '-' + i}
          aria-selected={(o?.id ?? '') === value} data-focused={index === i}
          onMouseDown={e => e.preventDefault()} onClick={() => choose(o)}>{o?.label ?? clearLabel ?? emptyLabel}{o && <small>{o.detail ?? o.id}</small>}</li>)}
      </ul>
      {!choices.length && <p role="status">일치하는 항목이 없습니다.</p>}
    </div>
  </div>;
}
