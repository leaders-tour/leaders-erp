import { describe, it, expect } from 'vitest';
import { ELEMENT_ACTION_TYPES, catalogElementDefinitionSchema, catalogElementSaveSchema, legacyElementTypeSuggestion } from './catalog-element-definition';
describe('element action definitions', () => {
  for (const [type, definition] of Object.entries(ELEMENT_ACTION_TYPES)) it(`${type} accepts only one of its registered actions`, () => {
    for (const action of Object.keys(definition.actions)) expect(catalogElementDefinitionSchema.safeParse({ schemaVersion: 1, type, action, participation: 'INHERIT', note: '' }).success).toBe(true);
    for (const action of [['BOARD', 'ALIGHT'], 'CHECK_IN,CHECK_OUT', 'UNKNOWN']) expect(catalogElementDefinitionSchema.safeParse({ schemaVersion: 1, type, action, participation: 'INHERIT', note: '' }).success).toBe(false);
  });
  it('does not turn legacy transfer or mixed into an arbitrary action', () => {
    expect(legacyElementTypeSuggestion('TRANSFER')).toBeNull(); expect(legacyElementTypeSuggestion('MIXED')).toBeNull();
    expect(legacyElementTypeSuggestion('MEAL')).toBe('MEAL');
  });
  it('rejects actual travelers, approvals, usage status and test inputs at source boundary', () => {
    const input = { kind: 'ELEMENT', entityId: null, expectedVersionNumber: null, reason: '등록', values: { name: '테스트', customerText: null, defaultPlaceId: null, definition: { schemaVersion: 1, type: 'BOARDING', action: 'BOARD', participation: 'INHERIT', note: '' } } };
    expect(catalogElementSaveSchema.safeParse(input).success).toBe(true);
    for (const field of ['travelers', 'usageStatus', 'temporaryApproval', 'testValues']) expect(catalogElementSaveSchema.safeParse({ ...input, values: { ...input.values, [field]: [] } }).success).toBe(false);
  });
});
