import { AppSelect } from '../../../components/AppSelect';
import { useMemo, useRef, useState, type FocusEvent, type MouseEvent, type ReactNode } from 'react';
import { DatePickerModal } from '../../../components/date-picker/DatePickerModal';
import { getCurrentLocalYear } from '../../../components/date-picker/date-picker-utils';
import { ExternalTransferLineText } from '../../document-layout/ExternalTransferLineText';
import { usePage1FitScale } from '../../document-layout/use-page1-fit-scale';
import {
  shouldShowTeamPrefixInPricingSummary,
  shouldShowTeamPrefixForBaseAmount,
  teamPricingsForSummaryDisplay,
  teamPricingsForBaseAmountDisplay,
  teamSecurityDepositSignatureFromParts,
  teamPricingSummarySignatureFromParts,
} from '../../pricing/team-pricing-summary-display';
import { VehicleAssignmentsEditor } from '../../plan/components/VehicleAssignmentsEditor';
import { PICKUP_DROP_PLACE_OPTIONS, formatPickupDropDisplay, type PickupDropPlaceType } from '../../plan/pickup-drop';
import { ESTIMATE_COMPANY, ESTIMATE_PAYMENT, ESTIMATE_TAGLINE, ESTIMATE_TITLE } from '../model/constants';
import type {
  EstimateDocumentData,
  EstimatePage1EditableField,
  EstimatePage1Editor,
  EstimateTeamPricing,
  EstimateTransportGroup,
} from '../model/types';
import {
  formatCurrency,
  formatDateKorean,
  formatFlightText,
  formatHeadcount,
  formatSignedCurrency,
  formatTransportFlightText,
  formatTransportPickupDropText,
  formatTravelPeriod,
} from '../utils/format';
import { APP_SETTINGS_DEFAULT, VEHICLE_DISPLAY_NOTE_PURGONG_PHOTO } from '@tour/validation';
import { mergeEstimateDiffClassName, page1DiffKind, type EstimateDiffHints } from '../../estimate-diff';

const DEFAULT_FLIGHT_IN_TIME_OPTIONS = APP_SETTINGS_DEFAULT.flightTimeSettings.inTimeShortcuts;
const DEFAULT_FLIGHT_OUT_TIME_OPTIONS = APP_SETTINGS_DEFAULT.flightTimeSettings.outTimeShortcuts;
const PICKUP_DROP_TIME_OPTIONS = ['04:00', '05:00', '08:00', '15:30', '19:00', '21:00', '23:00'] as const;

interface EstimatePage1Props {
  data: EstimateDocumentData;
  editor?: EstimatePage1Editor;
  validUntilEditor?: {
    value: string;
    onChange: (value: string) => void | Promise<void>;
  };
  onLayoutReady?: () => void;
  /** 옵셔널 셀 diff 하이라이트. 없으면 기존과 동일 렌더 */
  diffHints?: EstimateDiffHints | null;
}

function fallback(value: string | null | undefined): string {
  const text = value?.trim();
  return text && text.length > 0 ? text : '-';
}

function VehicleTypeCellDisplay({
  vehicleType,
  vehicleDisplayNote,
}: {
  vehicleType: string | null | undefined;
  vehicleDisplayNote?: string | null;
}): JSX.Element {
  const main = fallback(vehicleType);
  const note = vehicleDisplayNote?.trim();
  if (main === '-' && !note) {
    return <>-</>;
  }
  if (!note) {
    return <>{main}</>;
  }
  return (
    <span className="inline-flex flex-col items-center gap-0.5 text-center text-inherit">
      {main !== '-' ? <span className="block leading-tight">{main}</span> : null}
      <span className="block whitespace-pre-wrap text-[0.875em] leading-snug text-inherit">{note}</span>
    </span>
  );
}

function estimateTeamPricingSummarySignature(row: EstimateTeamPricing): string {
  return teamPricingSummarySignatureFromParts({
    totalAmountKrw: row.totalAmountKrw,
    depositAmountKrw: row.depositAmountKrw,
    balanceAmountKrw: row.balanceAmountKrw,
    securityNone: row.securityDepositScope === '-',
    securityDepositAmountKrw: row.securityDepositAmountKrw,
    securityDepositUnitKrw: row.securityDepositUnitKrw,
    securityScopeWhenPresent: row.securityDepositScope === '-' ? '' : row.securityDepositScope,
  });
}

function estimateSecurityDepositSignature(row: EstimateTeamPricing): string {
  return teamSecurityDepositSignatureFromParts({
    mode: row.securityDepositScope,
    amountKrw: row.securityDepositAmountKrw,
    unitPriceKrw: row.securityDepositUnitKrw,
    none: row.securityDepositScope === '-',
  });
}

function CommaBreakText({ value }: { value: string }): JSX.Element {
  const lines = value.split('\n');

  return (
    <>
      {lines.map((line, lineIndex) => {
        const parts = line.split(',');

        return (
          <span key={`comma-line-${lineIndex}`} className="estimate-comma-break-line">
            {parts.map((part, partIndex) => {
              const isLast = partIndex === parts.length - 1;
              const text = part.trim();

              if (!text) {
                return null;
              }

              return (
                <span key={`comma-part-${lineIndex}-${partIndex}`} className="estimate-comma-break-item">
                  {text}
                  {isLast ? null : ','}
                </span>
              );
            })}
          </span>
        );
      })}
    </>
  );
}

