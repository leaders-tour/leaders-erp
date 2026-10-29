import { gql, useLazyQuery, useQuery } from '@apollo/client';
import type { WorkspaceSource } from './place-workspace';
export const PLACE_WORKSPACE = gql `query CatalogPlaceWorkspace{catalogPlaceWorkspace}`;
export const PARENT_PLACE_PREVIEW = gql `query CatalogParentPlacePreview($parentId:ID!,$current:JSON!){catalogParentPlacePreview(parentId:$parentId,current:$current)}`;
export const ACCOMMODATION_EVIDENCE = gql `query CatalogAccommodationEvidence($id:ID!,$filters:JSON!){catalogAccommodationEvidence(id:$id,filters:$filters)}`;
export interface PlaceWorkspace {
    places: WorkspaceSource[];
    regions: WorkspaceSource[];
    accommodations: Array<{
        id: string;
        name: string;
        region: string;
        destination: string;
    }>;
}
export function usePlaceWorkspace() { return useQuery<{
    catalogPlaceWorkspace: PlaceWorkspace;
}>(PLACE_WORKSPACE, { fetchPolicy: 'network-only' }); }
export function useParentPlacePreview() { return useLazyQuery(PARENT_PLACE_PREVIEW, { fetchPolicy: 'network-only' }); }
export function useAccommodationEvidence() { return useLazyQuery(ACCOMMODATION_EVIDENCE, { fetchPolicy: 'network-only' }); }
