import { gql, useMutation, useQuery } from '@apollo/client';
import { SOURCE_FIELDS, type CatalogContentSource, type CatalogContentVersion, type CatalogSourceKind } from './catalog-version-hooks';
export type CatalogPlacementRole = 'SET_MEMBER' | 'BLOCK_ELEMENT' | 'JOURNEY_BLOCK' | 'CONNECTION_ROUTE';
export interface CatalogPlacementField {
  fieldKey: 'NAME' | 'CUSTOMER_TEXT' | 'DURATION' | 'COST' | 'START_TIME' | 'PARTICIPANTS' | 'RESOURCES';
  adoptionState: 'UNRESOLVED' | 'ADOPTED';
  adoptedVersionNumber: number | null;
  sourceFieldPath: string | null;
  adoptedValue: unknown;
  hasOverride: boolean;
  overrideValue: unknown;
}
export interface CatalogVersionPlacement {
  ownerKind: CatalogSourceKind;
  ownerEntityId: string;
  parentVersionNumber: number;
  placementId: string;
  role: CatalogPlacementRole;
  childKind: CatalogSourceKind;
  childEntityId: string;
  childVersionNumber: number;
  childVersion: CatalogContentVersion;
  orderIndex: number;
  dayOffset: number;
  fromPlacementId: string | null;
  toPlacementId: string | null;
  fields: CatalogPlacementField[];
}
export interface CatalogVersionPlacementInput {
  clientKey: string;
  placementId: string | null;
  role: CatalogPlacementRole;
  childKind: CatalogSourceKind;
  childEntityId: string;
  childVersionNumber: number;
  dayOffset: number;
  fromKey: string | null;
  toKey: string | null;
  fields: Array<Pick<CatalogPlacementField, 'fieldKey' | 'adoptedVersionNumber' | 'sourceFieldPath' | 'hasOverride'> & { overrideValue?: unknown }>;
}
export const CATALOG_VERSION_PLACEMENTS = gql`
  query CatalogVersionPlacements($kind: CatalogSourceKind!, $entityId: ID!, $number: Int!) {
    catalogVersionPlacements(kind: $kind, entityId: $entityId, number: $number) {
      ownerKind ownerEntityId parentVersionNumber placementId role childKind childEntityId childVersionNumber
      orderIndex dayOffset fromPlacementId toPlacementId
      childVersion { id sourceKind sourceEntityId number schemaVersion content contentHash origin reason sourceUpdatedAt recordedAt }
      fields { fieldKey adoptionState adoptedVersionNumber sourceFieldPath adoptedValue hasOverride overrideValue }
    }
  }
`;
export const SAVE_VERSION_PLACEMENTS = gql`
  ${SOURCE_FIELDS}
  mutation SaveCatalogVersionPlacements($input: SaveCatalogPlacementsInput!) {
    saveCatalogVersionPlacements(input: $input) { ...CatalogContentSourceFields }
  }
`;
export function useCatalogVersionPlacements(kind: CatalogSourceKind, entityId: string | null, number: number | null) {
  return useQuery<{ catalogVersionPlacements: CatalogVersionPlacement[] }>(CATALOG_VERSION_PLACEMENTS, {
    variables: { kind, entityId, number }, skip: !entityId || number == null,
  });
}
export function useSaveCatalogVersionPlacements() {
  return useMutation<{ saveCatalogVersionPlacements: CatalogContentSource }, { input: {
    kind: 'ELEMENT' | 'BLOCK' | 'JOURNEY'; entityId: string; expectedVersionNumber: number; reason: string;
    placements: CatalogVersionPlacementInput[];
  } }>(SAVE_VERSION_PLACEMENTS, { refetchQueries: ['CatalogContentSource', 'CatalogVersionPlacements'], awaitRefetchQueries: true });
}