interface EditableCellProps {
  field: EstimatePage1EditableField;
  activeField: EstimatePage1EditableField | null;
  editor?: EstimatePage1Editor;
  displayValue: ReactNode;
  input: ReactNode;
  colSpan?: number;
  multiline?: boolean;
  className?: string;
  contentClassName?: string;
  onActivate: (field: EstimatePage1EditableField) => void;
  onDeactivate: () => void;
}

function EditableCell({
  field,
  activeField,
  editor,
  displayValue,
  input,
  colSpan,
  multiline = false,
  className,
  contentClassName,
  onActivate,
  onDeactivate,
}: EditableCellProps): JSX.Element {
  if (!editor) {
    return (
      <td className={className} colSpan={colSpan}>
        {displayValue}
      </td>
    );
  }

  const isActive = activeField === field;

  if (isActive) {
    return (
      <td className={className} colSpan={colSpan}>
        <div
          className="estimate-editable-shell estimate-editable-shell--active"
          onBlurCapture={(event: FocusEvent<HTMLDivElement>) => {
            const nextTarget = event.relatedTarget;
            if (nextTarget instanceof Node && event.currentTarget.contains(nextTarget)) {
              return;
            }
            onDeactivate();
          }}
        >
          {input}
        </div>
      </td>
    );
  }

  return (
    <td className={className} colSpan={colSpan}>
      <button type="button" className="estimate-editable-trigger" onClick={() => onActivate(field)}>
        <span className={`estimate-editable-content ${multiline ? 'estimate-editable-content--multiline' : ''} ${contentClassName ?? ''}`}>
          {displayValue}
        </span>
      </button>
    </td>
  );
}

interface TransportGroupEditorProps {
  groups: EstimateTransportGroup[];
  mode: 'flightIn' | 'flightOut' | 'pickup' | 'drop';
  headcountTotal: number;
  flightInTimeOptions: readonly string[];
  flightOutTimeOptions: readonly string[];
  onFieldChange: EstimatePage1Editor['onTransportGroupFieldChange'];
  onAdd: () => void;
  onRemove: (index: number) => void;
}

interface PlaceButtonGroupProps {
  placeType: PickupDropPlaceType;
  onChange: (value: PickupDropPlaceType) => void;
}

