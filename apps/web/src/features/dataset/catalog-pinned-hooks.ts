import { gql, useMutation, useQuery } from '@apollo/client';
import { SOURCE_FIELDS, type CatalogContentSource, type CatalogSourceKind } from './catalog-version-hooks';
export interface CatalogPinnedField {
  fieldKey: string; state: 'RESOLVED' | 'UNRESOLVED'; origin: 'OVERRIDE' | 'ADOPTED' | 'UNRESOLVED';
  value: unknown; adoptionState: 'ADOPTED' | 'UNRESOLVED'; adoptedVersionNumber: number | null;
  sourceFieldPath: string | null; adoptedValue: unknown; hasOverride: boolean; overrideValue: unknown;
}
export interface CatalogPinnedNode {
  nodeKey: string; parentNodeKey: string | null; placementPath: string[]; placementId: string | null;
  kind: CatalogSourceKind; entityId: string; versionNumber: number; content: Record<string, unknown>; contentHash: string;
  role: string | null; orderIndex: number; dayOffset: number; absoluteDayOffset: number; dayCount: number;
  fromNodeKey: string | null; toNodeKey: string | null; references: unknown[]; fields: CatalogPinnedField[];
}
export interface CatalogPinnedVersion {
  kind: CatalogSourceKind; entityId: string; versionNumber: number; complete: boolean; nodes: CatalogPinnedNode[];
  issues: Array<{ code: string; message: string; placementPath: string[]; fieldPath: string | null }>;
}
export const CATALOG_PINNED_VERSION = gql`
  query CatalogPinnedVersion($kind: CatalogSourceKind!, $entityId: ID!, $number: Int!) {
    catalogPinnedVersion(kind: $kind, entityId: $entityId, number: $number) {
      kind entityId versionNumber complete
      nodes {
        nodeKey parentNodeKey placementPath placementId kind entityId versionNumber content contentHash role
        orderIndex dayOffset absoluteDayOffset dayCount fromNodeKey toNodeKey references
        fields { fieldKey state origin value adoptionState adoptedVersionNumber sourceFieldPath adoptedValue hasOverride overrideValue }
      }
      issues { code message placementPath fieldPath }
    }
  }
`;
export const SAVE_SOURCE_CONTENT = gql`
  ${SOURCE_FIELDS}
  mutation SaveCatalogSourceContent($input: SaveCatalogSourceContentInput!) {
    saveCatalogSourceContent(input: $input) { ...CatalogContentSourceFields }
  }
`;
export const ADOPT_PLACEMENT_LATEST = gql`
  ${SOURCE_FIELDS}
  mutation AdoptCatalogPlacementLatest($input: AdoptCatalogPlacementLatestInput!) {
    adoptCatalogPlacementLatest(input: $input) { ...CatalogContentSourceFields }
  }
`;
export function useCatalogPinnedVersion(target: { kind: CatalogSourceKind; entityId: string; number: number } | null) {
  return useQuery<{ catalogPinnedVersion: CatalogPinnedVersion }>(CATALOG_PINNED_VERSION, {
    variables: target ?? { kind: 'ELEMENT', entityId: '', number: 1 }, skip: target === null,
    notifyOnNetworkStatusChange: true,
  });
}
export function useSaveCatalogSourceContent() {
  return useMutation<{ saveCatalogSourceContent: CatalogContentSource }, { input: {
    kind: CatalogSourceKind; entityId: string; expectedVersionNumber: number; reason: string;
    values: Record<string, string | number | boolean | null>;
  } }>(SAVE_SOURCE_CONTENT, { refetchQueries: ['CatalogContentSource'], awaitRefetchQueries: true });
}
export function useAdoptCatalogPlacementLatest() {
  return useMutation<{ adoptCatalogPlacementLatest: CatalogContentSource }, { input: {
    kind: CatalogSourceKind; entityId: string; expectedVersionNumber: number; reason: string;
    targets: Array<{ placementId: string; expectedLatestVersionNumber: number }>;
  } }>(ADOPT_PLACEMENT_LATEST, { refetchQueries: ['CatalogContentSource'], awaitRefetchQueries: true });
}
