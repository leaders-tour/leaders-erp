import {CATALOG_UNITS} from '@tour/validation';
import type {CatalogPinnedField} from './catalog-pinned-hooks';

export function placementDisplayValue(field: CatalogPinnedField): string {
  if (field.state === 'UNRESOLVED') return '미정';
  const value = field.value;
  if (field.fieldKey === 'CUSTOMER_TEXT' && (value === null || value === '')) return '안내 문구 없음';
  if (value === null || value === '') return field.hasOverride ? '비움' : '미정';
  if (typeof value === 'number' && field.fieldKey === 'DURATION') return value+'분';
  if (typeof value === 'number' && field.fieldKey === 'START_TIME') {
    return String(Math.floor(value / 60)).padStart(2,'0')+':'+String(value % 60).padStart(2,'0');
  }
  if (typeof value !== 'object') return String(value);
  const v = value as Record<string, unknown>;
  if (typeof v.amount === 'number') {
    const unit = CATALOG_UNITS[v.unit as keyof typeof CATALOG_UNITS]?.label ?? v.currency ?? v.unit ?? '';
    return [v.amount, unit].join(' ').trim();
  }
  if (v.kind === 'COUNT') return v.count+'명';
  if (v.kind === 'ALL') return '전체 참여';
  if (v.kind === 'INHERIT') return '상위 일정 기준';
  return JSON.stringify(value);
}