function PlaceButtonGroup({ placeType, onChange }: PlaceButtonGroupProps): JSX.Element {
  return (
    <div className="flex flex-wrap gap-2">
      {PICKUP_DROP_PLACE_OPTIONS.map((option) => (
        <button
          key={`place-button-${option.value}`}
          type="button"
          onClick={() => onChange(option.value)}
          className={`rounded-xl border px-3 py-1.5 text-sm transition ${
            placeType === option.value
              ? 'border-slate-900 bg-slate-900 text-white'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

interface FlightTimeButtonGroupProps {
  options: readonly string[];
  value: string;
  onChange: (value: string) => void;
}

function FlightTimeButtonGroup({ options, value, onChange }: FlightTimeButtonGroupProps): JSX.Element {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={`flight-time-${option}`}
          type="button"
          onClick={() => onChange(option)}
          className={`rounded-xl border px-3 py-1.5 text-xs transition ${
            value === option
              ? 'border-slate-900 bg-slate-900 text-white'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          {option}
        </button>
      ))}
    </div>
  );
}

function TransportGroupEditor({
  groups,
  mode,
  headcountTotal,
  flightInTimeOptions,
  flightOutTimeOptions,
  onFieldChange,
  onAdd,
  onRemove,
}: TransportGroupEditorProps): JSX.Element {
  const showGroupMeta = groups.length > 1;
  const title =
    mode === 'flightIn'
      ? 'IN'
      : mode === 'flightOut'
        ? 'OUT'
        : mode === 'pickup'
          ? '픽업'
          : '드랍';

  return (
    <div className="estimate-editable-grid">
      {groups.map((group, index) => (
        <div key={`${title}-${index}`} className="rounded-xl border border-slate-200 bg-white p-3">
          {showGroupMeta ? (
            <div className="mb-2 grid gap-2 md:grid-cols-[1fr_minmax(11rem,1fr)_auto]">
              <input
                autoFocus={index === 0}
                type="text"
                value={group.teamName}
                onChange={(event) => onFieldChange(index, 'teamName', event.target.value)}
                placeholder="팀명"
                className="estimate-editable-input"
              />
              <div className="grid min-w-0 gap-1">
                <span className="text-[10px] font-medium text-slate-500 md:hidden">인원</span>
                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-2 py-1.5 sm:gap-3 sm:px-3 sm:py-2">
                  <button
                    type="button"
                    onClick={() => onFieldChange(index, 'headcount', group.headcount - 1)}
                    disabled={group.headcount <= 1}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 text-lg font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                    aria-label="팀 인원 감소"
                  >
                    -
                  </button>
                  <div className="min-w-0 flex-1 text-center text-sm font-semibold text-slate-900 sm:text-base">
                    {group.headcount}명
                  </div>
                  <button
                    type="button"
                    onClick={() => onFieldChange(index, 'headcount', group.headcount + 1)}
                    disabled={group.headcount >= headcountTotal - (groups.length - 1)}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 text-lg font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                    aria-label="팀 인원 증가"
                  >
                    +
                  </button>
                </div>
              </div>
              <button
                type="button"
                disabled={groups.length <= 1}
                onClick={() => onRemove(index)}
                className="estimate-editable-input disabled:cursor-not-allowed disabled:opacity-50"
              >
                삭제
              </button>
            </div>
          ) : null}

          {mode === 'flightIn' ? (
            <div className="grid gap-2">
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!group.flightInDate?.trim() && !group.flightInTime?.trim()}
                  onClick={() => {
                    onFieldChange(index, 'flightInDate', '');
                    onFieldChange(index, 'flightInTime', '');
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  미정
                </button>
              </div>
              <input
                type="date"
                value={group.flightInDate}
                onChange={(event) => onFieldChange(index, 'flightInDate', event.target.value)}
                className="estimate-editable-input"
              />
              <input
                type="time"
                value={group.flightInTime}
                onChange={(event) => onFieldChange(index, 'flightInTime', event.target.value)}
                className="estimate-editable-input"
              />
              <FlightTimeButtonGroup
                options={flightInTimeOptions}
                value={group.flightInTime}
                onChange={(value) => onFieldChange(index, 'flightInTime', value)}
              />
            </div>
          ) : null}

          {mode === 'flightOut' ? (
            <div className="grid gap-2">
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!group.flightOutDate?.trim() && !group.flightOutTime?.trim()}
                  onClick={() => {
                    onFieldChange(index, 'flightOutDate', '');
                    onFieldChange(index, 'flightOutTime', '');
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  미정
                </button>
              </div>
              <input
                type="date"
                value={group.flightOutDate}
                onChange={(event) => onFieldChange(index, 'flightOutDate', event.target.value)}
                className="estimate-editable-input"
              />
              <input
                type="time"
                value={group.flightOutTime}
                onChange={(event) => onFieldChange(index, 'flightOutTime', event.target.value)}
                className="estimate-editable-input"
              />
              <FlightTimeButtonGroup
                options={flightOutTimeOptions}
                value={group.flightOutTime}
                onChange={(value) => onFieldChange(index, 'flightOutTime', value)}
              />
            </div>
          ) : null}

          {mode === 'pickup' ? (
            <div className="grid gap-2">
              <div className="grid gap-2">
                <input
                  type="date"
                  value={group.pickupDate}
                  onChange={(event) => onFieldChange(index, 'pickupDate', event.target.value)}
                  className="estimate-editable-input"
                />
                <input
                  type="time"
                  value={group.pickupTime}
                  onChange={(event) => onFieldChange(index, 'pickupTime', event.target.value)}
                  className="estimate-editable-input"
                />
                <FlightTimeButtonGroup
                  options={PICKUP_DROP_TIME_OPTIONS}
                  value={group.pickupTime}
                  onChange={(value) => onFieldChange(index, 'pickupTime', value)}
                />
              </div>
              <PlaceButtonGroup
                placeType={group.pickupPlaceType}
                onChange={(value) => onFieldChange(index, 'pickupPlaceType', value)}
              />
              {group.pickupPlaceType === 'CUSTOM' ? (
                <input
                  type="text"
                  value={group.pickupPlaceCustomText}
                  onChange={(event) => onFieldChange(index, 'pickupPlaceCustomText', event.target.value)}
                  placeholder="장소 직접 입력"
                  className="estimate-editable-input"
                />
              ) : null}
            </div>
          ) : null}

          {mode === 'drop' ? (
            <div className="grid gap-2">
              <div className="grid gap-2">
                <input
                  type="date"
                  value={group.dropDate}
                  onChange={(event) => onFieldChange(index, 'dropDate', event.target.value)}
                  className="estimate-editable-input"
                />
                <input
                  type="time"
                  value={group.dropTime}
                  onChange={(event) => onFieldChange(index, 'dropTime', event.target.value)}
                  className="estimate-editable-input"
                />
                <FlightTimeButtonGroup
                  options={PICKUP_DROP_TIME_OPTIONS}
                  value={group.dropTime}
                  onChange={(value) => onFieldChange(index, 'dropTime', value)}
                />
              </div>
              <PlaceButtonGroup
                placeType={group.dropPlaceType}
                onChange={(value) => onFieldChange(index, 'dropPlaceType', value)}
              />
              {group.dropPlaceType === 'CUSTOM' ? (
                <input
                  type="text"
                  value={group.dropPlaceCustomText}
                  onChange={(event) => onFieldChange(index, 'dropPlaceCustomText', event.target.value)}
                  placeholder="장소 직접 입력"
                  className="estimate-editable-input"
                />
              ) : null}
            </div>
          ) : null}
        </div>
      ))}

      <button type="button" onClick={onAdd} className="estimate-editable-input">
        팀 추가
      </button>
    </div>
  );
}

function blankIfDash(value: string): string {
  return value === '-' ? '' : value;
}

function formatTravelPeriodCompact(startDate: string | null | undefined, endDate: string | null | undefined): string {
  const travelPeriod = formatTravelPeriod(startDate, endDate);
  if (travelPeriod === '-') {
    return '';
  }

  const firstParenIndex = travelPeriod.indexOf(' (');
  if (firstParenIndex < 0) {
    return travelPeriod;
  }

  return `${travelPeriod.slice(0, firstParenIndex)}\n${travelPeriod.slice(firstParenIndex + 1)}`;
}

function EstimatePage1LogoMark(): JSX.Element {
  return (
    <img
      className="estimate-page1-logo-mark"
      src="/estimate/page1-hero-logo.png"
      alt="Leaders Tour"
      width={220}
      height={92}
      decoding="async"
    />
  );
}

export function EstimatePage1({
  data,
  editor,
  validUntilEditor,
  onLayoutReady,
  diffHints = null,
}: EstimatePage1Props): JSX.Element {
  const [validUntilPickerAnchor, setValidUntilPickerAnchor] = useState<HTMLElement | null>(null);
  const displayedValidUntilDate = validUntilEditor?.value ?? data.validUntilDate;
  const adjustmentLines = data.adjustmentLines;
  const [activeField, setActiveField] = useState<EstimatePage1EditableField | null>(null);
  const pageRef = useRef<HTMLElement | null>(null);
  const heroRef = useRef<HTMLElement | null>(null);
  const bodyShellRef = useRef<HTMLDivElement | null>(null);
  const bodyFitRef = useRef<HTMLDivElement | null>(null);
  const footerRef = useRef<HTMLDivElement | null>(null);
  const hasLongPricingText = adjustmentLines.some((line) => line.label.length >= 18 || line.formula.length >= 18);
  const page1DensityClassName =
    adjustmentLines.length >= 6 || (adjustmentLines.length >= 5 && hasLongPricingText)
      ? ' estimate-sheet-page1--compact'
      : adjustmentLines.length >= 4 || hasLongPricingText
        ? ' estimate-sheet-page1--dense'
        : '';
  const securityDepositSummary =
    data.securityDepositUnitKrw === null
      ? ''
      : `${formatCurrency(data.securityDepositUnitKrw)} (${data.securityDepositScope})`;
  const summaryTeamPricingsForDisplay = useMemo(() => {
    const rows = data.teamPricings;
    if (rows.length <= 1) {
      return rows;
    }
    if (shouldShowTeamPrefixInPricingSummary(rows, estimateTeamPricingSummarySignature)) {
      return rows;
    }
    if (data.expandTeamPricingSummaryRows === true) {
      return rows;
    }
    return teamPricingsForSummaryDisplay(rows, estimateTeamPricingSummarySignature);
  }, [data.teamPricings, data.expandTeamPricingSummaryRows]);
  const securityDepositTeamPricingsForDisplay = useMemo(() => {
    const rows = data.teamPricings;
    if (rows.length <= 1 || data.expandTeamPricingSummaryRows === true) {
      return rows;
    }
    return teamPricingsForSummaryDisplay(rows, estimateSecurityDepositSignature);
  }, [data.teamPricings, data.expandTeamPricingSummaryRows]);
  const securityDepositSummaryShowTeamPrefix = securityDepositTeamPricingsForDisplay.length > 1;
  const baseTeamPricingsForDisplay = useMemo(() => {
    const rows = data.teamPricings;
    if (rows.length <= 1) {
      return rows;
    }
    if (shouldShowTeamPrefixForBaseAmount(rows)) {
      return rows;
    }
    if (data.expandTeamPricingSummaryRows === true) {
      return rows;
    }
    return teamPricingsForBaseAmountDisplay(rows);
  }, [data.teamPricings, data.expandTeamPricingSummaryRows]);
  const estimateLineShowTeamPrefix = data.teamPricings.length > 1;
  const estimateSummaryShowTeamPrefix = summaryTeamPricingsForDisplay.length > 1;
  const estimateBaseShowTeamPrefix = baseTeamPricingsForDisplay.length > 1;
  const travelPeriodCompact = formatTravelPeriodCompact(data.travelStartDate, data.travelEndDate);
  const headcountDisplay = blankIfDash(formatHeadcount(data.headcountTotal, data.headcountMale, data.headcountFemale));
  const flightInText = blankIfDash(
    data.transportGroups.length > 0
      ? formatTransportFlightText(data.transportGroups, 'IN')
      : formatFlightText(data.flightInDate, data.flightInTime),
  );
  const flightOutText = blankIfDash(
    data.transportGroups.length > 0
      ? formatTransportFlightText(data.transportGroups, 'OUT')
      : formatFlightText(data.flightOutDate, data.flightOutTime),
  );
  const pickupText = blankIfDash(
    data.transportGroups.length > 0
      ? formatTransportPickupDropText(data.transportGroups, 'pickup')
      : formatPickupDropDisplay(data.pickupDate, data.pickupTime, data.pickupPlaceType, data.pickupPlaceCustomText),
  );
  const dropText = blankIfDash(
    data.transportGroups.length > 0
      ? formatTransportPickupDropText(data.transportGroups, 'drop')
      : formatPickupDropDisplay(data.dropDate, data.dropTime, data.dropPlaceType, data.dropPlaceCustomText),
  );
  const documentNumberText = data.documentNumber?.trim() ?? '';
  const paymentBankOwnerShort = ESTIMATE_PAYMENT.bankOwner.replace(/\([^)]*\)/g, '').trim();

  usePage1FitScale({
    pageRef,
    heroRef,
    bodyShellRef,
    bodyFitRef,
    footerRef,
    fitScaleCssVar: '--estimate-page1-fit-scale',
    layoutReadyDataAttr: 'data-estimate-page1-layout-ready',
    onLayoutReady,
    deps: [activeField, adjustmentLines, data, onLayoutReady, page1DensityClassName],
  });

  return (
    <section ref={pageRef} className={`estimate-sheet estimate-sheet-page1${page1DensityClassName}`}>
      <header ref={heroRef} className="estimate-page1-hero">
        <div className="estimate-page1-hero-copy">
          <div className="estimate-page1-hero-title-row">
            <div className="estimate-page1-hero-headline">
              <p className="estimate-tagline estimate-page1-tagline">{ESTIMATE_TAGLINE}</p>
              <h1 className="estimate-title estimate-page1-title">{ESTIMATE_TITLE}</h1>
            </div>
            <div className="estimate-page1-hero-brand">
              <EstimatePage1LogoMark />
            </div>
          </div>

          <div className="estimate-page1-company-meta">
            <div className="estimate-page1-company-meta-group">
              <div>사업자 등록번호 {ESTIMATE_COMPANY.businessNumber}</div>
              <div>네이버플레이스 {ESTIMATE_COMPANY.naverPlace}</div>
            </div>
            <div className="estimate-page1-company-meta-group estimate-page1-company-meta-group--right">
              <div>@ {ESTIMATE_COMPANY.instagram.replace(/^@/, '')}</div>
              <div>카카오톡 채널 {ESTIMATE_COMPANY.kakaoChannel}</div>
            </div>
          </div>
        </div>
      </header>

      <div ref={bodyShellRef} className="estimate-page1-body-shell">
        <div ref={bodyFitRef} className="estimate-page1-body">
          <table className="estimate-table estimate-page1-table estimate-page1-table--main">
          <colgroup>
            <col className="estimate-page1-col-4-label" />
            <col className="estimate-page1-col-4-value" />
            <col className="estimate-page1-col-4-label" />
            <col className="estimate-page1-col-4-value" />
          </colgroup>
          <tbody className="estimate-page1-tbody--basic">
            <tr className="estimate-page1-tr--even-height">
              <th>대표자명</th>
              <td className={mergeEstimateDiffClassName(undefined, page1DiffKind(diffHints, 'leaderName'))}>
                {blankIfDash(fallback(data.leaderName))}
              </td>
              <th>문서번호</th>
              <td className={mergeEstimateDiffClassName(undefined, page1DiffKind(diffHints, 'documentNumber'))}>
                {documentNumberText}
              </td>
            </tr>
            <tr className="estimate-page1-tr--even-height">
              <th>여행지</th>
              <td className={mergeEstimateDiffClassName(undefined, page1DiffKind(diffHints, 'destinationName'))}>
                {blankIfDash(fallback(data.destinationName))}
              </td>
              <th>인원</th>
              <EditableCell
                field="headcount"
                activeField={activeField}
                editor={editor}
                displayValue={headcountDisplay}
                className={mergeEstimateDiffClassName(undefined, page1DiffKind(diffHints, 'headcount'))}
                input={
                  <div className="estimate-editable-grid">
                    <label className="estimate-editable-meta">
                      <span>총 인원</span>
                      <input
                        autoFocus
                        type="number"
                        min={1}
                        value={editor?.headcountTotal ?? 1}
                        onChange={(event) => editor?.onHeadcountTotalChange(Math.max(1, Number(event.target.value) || 1))}
                        className="estimate-editable-input"
                      />
                    </label>
                    <div className="estimate-editable-meta">
                      <span>남성 인원</span>
                      <div className="estimate-editable-token-grid">
                        {Array.from({ length: (editor?.headcountTotal ?? 0) + 1 }, (_unused, count) => (
                          <button
                            key={`male-count-${count}`}
                            type="button"
                            className={`estimate-editable-token ${editor?.headcountMale === count ? 'estimate-editable-token--active' : ''}`}
                            onClick={() => editor?.onHeadcountMaleChange(count)}
                          >
                            {count}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                }
                onActivate={setActiveField}
                onDeactivate={() => setActiveField(null)}
              />
            </tr>
            <tr className="estimate-page1-tr--even-height">
              <th>여행 기간</th>
              <EditableCell
                field="travelPeriod"
                activeField={activeField}
                editor={editor}
                displayValue={<span className="whitespace-pre-line">{travelPeriodCompact}</span>}
                input={
                  <div className="estimate-editable-grid">
                    <input
                      autoFocus
                      type="date"
                      value={editor?.travelStartDate ?? ''}
                      onChange={(event) => editor?.onTravelStartDateChange(event.target.value)}
                      className="estimate-editable-input"
                    />
                    <input
                      type="date"
                      value={editor?.travelEndDate ?? ''}
                      onChange={(event) => editor?.onTravelEndDateChange(event.target.value)}
                      className="estimate-editable-input"
                    />
                  </div>
                }
                className={mergeEstimateDiffClassName('estimate-page1-preline-cell', page1DiffKind(diffHints, 'travelPeriod'))}
                multiline
                onActivate={setActiveField}
                onDeactivate={() => setActiveField(null)}
              />
              <th>차량</th>
              <EditableCell
                field="vehicleType"
                activeField={activeField}
                editor={editor}
                displayValue={
                  <VehicleTypeCellDisplay
                    vehicleType={data.vehicleType}
                    vehicleDisplayNote={data.vehicleDisplayNote}
                  />
                }
                className={mergeEstimateDiffClassName(undefined, page1DiffKind(diffHints, 'vehicleType'))}
                input={
                  editor?.onVehicleAssignmentsChange && editor.vehicleAssignments ? (
                    <div className="grid gap-2">
                      <VehicleAssignmentsEditor
                        assignments={editor.vehicleAssignments}
                        headcountTotal={editor.headcountTotal}
                        onChange={editor.onVehicleAssignmentsChange}
                      />
                      {editor.onVehicleDisplayNoteChange ? (
                        <textarea
                          value={editor.vehicleDisplayNote ?? ''}
                          onChange={(event) => editor.onVehicleDisplayNoteChange?.(event.target.value)}
                          rows={2}
                          placeholder={VEHICLE_DISPLAY_NOTE_PURGONG_PHOTO}
                          className="estimate-editable-input min-h-[2.5rem] resize-y"
                        />
                      ) : null}
                    </div>
                  ) : editor?.onVehicleTypeChange ? (
                    <AppSelect
                      autoFocus
                      value={editor.vehicleType ?? ''}
                      onChange={(event) => editor.onVehicleTypeChange?.(event.target.value)}
                      className="estimate-editable-input"
                    >
                      {(editor.vehicleOptions ?? []).map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </AppSelect>
                  ) : null
                }
                onActivate={setActiveField}
                onDeactivate={() => setActiveField(null)}
              />
            </tr>
          </tbody>
          <tbody className="estimate-page1-tbody--logistics">
            <tr className="estimate-page1-tr--tbody-gap" aria-hidden="true">
              <td colSpan={4} />
            </tr>
            <tr className="estimate-page1-tr--even-height">
              <th>항공권 IN</th>
              <EditableCell
                field="flightInTime"
                activeField={activeField}
                editor={editor}
                displayValue={<span className="whitespace-pre-wrap">{flightInText}</span>}
                multiline
                input={
                  <TransportGroupEditor
                    groups={editor?.transportGroups ?? []}
                    mode="flightIn"
                    headcountTotal={editor?.headcountTotal ?? 1}
                    flightInTimeOptions={editor?.flightInTimeOptions ?? DEFAULT_FLIGHT_IN_TIME_OPTIONS}
                    flightOutTimeOptions={editor?.flightOutTimeOptions ?? DEFAULT_FLIGHT_OUT_TIME_OPTIONS}
                    onFieldChange={(index, field, value) => editor?.onTransportGroupFieldChange(index, field, value)}
                    onAdd={() => editor?.onAddTransportGroup()}
                    onRemove={(index) => editor?.onRemoveTransportGroup(index)}
                  />
                }
                className={mergeEstimateDiffClassName('estimate-page1-preline-cell', page1DiffKind(diffHints, 'flightIn'))}
                onActivate={setActiveField}
                onDeactivate={() => setActiveField(null)}
              />
              <th>항공권 OUT</th>
              <EditableCell
                field="flightOutTime"
                activeField={activeField}
                editor={editor}
                displayValue={<span className="whitespace-pre-wrap">{flightOutText}</span>}
                multiline
                input={
                  <TransportGroupEditor
                    groups={editor?.transportGroups ?? []}
                    mode="flightOut"
                    headcountTotal={editor?.headcountTotal ?? 1}
                    flightInTimeOptions={editor?.flightInTimeOptions ?? DEFAULT_FLIGHT_IN_TIME_OPTIONS}
                    flightOutTimeOptions={editor?.flightOutTimeOptions ?? DEFAULT_FLIGHT_OUT_TIME_OPTIONS}
                    onFieldChange={(index, field, value) => editor?.onTransportGroupFieldChange(index, field, value)}
                    onAdd={() => editor?.onAddTransportGroup()}
                    onRemove={(index) => editor?.onRemoveTransportGroup(index)}
                  />
                }
                className={mergeEstimateDiffClassName('estimate-page1-preline-cell', page1DiffKind(diffHints, 'flightOut'))}
                onActivate={setActiveField}
                onDeactivate={() => setActiveField(null)}
              />
            </tr>
            <tr className="estimate-page1-tr--even-height">
              <th>픽업</th>
              <EditableCell
                field="pickupDate"
                activeField={activeField}
                editor={editor}
                displayValue={<span className="whitespace-pre-wrap">{pickupText}</span>}
                multiline
                input={
                  <TransportGroupEditor
                    groups={editor?.transportGroups ?? []}
                    mode="pickup"
                    headcountTotal={editor?.headcountTotal ?? 1}
                    flightInTimeOptions={editor?.flightInTimeOptions ?? DEFAULT_FLIGHT_IN_TIME_OPTIONS}
                    flightOutTimeOptions={editor?.flightOutTimeOptions ?? DEFAULT_FLIGHT_OUT_TIME_OPTIONS}
                    onFieldChange={(index, field, value) => editor?.onTransportGroupFieldChange(index, field, value)}
                    onAdd={() => editor?.onAddTransportGroup()}
                    onRemove={(index) => editor?.onRemoveTransportGroup(index)}
                  />
                }
                className={mergeEstimateDiffClassName('estimate-page1-preline-cell', page1DiffKind(diffHints, 'pickup'))}
                onActivate={setActiveField}
                onDeactivate={() => setActiveField(null)}
              />
              <th>드랍</th>
              <EditableCell
                field="dropDate"
                activeField={activeField}
                editor={editor}
                displayValue={<span className="whitespace-pre-wrap">{dropText}</span>}
                multiline
                input={
                  <TransportGroupEditor
                    groups={editor?.transportGroups ?? []}
                    mode="drop"
                    headcountTotal={editor?.headcountTotal ?? 1}
                    flightInTimeOptions={editor?.flightInTimeOptions ?? DEFAULT_FLIGHT_IN_TIME_OPTIONS}
                    flightOutTimeOptions={editor?.flightOutTimeOptions ?? DEFAULT_FLIGHT_OUT_TIME_OPTIONS}
                    onFieldChange={(index, field, value) => editor?.onTransportGroupFieldChange(index, field, value)}
                    onAdd={() => editor?.onAddTransportGroup()}
                    onRemove={(index) => editor?.onRemoveTransportGroup(index)}
                  />
                }
                className={mergeEstimateDiffClassName('estimate-page1-preline-cell', page1DiffKind(diffHints, 'drop'))}
                onActivate={setActiveField}
                onDeactivate={() => setActiveField(null)}
              />
            </tr>
            <tr>
              <th>실투어 외 픽드랍</th>
              <td
                className={mergeEstimateDiffClassName(
                  'estimate-page1-preline-cell',
                  page1DiffKind(diffHints, 'externalPickupDrop'),
                )}
              >
                <ExternalTransferLineText value={fallback(data.externalPickupDropText)} />
              </td>
              <th>특이사항</th>
              <EditableCell
                field="specialNoteText"
                activeField={activeField}
                editor={editor}
                displayValue={fallback(data.specialNoteText)}
                multiline
                className={mergeEstimateDiffClassName(
                  'estimate-page1-preline-cell',
                  page1DiffKind(diffHints, 'specialNote'),
                )}
                input={
                  <textarea
                    autoFocus
                    rows={3}
                    value={editor?.specialNoteText ?? ''}
                    onChange={(event) => editor?.onSpecialNoteTextChange(event.target.value)}
                    className="estimate-editable-input estimate-editable-textarea"
                  />
                }
                onActivate={setActiveField}
                onDeactivate={() => setActiveField(null)}
              />
            </tr>
          </tbody>
          <tbody className="estimate-page1-tbody--extras">
            <tr className="estimate-page1-tr--tbody-gap" aria-hidden="true">
              <td colSpan={4} />
            </tr>
            <tr>
              <th>기본 대여물품</th>
              <EditableCell
                field="rentalItemsText"
                activeField={activeField}
                editor={editor}
                displayValue={<CommaBreakText value={fallback(data.rentalItemsText)} />}
                multiline
                className={mergeEstimateDiffClassName(
                  'estimate-page1-preline-cell',
                  page1DiffKind(diffHints, 'rentalItems'),
                )}
                input={
                  <textarea
                    autoFocus
                    rows={4}
                    value={editor?.rentalItemsText ?? ''}
                    onChange={(event) => editor?.onRentalItemsTextChange(event.target.value)}
                    className="estimate-editable-input estimate-editable-textarea"
                  />
                }
                onActivate={setActiveField}
                onDeactivate={() => setActiveField(null)}
              />
              <th>참여 이벤트</th>
              <EditableCell
                field="eventIds"
                activeField={activeField}
                editor={editor}
                displayValue={fallback(data.eventText)}
                multiline
                className={mergeEstimateDiffClassName(
                  'estimate-page1-preline-cell',
                  page1DiffKind(diffHints, 'events'),
                )}
                input={
                  <div className="estimate-editable-grid">
                    <div className="estimate-editable-chip-list">
                      {editor?.eventOptions.map((eventOption) => {
                        const active = editor.eventIds.includes(eventOption.id);
                        return (
                          <button
                            key={eventOption.id}
                            type="button"
                            className={`estimate-editable-chip ${active ? 'estimate-editable-chip--active' : ''}`}
                            onClick={() => editor.onToggleEventId(eventOption.id)}
                          >
                            {eventOption.name}
                          </button>
                        );
                      })}
                      {editor?.eventOptions.length === 0 ? <span className="estimate-editable-empty">진행중 이벤트 없음</span> : null}
                    </div>
                  </div>
                }
                onActivate={setActiveField}
                onDeactivate={() => setActiveField(null)}
              />
            </tr>
            <tr>
              <th>비고</th>
              <EditableCell
                field="remarkText"
                activeField={activeField}
                editor={editor}
                displayValue={fallback(data.remarkText)}
                multiline
                className={mergeEstimateDiffClassName(
                  'estimate-page1-preline-cell',
                  page1DiffKind(diffHints, 'remark'),
                )}
                colSpan={3}
                input={
                  <textarea
                    autoFocus
                    rows={4}
                    value={editor?.remarkText ?? ''}
                    onChange={(event) => editor?.onRemarkTextChange(event.target.value)}
                    className="estimate-editable-input estimate-editable-textarea"
                  />
                }
                onActivate={setActiveField}
                onDeactivate={() => setActiveField(null)}
              />
            </tr>
          </tbody>
          </table>

          <table className="estimate-table estimate-page1-table estimate-page1-table--pricing">
          <colgroup>
            <col className="estimate-page1-col-pricing-base" />
            <col className="estimate-page1-col-pricing-detail" />
          </colgroup>
          <thead>
            <tr>
              <th>기본금 (1인)</th>
              <th>추가 및 할인 사항</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td
                className={mergeEstimateDiffClassName(
                  'estimate-page1-price-cell estimate-page1-price-cell--base',
                  page1DiffKind(diffHints, 'basePrice'),
                )}
              >
                {baseTeamPricingsForDisplay.length > 0 ? (
                  <div className="estimate-page1-summary-team-list">
                    {baseTeamPricingsForDisplay.map((teamPricing) => (
                      <div key={`base-${teamPricing.teamOrderIndex}`} className="estimate-page1-summary-team-item">
                        <div>{`${estimateBaseShowTeamPrefix ? `${teamPricing.teamName}) ` : ''}${blankIfDash(formatCurrency(teamPricing.baseAmountKrw))}`}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  blankIfDash(formatCurrency(data.basePricePerPersonKrw))
                )}
              </td>
              <td
                className={mergeEstimateDiffClassName(
                  'estimate-page1-price-cell estimate-page1-price-cell--details',
                  page1DiffKind(diffHints, 'adjustments'),
                )}
              >
                {adjustmentLines.length === 0 ? (
                  <div className="estimate-page1-price-placeholder" />
                ) : (
                  adjustmentLines.map((line, index) => (
                    <div
                      key={`adj-${index}`}
                      className={`estimate-page1-price-line ${line.strikethrough ? 'estimate-page1-price-line--strikethrough' : ''}`}
                    >
                      <span className="estimate-page1-price-line-gutter" aria-hidden="true" />
                      <span className="estimate-page1-price-line-lead">
                        <span className="estimate-page1-price-line-label">
                          {estimateLineShowTeamPrefix && line.teamName ? (
                            <span className="estimate-page1-price-line-team">{`${line.teamName})`}</span>
                          ) : null}
                          <span>{line.label}</span>
                        </span>
                        <span className="estimate-page1-price-line-amount">
                        {formatSignedCurrency(line.leadAmountKrw)}
                        </span>
                      </span>
                      <span className="estimate-page1-price-line-formula">{line.formula}</span>
                    </div>
                  ))
                )}
              </td>
            </tr>
          </tbody>
          </table>

          <div className="estimate-page1-summary-block">
            <table className="estimate-table estimate-page1-table estimate-page1-table--summary">
            <thead>
              <tr>
                <th>총액 (1인)</th>
                <th>예약금 (1인)</th>
                <th>잔금 (1인)</th>
                <th>대여 물품 보증금</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className={mergeEstimateDiffClassName('emphasis', page1DiffKind(diffHints, 'totalPrice'))}>
                  {data.teamPricings.length > 0 ? (
                    <div className="estimate-page1-summary-team-list">
                      {summaryTeamPricingsForDisplay.map((teamPricing) => (
                        <div key={`total-${teamPricing.teamOrderIndex}`} className="estimate-page1-summary-team-item">
                          <div>{`${estimateSummaryShowTeamPrefix ? `${teamPricing.teamName}) ` : ''}${blankIfDash(formatCurrency(teamPricing.totalAmountKrw))}`}</div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    blankIfDash(formatCurrency(data.totalPricePerPersonKrw))
                  )}
                </td>
                <td className={mergeEstimateDiffClassName('emphasis', page1DiffKind(diffHints, 'depositPrice'))}>
                  {data.teamPricings.length > 0 ? (
                    <div className="estimate-page1-summary-team-list">
                      {summaryTeamPricingsForDisplay.map((teamPricing) => (
                        <div key={`deposit-${teamPricing.teamOrderIndex}`} className="estimate-page1-summary-team-item">
                          <div>{`${estimateSummaryShowTeamPrefix ? `${teamPricing.teamName}) ` : ''}${blankIfDash(formatCurrency(teamPricing.depositAmountKrw))}`}</div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    blankIfDash(formatCurrency(data.depositPricePerPersonKrw))
                  )}
                </td>
                <td className={mergeEstimateDiffClassName('emphasis', page1DiffKind(diffHints, 'balancePrice'))}>
                  {data.teamPricings.length > 0 ? (
                    <div className="estimate-page1-summary-team-list">
                      {summaryTeamPricingsForDisplay.map((teamPricing) => (
                        <div key={`balance-${teamPricing.teamOrderIndex}`} className="estimate-page1-summary-team-item">
                          <div>{`${estimateSummaryShowTeamPrefix ? `${teamPricing.teamName}) ` : ''}${blankIfDash(formatCurrency(teamPricing.balanceAmountKrw))}`}</div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    blankIfDash(formatCurrency(data.balancePricePerPersonKrw))
                  )}
                </td>
                <td className={mergeEstimateDiffClassName('emphasis', page1DiffKind(diffHints, 'securityDeposit'))}>
                  {data.teamPricings.length > 0 ? (
                    <div className="estimate-page1-summary-team-list">
                      {securityDepositTeamPricingsForDisplay.map((teamPricing) => (
                        <div key={`security-${teamPricing.teamOrderIndex}`} className="estimate-page1-summary-team-item">
                          <div>
                            {teamPricing.securityDepositScope === '-'
                              ? `${securityDepositSummaryShowTeamPrefix ? `${teamPricing.teamName}) ` : ''}${blankIfDash(formatCurrency(teamPricing.securityDepositAmountKrw))}`
                              : `${securityDepositSummaryShowTeamPrefix ? `${teamPricing.teamName}) ` : ''}${formatCurrency(teamPricing.securityDepositUnitKrw)} (${teamPricing.securityDepositScope})`}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    securityDepositSummary
                  )}
                </td>
              </tr>
            </tbody>
            </table>
            <p className="estimate-page1-validity-note">
              견적서 내 금액은 모두 1인 기준 견적입니다. 해당 견적은{' '}
              {validUntilEditor ? (
                <button
                  type="button"
                  className="estimate-page1-validity-date-trigger"
                  onClick={(event: MouseEvent<HTMLButtonElement>) => {
                    setValidUntilPickerAnchor(event.currentTarget);
                  }}
                >
                  {formatDateKorean(displayedValidUntilDate)}
                </button>
              ) : (
                formatDateKorean(displayedValidUntilDate)
              )}
              까지 유효합니다.
            </p>
          </div>
        </div>
      </div>

      <div ref={footerRef} className="estimate-page1-payment-bar">
        <div className="estimate-page1-company-meta estimate-page1-payment-bar-meta">
          <div className="estimate-page1-company-meta-group">
            <div>
              [결제] 예약/보증금: {ESTIMATE_PAYMENT.reservationAndDepositMethod} · 잔금: 현장결제(현금) [{ESTIMATE_PAYMENT.vatText}]
            </div>
          </div>
          <div className="estimate-page1-company-meta-group estimate-page1-company-meta-group--right">
            <div>
              [입금] {ESTIMATE_PAYMENT.bankAccount} {ESTIMATE_PAYMENT.bankName} {paymentBankOwnerShort}
            </div>
          </div>
        </div>
      </div>
      <DatePickerModal
        open={validUntilEditor != null && validUntilPickerAnchor != null}
        value={validUntilEditor?.value ?? displayedValidUntilDate ?? ''}
        anchorEl={validUntilPickerAnchor}
        defaultYear={getCurrentLocalYear()}
        title="견적 유효기간"
        onClose={() => setValidUntilPickerAnchor(null)}
        onChange={(nextIsoDate) => {
          void validUntilEditor?.onChange(nextIsoDate);
          setValidUntilPickerAnchor(null);
        }}
      />
    </section>
  );
}
