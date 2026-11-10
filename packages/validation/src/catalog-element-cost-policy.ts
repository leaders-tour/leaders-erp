/** Cost entry is supported for these element types; stored costs on other types remain valid data. */
export function elementCostEntryEnabled(type: string): boolean {
  return ['MOVEMENT', 'MEAL', 'SIGHTSEEING', 'EXPERIENCE', 'OVERNIGHT'].includes(type);
}
