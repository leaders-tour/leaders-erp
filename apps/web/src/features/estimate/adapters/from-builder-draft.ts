import { mergeLodgingSelectionDisplayLines } from '../../pricing/merge-lodging-selection-display';
import { buildPricingViewBuckets, getPricingLineLabel } from '../../pricing/view-model';
import { countMainPlanStopRows } from '../../plan/plan-stop-row';
import { firstDayMealNotice, getFirstDayTourStart } from '../../plan/first-day-meals';
import { formatVehicleAssignmentsForDisplay, resolveVehicleDisplayNote } from '@tour/validation';
import { ESTIMATE_PAGE3_TITLE } from '../model/constants';
import type { EstimateBuilderDraftSnapshot, EstimateDocumentData } from '../model/types';
import { normalizeEstimateGuideImagesPerPage, normalizeEstimateGuidePageSplits } from '../utils/guide-layout';
import { buildExternalTransferDirectionText } from '../../plan/external-transfer';
import { formatPricingDetailFormula, resolveDisplayLeadAmount } from '../../pricing/pricing-line-presenter';
import { buildPage2Title, normalizeMultilineText, toSecurityDepositScope } from '../utils/format';

export function fromBuilderDraft(snapshot: EstimateBuilderDraftSnapshot): EstimateDocumentData {
  const pricingBuckets = snapshot.pricing
    ? buildPricingViewBuckets(snapshot.pricing.lines, snapshot.pricing.totalAmountKrw)
    : null;
  const basePricePerPersonKrw = snapshot.pricing?.baseAmountKrw ?? pricingBuckets?.baseTotal ?? null;
  const externalPickupText = buildExternalTransferDirectionText(snapshot.externalTransfers, snapshot.transportGroups, 'PICKUP');
  const externalDropText = buildExternalTransferDirectionText(snapshot.externalTransfers, snapshot.transportGroups, 'DROP');
  const pricingCtx = {
    headcountTotal: Number.isFinite(snapshot.headcountTotal) ? snapshot.headcountTotal : 0,
    totalDays: countMainPlanStopRows(snapshot.planStops),
  };

  return {
    mode: 'draft',
    firstDayMealNotice: firstDayMealNotice(getFirstDayTourStart(snapshot.travelStartDate, snapshot.transportGroups), snapshot.transportGroups, snapshot.planStops),
    isDraft: true,
    planTitle: snapshot.planTitle,
    page2Title: buildPage2Title(snapshot.regionName, countMainPlanStopRows(snapshot.planStops)),
    page3Title: ESTIMATE_PAGE3_TITLE,
    leaderName: normalizeMultilineText(snapshot.leaderName),
    documentNumber: null,
    destinationName: normalizeMultilineText(snapshot.regionName),
    headcountTotal: Number.isFinite(snapshot.headcountTotal) ? snapshot.headcountTotal : null,
    headcountMale: Number.isFinite(snapshot.headcountMale) ? snapshot.headcountMale : null,
    headcountFemale: Number.isFinite(snapshot.headcountFemale) ? snapshot.headcountFemale : null,
    travelStartDate: snapshot.travelStartDate || null,
    travelEndDate: snapshot.travelEndDate || null,
    vehicleType:
      snapshot.vehicleAssignments.length > 0
        ? formatVehicleAssignmentsForDisplay(snapshot.vehicleAssignments)
        : snapshot.vehicleType || '-',
    vehicleDisplayNote: resolveVehicleDisplayNote(
      snapshot.vehicleAssignments.length > 0
        ? formatVehicleAssignmentsForDisplay(snapshot.vehicleAssignments)
        : snapshot.vehicleType,
      snapshot.vehicleDisplayNote,
    ),
    transportGroups: snapshot.transportGroups,
    flightInDate: snapshot.transportGroups[0]?.flightInDate || null,
    flightInTime: snapshot.transportGroups[0]?.flightInTime || null,
    flightOutDate: snapshot.transportGroups[0]?.flightOutDate || null,
    flightOutTime: snapshot.transportGroups[0]?.flightOutTime || null,
    pickupDate: snapshot.transportGroups[0]?.pickupDate || null,
    pickupTime: snapshot.transportGroups[0]?.pickupTime || null,
    dropDate: snapshot.transportGroups[0]?.dropDate || null,
    dropTime: snapshot.transportGroups[0]?.dropTime || null,
    pickupPlaceType: snapshot.transportGroups[0]?.pickupPlaceType ?? null,
    pickupPlaceCustomText: snapshot.transportGroups[0]?.pickupPlaceCustomText || null,
    dropPlaceType: snapshot.transportGroups[0]?.dropPlaceType ?? null,
    dropPlaceCustomText: snapshot.transportGroups[0]?.dropPlaceCustomText || null,
    externalTransfers: snapshot.externalTransfers,
    externalPickupDate: null,
    externalPickupTime: null,
    externalPickupPlaceType: null,
    externalPickupPlaceCustomText: null,
    externalDropDate: null,
    externalDropTime: null,
    externalDropPlaceType: null,
    externalDropPlaceCustomText: null,
    pickupText: '-',
    dropText: '-',
    externalPickupText,
    externalDropText,
    externalPickupDropText: [externalPickupText, externalDropText].filter((value) => value !== '-').join('\n'),
    specialNoteText: normalizeMultilineText(snapshot.specialNote),
    rentalItemsText: snapshot.includeRentalItems ? normalizeMultilineText(snapshot.rentalItemsText) : '-',
    eventText: snapshot.eventNames.length > 0 ? snapshot.eventNames.join(' / ') : '-',
    remarkText: normalizeMultilineText(snapshot.remark),
    basePricePerPersonKrw,
    adjustmentLines:
      snapshot.pricing?.adjustmentLines ??
      (pricingBuckets ? mergeLodgingSelectionDisplayLines(pricingBuckets.addonLines) : []).map((line) => ({
        teamName: null,
        label: getPricingLineLabel(line),
        leadAmountKrw: resolveDisplayLeadAmount(line, pricingCtx),
        formula: formatPricingDetailFormula(line, pricingCtx),
        strikethrough: false,
      })),
    teamPricings: (snapshot.pricing?.teamPricings ?? []).map((row) => ({
      teamOrderIndex: row.teamOrderIndex,
      teamName: row.teamName,
      baseAmountKrw: row.baseAmountKrw ?? basePricePerPersonKrw ?? 0,
      totalAmountKrw: row.totalAmountKrw,
      depositAmountKrw: row.depositAmountKrw,
      balanceAmountKrw: row.balanceAmountKrw,
      securityDepositAmountKrw: row.securityDepositAmountKrw,
      securityDepositUnitKrw: row.securityDepositUnitKrw,
      securityDepositScope: row.securityDepositScope,
    })),
    expandTeamPricingSummaryRows: snapshot.pricing?.expandTeamPricingSummaryRows === true,
    totalPricePerPersonKrw: snapshot.pricing?.totalAmountKrw ?? null,
    depositPricePerPersonKrw: snapshot.pricing?.depositAmountKrw ?? null,
    balancePricePerPersonKrw: snapshot.pricing?.balanceAmountKrw ?? null,
    securityDepositTotalKrw: snapshot.pricing?.securityDepositTotalKrw ?? null,
    securityDepositUnitKrw: snapshot.pricing?.securityDepositUnitKrw ?? null,
    securityDepositScope: snapshot.pricing ? toSecurityDepositScope(snapshot.pricing.securityDepositMode) : '-',
    validUntilDate: snapshot.validUntilDate,
    movementIntensity: snapshot.movementIntensity ?? null,
    overallMovementIntensityColorOverride: snapshot.overallMovementIntensityColorOverride ?? null,
    planStops: snapshot.planStops,
    estimateGuideImagesPerPage: normalizeEstimateGuideImagesPerPage(snapshot.estimateGuideImagesPerPage),
    estimateGuidePageSplits: normalizeEstimateGuidePageSplits(snapshot.estimateGuidePageSplits),
    page3Blocks: [],
  };
}
