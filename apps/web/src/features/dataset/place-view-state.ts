import { useEffect, useState } from 'react';
import { initialFilters, placeColumns, type PlaceFilters } from './place-workspace';
export interface PlaceViewState {
    version: 1;
    filters: PlaceFilters;
    selected: string[];
    mapId: string | null;
    detailId: string | null;
    columns: string[];
    scroll: number;
    tab: 'places' | 'regions';
    layers: string[];
    regionLayerId: string;
    rateFilters: Record<string, string>;
}
export function defaultPlaceView(): PlaceViewState { return { version: 1, filters: { ...initialFilters }, selected: [], mapId: null, detailId: null, columns: [...placeColumns], scroll: 0, tab: 'places', layers: ['places'], regionLayerId: '', rateFilters: { date: '', season: '', roomId: '', currency: '', level: '', rateKind: '' } }; }
export function usePlaceViewState(employeeId: string, scope: string) { const key = `catalog.places.v1:${employeeId}:${scope}`; const [state, setState] = useState<PlaceViewState>(() => { try {
    const stored = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (stored?.version === 1)
        return { ...defaultPlaceView(), ...stored, filters: { ...initialFilters, ...stored.filters } };
}
catch { } return defaultPlaceView(); }); useEffect(() => { try {
    sessionStorage.setItem(key, JSON.stringify(state));
}
catch { } }, [key, state]); return [state, setState] as const; }
