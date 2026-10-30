import {placeValues, type WorkspaceSource} from './place-workspace';

// Carry reusable values into a new identity, never the previous point or its adoption proof.
export function nextPlaceDraftValues(source: WorkspaceSource) {
    const values = placeValues(source);
    return {
        ...values,
        name: '', displayName: null, internalNote: null,
        latitude: null, longitude: null,
        coordinateProvenance: {origin: 'UNKNOWN', sourceId: null, note: null},
        countryOrigin: 'DIRECT', countryParent: null, accommodationParent: null,
        classification: {mode: values.parentPlaceId ? 'EXCEPTION' : 'DIRECT', parentId: null, parentVersion: null},
    };
}
