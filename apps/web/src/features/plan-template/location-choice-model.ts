import { formatLocationNameInline, normalizeLocationNameLines } from '../location/display';
import type { PlanStopRowBase } from '../plan/plan-stop-row';
import {
  findMultiDayBlockConnection,
  findSegment,
  getConsumedRouteDayCount,
  getDefaultMultiDayBlockConnectionVersionId,
  getDefaultVersionId,
  type LocationOption,
  type MultiDayBlockConnectionOption,
  type RouteSelection,
  type SegmentOption,
} from './route-autofill';

export interface LocationChoice {
  location: LocationOption;
  regionName: string;
  row: PlanStopRowBase | undefined;
  nextLocations: Array<Pick<LocationOption, 'id' | 'name'>> | undefined;
  isLastDay: boolean;
}

export type ChoiceDifference = '식사' | '시간' | '일정' | '숙박' | '다음 목적지';

export interface LocationChoiceGroup {
  key: string;
  name: string;
  choices: LocationChoice[];
  differences: ChoiceDifference[];
}

/** Same selection rules as the builder. Grouping must never replace a stored ID. */
export function appendLocationChoice(
  route: RouteSelection[],
  location: LocationOption,
  segments: SegmentOption[],
  connections: MultiDayBlockConnectionOption[],
): RouteSelection[] {
  const stop: RouteSelection = {
    kind: 'LOCATION',
    locationId: location.id,
    locationVersionId: getDefaultVersionId(location),
  };
  const lastStop = route[route.length - 1];
  if (!lastStop) return [stop];
  if (lastStop.kind === 'MULTI_DAY_BLOCK') {
    const connection = findMultiDayBlockConnection(connections, lastStop.multiDayBlockId, location.id);
    return [...route, {
      ...stop,
      multiDayBlockConnectionId: connection?.id,
      multiDayBlockConnectionVersionId: getDefaultMultiDayBlockConnectionVersionId(connection) || undefined,
    }];
  }
  const segment = findSegment(segments, lastStop.locationId ?? '', location.id);
  return [...route, { ...stop, segmentId: segment?.id, segmentVersionId: undefined }];
}

export function buildLocationChoices(input: {
  options: LocationOption[];
  selectedRoute: RouteSelection[];
  segments: SegmentOption[];
  connections: MultiDayBlockConnectionOption[];
  regionNames: ReadonlyMap<string, string>;
  totalDays: number;
  buildRows: (route: RouteSelection[]) => PlanStopRowBase[];
  getNextLocations: (route: RouteSelection[]) => LocationOption[];
}): LocationChoice[] {
  const dayIndex = getConsumedRouteDayCount(input.selectedRoute);
  return input.options.map((location) => {
    const route = appendLocationChoice(input.selectedRoute, location, input.segments, input.connections);
    return {
      location,
      regionName: input.regionNames.get(location.regionId) ?? '',
      // Includes the same date, flight, season and final-day adjustments as selection.
      row: input.buildRows(route).filter((row) => row.rowType !== 'EXTERNAL_TRANSFER')[dayIndex],
      nextLocations: input.getNextLocations(route),
      isLastDay: getConsumedRouteDayCount(route) >= input.totalDays,
    };
  });
}

function normalize(value: string): string {
  return value.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('ko');
}

function placeNameParts(name: LocationOption['name']): string[] {
  return normalizeLocationNameLines(name)
    .flatMap((line) => line.split('/'))
    .map((part) => normalize(part).replace(/\s+/g, ''))
    .filter(Boolean);
}

export function getChoiceDifferences(choices: LocationChoice[]): ChoiceDifference[] {
  // Compare what is displayed; line endings and surrounding spaces are not a different itinerary.
  const text = (value: string | undefined) => (value ?? '').normalize('NFC').replace(/\r\n?/g, '\n').split('\n').map((line) => line.trim()).join('\n');
  const fields: Array<[ChoiceDifference, (choice: LocationChoice) => string]> = [
    ['식사', (choice) => text(choice.row?.mealCellText)],
    ['시간', (choice) => text(choice.row?.timeCellText)],
    ['일정', (choice) => text(choice.row?.scheduleCellText)],
    ['숙박', (choice) => text(choice.row?.lodgingCellText)],
    ['다음 목적지', (choice) => choice.isLastDay ? 'last-day' : JSON.stringify(choice.nextLocations?.map((location) => location.id).sort()) ?? 'unknown'],
  ];
  return fields.filter(([, read]) => new Set(choices.map(read)).size > 1).map(([label]) => label);
}

export function groupLocationChoices(choices: LocationChoice[]): LocationChoiceGroup[] {
  const groups = new Map<string, LocationChoiceGroup>();
  for (const choice of choices) {
    // Whitespace and slash/array formatting affect display grouping only.
    // Keep stop order and original IDs; do not guess geographic aliases.
    const parts = placeNameParts(choice.location.name);
    const key = parts.length ? JSON.stringify(parts) : choice.location.id;
    let group = groups.get(key);
    if (!group) {
      group = { key, name: formatLocationNameInline(choice.location.name) || '이름 미등록', choices: [], differences: [] };
      groups.set(key, group);
    }
    group.choices.push(choice);
  }
  return Array.from(groups.values(), (group) => ({ ...group, differences: getChoiceDifferences(group.choices) }));
}

export function filterLocationChoiceGroups(groups: LocationChoiceGroup[], query: string): LocationChoiceGroup[] {
  const terms = normalize(query).split(' ').filter(Boolean);
  if (terms.length === 0) return groups;
  return groups.flatMap((group) => {
    const choices = group.choices.filter((choice) => {
      const text = normalize([
        group.name, choice.regionName, choice.row?.mealCellText, choice.row?.timeCellText,
        choice.row?.scheduleCellText, choice.row?.lodgingCellText,
        placeNameParts(choice.location.name).join(' / '),
        ...(choice.nextLocations ?? []).map((location) => formatLocationNameInline(location.name)),
      ].join(' '));
      return terms.every((term) => text.includes(term));
    });
    // Keep differences from the whole group even when search shows just one option.
    return choices.length ? [{ ...group, choices }] : [];
  });
}
