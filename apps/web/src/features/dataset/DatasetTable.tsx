import { Fragment } from 'react';
import type { ComponentPropsWithoutRef, Key, ReactNode } from 'react';

type TableProps = ComponentPropsWithoutRef<'table'> & {
  variant?: 'list' | 'review';
  /** An existing scroll container owns scroll position, sticky headers or pagination. */
  scroll?: 'local' | 'parent';
};

/** Supply DatasetTableContent for declared columns, or native table sections for custom rows. */
export function DatasetTable({ variant = 'list', scroll = 'local', className = '', ...props }: TableProps) {
  const classes = ['dataset-list-table', variant === 'review' && 'dataset-review-table', className];
  const table = <table {...props} className={classes.filter(Boolean).join(' ')} />;
  return scroll === 'parent' ? table : <div className="dataset-list-scroll">{table}</div>;
}

export interface DatasetColumn<Row> {
  key: string;
  label: string;
  /** Optional complete heading cell, e.g. DatasetSortHeader or a select-all heading. */
  headerCell?: ReactNode;
  rowHeader?: boolean;
  render: (row: Row) => ReactNode;
}

export function DatasetTableContent<Row>({ columns, rows, rowKey, isSelected }: {
  columns: readonly DatasetColumn<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => Key;
  isSelected?: (row: Row) => boolean;
}) {
  return <>
    <thead><tr>{columns.map(column => <Fragment key={column.key}>{column.headerCell ?? <th scope="col">{column.label}</th>}</Fragment>)}</tr></thead>
    <tbody>{rows.map(row => <tr key={rowKey(row)} data-selected={isSelected?.(row)}>
      {columns.map(column => column.rowHeader
        ? <th key={column.key} scope="row">{column.render(row)}</th>
        : <td key={column.key} data-label={column.label}>{column.render(row)}</td>)}
    </tr>)}</tbody>
  </>;
}

/** Counts and updates apply only to the caller's selectable scope. */
export function DatasetSelectAll({ label, total, selected, disabled, onChange }: {
  label: string;
  total: number;
  selected: number;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return <input type="checkbox" aria-label={label} disabled={disabled || total === 0}
    checked={total > 0 && selected === total}
    ref={input => { if (input) input.indeterminate = selected > 0 && selected < total; }}
    onChange={event => onChange(event.currentTarget.checked)} />;
}
