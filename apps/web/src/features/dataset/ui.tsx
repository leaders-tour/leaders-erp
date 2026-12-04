import { AppSelect } from '../../components/AppSelect';
import type { ButtonHTMLAttributes, ComponentPropsWithoutRef, ReactNode } from 'react';
import { DatasetTable } from './DatasetTable';
export { DatasetTable, DatasetTableContent, DatasetSelectAll, type DatasetColumn } from './DatasetTable';
import { datasetTheme } from './theme';

export function DatasetReviewTable({ className = '', ...props }: ComponentPropsWithoutRef<'table'>): JSX.Element {
  return <DatasetTable variant="review" scroll="parent" className={className} {...props} />;
}

interface DatasetPageHeaderProps {
  breadcrumb: string;
  title: ReactNode;
  description: string;
  actions?: ReactNode;
  actionsLabel?: string;
}

export function DatasetPageShell({ children, showLegacyNotice = true }: { children: ReactNode; showLegacyNotice?: boolean }): JSX.Element {
  return <div className={`-mx-4 -my-4 min-h-[calc(100vh-2rem)] px-4 py-5 md:-mx-6 md:px-6 ${datasetTheme.pageBg}`}>{showLegacyNotice && !((window.location.pathname==='/dataset/elements'||window.location.pathname.startsWith('/dataset/elements/'))||['/dataset/blocks','/dataset/templates','/dataset/versions','/dataset/places','/dataset/places/from-project','/dataset/places/from-samples','/dataset/telemetry'].includes(window.location.pathname)||/^\/dataset\/places\/[^/]+\/edit$/.test(window.location.pathname)||window.location.pathname==='/dataset/places/new')?<aside className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">이전 자료 조회 화면입니다. 기존 저장·가져오기는 중지되어 있습니다. <a className="underline" href="/dataset/elements">일정요소 목록 보기</a></aside>:null}{children}</div>;
}

export function DatasetPageHeader({ breadcrumb, title, description, actions, actionsLabel }: DatasetPageHeaderProps): JSX.Element {
  return (
    <header data-dataset-header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
      <div className="grid gap-1.5">
        <p className="text-xs font-medium text-[#8B83B8]">{breadcrumb}</p>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
        {description && <p className="max-w-3xl text-sm leading-relaxed text-slate-500">{description}</p>}
      </div>
      {actions ? <DatasetHeaderActions label={actionsLabel}>{actions}</DatasetHeaderActions> : null}
    </header>
  );
}

export function DatasetHeaderActions({ children, label, className }: {
  children: ReactNode;
  label?: string;
  className?: string;
}): JSX.Element {
  const classes = className ? 'dataset-header-actions ' + className : 'dataset-header-actions';
  return label
    ? <nav className={classes} aria-label={label}>{children}</nav>
    : <div className={classes}>{children}</div>;
}

interface DatasetTabItem {
  id: string;
  label: string;
}

interface DatasetTabsProps {
  items: DatasetTabItem[];
  activeId: string;
  onChange: (id: string) => void;
  size?: 'md' | 'sm';
}

export function DatasetTabs({ items, activeId, onChange, size = 'md' }: DatasetTabsProps): JSX.Element {
  return (
    <div className={size === 'sm' ? 'dataset-tabs dataset-tabs-compact' : 'dataset-tabs'}>
      {items.map(item => (
        <button key={item.id} type="button" aria-pressed={item.id === activeId} onClick={() => onChange(item.id)}>
          {item.label}
        </button>
      ))}
    </div>
  );
}

export {DatasetSearchSection as DatasetFilterBar} from './DatasetSearchSection';

interface DatasetSelectionBarProps {
  count: number;
  label?: string;
  summary?: string;
  note?: ReactNode;
  onClear: () => void;
  actions?: ReactNode;
}

export function DatasetSelectionBar({count, label = '선택 항목 작업', summary, note, onClear, actions}: DatasetSelectionBarProps): JSX.Element | null {
  if (!count) return null;
  return <div className="dataset-selection-bar" role="region" aria-label={label}>
    <div className="dataset-selection-summary">
      <strong role="status">{summary ?? count+'건 선택'}</strong>
      {note}
    </div>
    <div className="dataset-selection-actions">
      <DatasetButton aria-label="선택 해제" onClick={onClear}>선택 해제</DatasetButton>
      {actions}
    </div>
  </div>;
}

type DatasetButtonVariant = 'primary' | 'outline' | 'ghost' | 'soft';

export function DatasetButton({
  variant = 'outline',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: DatasetButtonVariant }): JSX.Element {
  return (
    <button
      data-dataset-button={variant}
      className={className}
      {...props}
    />
  );
}

export function DatasetTableAction(props: ButtonHTMLAttributes<HTMLButtonElement>): JSX.Element {
  return <button type="button" {...props} className={`dataset-table-action ${props.className ?? ''}`}/>;
}

export function StubButton({
  label,
  variant = 'outline',
  onStub,
}: {
  label: string;
  variant?: DatasetButtonVariant;
  onStub: () => void;
}): JSX.Element {
  return (
    <DatasetButton type="button" variant={variant} onClick={onStub}>
      {label}
    </DatasetButton>
  );
}

type DatasetSectionProps = Omit<ComponentPropsWithoutRef<'section'>, 'title'> & {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  compact?: boolean;
};

export function DatasetSection({
  title, description, actions, compact = false, className = '', children, ...sectionProps
}: DatasetSectionProps): JSX.Element {
  return (
    <section {...sectionProps} className={`dataset-section ${compact ? 'dataset-section-compact' : ''} ${className}`}>
      <header className="dataset-section-heading">
        <div className="min-w-0">
          <h2>{title}</h2>
          {description && <div className="mt-1 text-sm text-slate-500">{description}</div>}
        </div>
        {actions}
      </header>
      {children}
    </section>
  );
}

export function DatasetCard({ children, className = '' }: { children: ReactNode; className?: string }): JSX.Element {
  return <div data-dataset-card className={`overflow-hidden ${datasetTheme.card} ${className}`}>{children}</div>;
}

export function DatasetField({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}): JSX.Element {
  return (
    <label className="grid gap-1 text-xs font-medium text-slate-500">
      {label}
      {children}
    </label>
  );
}

export const datasetControlClass = `h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 ${datasetTheme.focusRing}`;

interface DatasetPaginationProps<Size extends number> {
  label: string;
  page: number;
  total: number;
  pageSize: Size;
  onPageChange: (page: number) => void;
  sizeOptions?: readonly Size[];
  onPageSizeChange?: (size: Size) => void;
  status?: string;
  note?: string;
  unit?: string;
  disabled?: boolean;
}

export function DatasetPagination<Size extends number>({
  label, page, total, pageSize, onPageChange, sizeOptions, onPageSizeChange,
  status, note, unit = '개', disabled = false,
}: DatasetPaginationProps<Size>): JSX.Element {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const range = total > 0
    ? `${from.toLocaleString('ko-KR')}–${to.toLocaleString('ko-KR')} / ${total.toLocaleString('ko-KR')}${unit}`
    : `0${unit}`;

  return (
    <nav className="dataset-pagination" aria-label={label + ' 페이지 이동'}>
      <p className="dataset-pagination-range" role="status">
        {status ?? range}
        {note && <small>{note}</small>}
      </p>
      <div className="dataset-pagination-controls">
        {sizeOptions && onPageSizeChange && (
          <AppSelect aria-label={label + ' 페이지 크기'} value={pageSize} disabled={disabled}
            onChange={event => {
              const size = sizeOptions.find(option => option === Number(event.target.value));
              if (size !== undefined) onPageSizeChange(size);
            }}>
            {sizeOptions.map(size => <option key={size} value={size}>{size}{unit}씩</option>)}
          </AppSelect>
        )}
        <div className="dataset-pagination-navigation">
          <button type="button" disabled={disabled || page <= 1} onClick={() => onPageChange(page - 1)}>이전</button>
          <span aria-label={`${pages}페이지 중 ${page}페이지`}>{page} / {pages}</span>
          <button type="button" disabled={disabled || page >= pages} onClick={() => onPageChange(page + 1)}>다음</button>
        </div>
      </div>
    </nav>
  );
}
