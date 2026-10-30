import { describe, it, expect } from 'vitest';
import { applicableElementFields, elementFieldIssues, pruneElementFields, elementReferenceSelections } from './catalog-element-fields';
import { catalogElementDefinitionSchema } from './catalog-element-definition';
const q = (amount: number | null, unit: string) => ({ mode: 'FIXED', amount, unit });
describe('T02-02A typed fields', () => {
  const examples = [
    ['MEETING', 'START', { counterpartRole: 'GUIDE', meetingTasks: ['HEADCOUNT'], duration: q(0, 'MIN') }],
    ['BOARDING', 'BOARD', { transport: 'TRAIN', boardingSupport: ['LUGGAGE'] }],
    ['MOVEMENT', 'VEHICLE', { routeMode: 'MATCH', vehicleCount: q(2, 'VEHICLE'), fuelEfficiency: q(10, 'KM_PER_L'), distance: q(null, 'KM') }],
    ['MEAL', 'LUNCH', { mealStyle: 'PACKED', mealExecution: 'ON_BOARD', menu: 'UNINTEGRATED' }],
    ['SIGHTSEEING', 'GUIDED', { guideLanguage: 'KO', guideRole: 'LOCAL_GUIDE', ticketRequired: 'YES', ticketType: 'UNINTEGRATED' }],
    ['EXPERIENCE', 'ATV', { locationShape: 'PATH', routeMode: 'MATCH', distance: q(5, 'KM'), sessionMode: 'ROTATION', capacity: q(5, 'PERSON'), sessionDuration: q(20, 'MIN'), participationLimits: [{ metric: 'HEIGHT', operator: 'MIN', amount: 120, unit: 'CM' }] }],
    ['LODGING_PROCEDURE', 'CHECK_IN', { lodgingMode: 'LINKED', procedureTime: 'ACCOMMODATION', earlyProcedure: 'REFERENCE' }],
    ['OVERNIGHT', 'STAY', { lodgingMode: 'CONDITIONS', lodgingLevel: 'LV3', billingBasis: 'NIGHT', nights: q(1, 'NIGHT'), stayBoundary: 'RELATIVE', stayStartDay: q(-1, 'DAY') }],
    ['FREE_REST', 'REST', { endMode: 'CONNECTED', rejoinRequired: 'YES', rejoinLocation: { mode: 'NEXT_START' } }],
    ['WAITING', 'GROUP_REJOIN', { endMode: 'CLOCK', endClock: '23:40', delayThreshold: q(null, 'MIN') }],
  ] as const;
  for (const [type, action, fields] of examples) it(`${type} accepts structured own fields without actual assignments`, () => {
    expect(catalogElementDefinitionSchema.safeParse({ schemaVersion: 1, type, action, participation: 'INHERIT', note: '', fields }).success).toBe(true);
  });
  it('does not mix fields, units or assignments between types', () => {
    for (const fields of [{ vehicleCount: q(1, 'VEHICLE') }, { duration: q(10, 'MNT') }, { duration: { mode: 'DEFERRED', amount: 0 } }, { actualTravelers: ['person'] }, { startLocation: { mode: 'FIXED', id: 'place', latitude: 1 } }, { resources: [{ kind: 'GUIDE', quantity: q(-1, 'COUNT') }] }]) expect(elementFieldIssues('MEAL', 'LUNCH', fields).length).toBeGreaterThan(0);
  });
  it('preserves zero and missing amount as different states', () => { expect(elementFieldIssues('MEAL', 'LUNCH', { duration: q(0, 'MIN') })).toEqual([]); expect(elementFieldIssues('MEAL', 'LUNCH', { duration: q(null, 'MIN') })).toEqual([]); expect(q(0, 'MIN')).not.toEqual(q(null, 'MIN')); });
  it('removes incompatible conditional values without changing common fields', () => {
    const fields = { duration: q(30, 'MIN'), locationShape: 'FIXED', sessionMode: 'SINGLE', capacity: q(5, 'PERSON'), distance: q(20, 'KM') };
    expect(pruneElementFields('EXPERIENCE', 'ATV', fields)).toEqual({ duration: q(30, 'MIN'), locationShape: 'FIXED', sessionMode: 'SINGLE' });
    expect(pruneElementFields('EXPERIENCE', 'ATV', { locationShape: 'FIXED', routeMode: 'REGISTERED', routeId: 'old-route' })).toEqual({ locationShape: 'FIXED' });
    expect(pruneElementFields('MEAL', 'LUNCH', fields)).toEqual({ duration: q(30, 'MIN') });
  });
  it('guided, vehicle and session controls are conditional', () => {
    const keys = (type: string, action: string, fields = {}) => applicableElementFields(type, action, fields).map(f => f.key);
    expect(keys('MOVEMENT', 'WALK')).not.toContain('fuelEfficiency'); expect(keys('SIGHTSEEING', 'FREE')).not.toContain('guideLanguage'); expect(keys('EXPERIENCE', 'ATV')).not.toContain('capacity');
  });
  it('rejects contradicting, duplicate or mismatched limits', () => {
    for (const rows of [[{ metric: 'AGE', operator: 'MIN', amount: 18, unit: 'CM' }], [{ metric: 'AGE', operator: 'MIN', amount: 18, unit: 'YEAR' }, { metric: 'AGE', operator: 'MAX', amount: 12, unit: 'YEAR' }], [{ metric: 'AGE', operator: 'MIN', amount: 18, unit: 'YEAR' }, { metric: 'AGE', operator: 'MIN', amount: 18, unit: 'YEAR' }]]) expect(elementFieldIssues('EXPERIENCE', 'ATV', { participationLimits: rows }).length).toBeGreaterThan(0);
  });
  it('rejects impossible local clocks and unknown external IDs', () => { expect(elementFieldIssues('WAITING', 'GROUP_REJOIN', { endMode: 'CLOCK', endClock: '24:00' }).length).toBeGreaterThan(0); expect(elementFieldIssues('MEAL', 'LUNCH', { mealProvider: 'invented-supplier' }).length).toBeGreaterThan(0); });
  it('extracts stable catalog and lodging references only', () => { expect(elementReferenceSelections({ startLocation: { mode: 'FIXED', id: 'p1' }, endLocation: { mode: 'REGION', id: 'r1' }, accommodationId: 'a1', roomOptionId: 'o1', mealProvider: 'UNINTEGRATED' })).toEqual([{ fieldPath: 'elementDefinition.fields.startLocation', kind: 'PLACE', id: 'p1' }, { fieldPath: 'elementDefinition.fields.endLocation', kind: 'REGION', id: 'r1' }, { fieldPath: 'elementDefinition.fields.accommodationId', kind: 'ACCOMMODATION', id: 'a1' }, { fieldPath: 'elementDefinition.fields.roomOptionId', kind: 'ROOM_OPTION', id: 'o1' }]); });
});
