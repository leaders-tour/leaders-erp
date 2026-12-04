import { gql, useMutation, useQuery } from '@apollo/client';

export type CatalogSourceKind = 'REGION' | 'PLACE' | 'ROUTE' | 'ELEMENT' | 'BLOCK' | 'JOURNEY';
export interface CatalogContentVersion {
  id: string;
  sourceKind: CatalogSourceKind;
  sourceEntityId: string;
  number: number;
  schemaVersion: number;
  content: Record<string, unknown>;
  contentHash: string;
  origin: 'CURRENT_STATE_BASELINE' | 'EXPLICIT_CHECKPOINT';
  reason: string;
  sourceUpdatedAt: string;
  recordedAt: string;
}
export interface CatalogContentSource {
  kind: CatalogSourceKind;
  entityId: string;
  currentVersionNumber: number;
  currentVersion: CatalogContentVersion;
  usageStatus: 'ACTIVE' | 'INACTIVE';
  draftCompleteness: 'INCOMPLETE' | 'READY';
  temporaryApproval: 'UNREVIEWED' | 'TEMPORARILY_APPROVED';
  revision: number;
  legacyContentMatchesCurrent: boolean;
  legacyBaseMatchesCurrent: boolean;
  createdAt: string;
  updatedAt: string;
}

export const CATALOG_HISTORY_TARGET = gql`
  query HistoryTarget($kind: CatalogSourceKind!, $id: ID!) {
    catalogHistoryTarget(kind: $kind, id: $id)
  }
`;

const VERSION_FIELDS = gql`
  fragment CatalogImmutableVersionFields on CatalogContentVersion {
    id sourceKind sourceEntityId number schemaVersion content contentHash origin reason sourceUpdatedAt recordedAt
  }
`;
export const SOURCE_FIELDS = gql`
  ${VERSION_FIELDS}
  fragment CatalogContentSourceFields on CatalogContentSource {
    kind entityId currentVersionNumber usageStatus draftCompleteness temporaryApproval revision
    legacyContentMatchesCurrent legacyBaseMatchesCurrent createdAt updatedAt
    currentVersion { ...CatalogImmutableVersionFields }
  }
`;
export const CATALOG_CONTENT_SOURCE = gql`
  ${SOURCE_FIELDS}
  query CatalogContentSource($kind: CatalogSourceKind!, $entityId: ID!) {
    catalogContentSource(kind: $kind, entityId: $entityId) { ...CatalogContentSourceFields }
  }
`;
export const CATALOG_CONTENT_VERSION = gql`
  ${VERSION_FIELDS}
  query CatalogContentVersion($kind: CatalogSourceKind!, $entityId: ID!, $number: Int!) {
    catalogContentVersion(kind: $kind, entityId: $entityId, number: $number) { ...CatalogImmutableVersionFields }
  }
`;
export const CAPTURE_VERSION = gql`
  ${SOURCE_FIELDS}
  mutation CaptureCatalogSourceVersion($input: CaptureCatalogSourceInput!) {
    captureCatalogSourceVersion(input: $input) { ...CatalogContentSourceFields }
  }
`;
export const UPDATE_LIFECYCLE = gql`
  ${SOURCE_FIELDS}
  mutation UpdateCatalogSourceLifecycle($input: CatalogSourceLifecycleInput!) {
    updateCatalogSourceLifecycle(input: $input) { ...CatalogContentSourceFields }
  }
`;

// Opt-in hooks for P02 consumers. Existing editing screens remain on the legacy
// contract until their explicit P02.7/P02.8 migration; reads never create versions.
export function useCatalogContentSource(kind: CatalogSourceKind, entityId: string | null) {
  return useQuery<{ catalogContentSource: CatalogContentSource | null }>(CATALOG_CONTENT_SOURCE, {
    variables: { kind, entityId }, skip: !entityId, fetchPolicy: 'network-only',
  });
}
export function useCatalogContentVersion(kind: CatalogSourceKind, entityId: string | null, number: number | null) {
  return useQuery<{ catalogContentVersion: CatalogContentVersion | null }>(CATALOG_CONTENT_VERSION, {
    variables: { kind, entityId, number }, skip: !entityId || number == null,
  });
}
export function useCaptureCatalogSourceVersion() {
  return useMutation<{ captureCatalogSourceVersion: CatalogContentSource }, { input: {
    kind: CatalogSourceKind; entityId: string; expectedVersionNumber: number | null; reason: string;
  } }>(CAPTURE_VERSION, { refetchQueries: ['CatalogContentSource'], awaitRefetchQueries: true });
}
export function useUpdateCatalogSourceLifecycle() {
  return useMutation<{ updateCatalogSourceLifecycle: CatalogContentSource }, { input: {
    kind: CatalogSourceKind; entityId: string; expectedRevision: number; reason: string;
    usageStatus?: CatalogContentSource['usageStatus'];
    draftCompleteness?: CatalogContentSource['draftCompleteness'];
    temporaryApproval?: CatalogContentSource['temporaryApproval'];
  } }>(UPDATE_LIFECYCLE, { refetchQueries: ['CatalogContentSource'], awaitRefetchQueries: true });
}
