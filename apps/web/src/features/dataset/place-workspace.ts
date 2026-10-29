export interface WorkspaceSource {
    id: string;
    entityId: string;
    kind: 'PLACE' | 'REGION';
    version: number;
    revision: number;
    usageStatus: string;
    content: Record<string, any>;
}
export interface PlaceFilters {
    search: string;
    country: string;
    regionId: string;
    type: string;
    coordinates: string;
    accommodation: string;
    status: string;
    selectedOnly: boolean;
    sort: string;
    descending: boolean;
    page: number;
}
export const initialFilters: PlaceFilters = { search: '', country: '', regionId: '', type: '', coordinates: '', accommodation: '', status: '', selectedOnly: false, sort: 'name', descending: false, page: 1 };
export const placeColumns = ['name', 'id', 'type', 'country', 'regions', 'coordinates', 'accommodation'] as const;
export function placeCoordinateState(content:Record<string,any>){if(content.latitude==null||content.longitude==null)return 'MISSING';return Number.isFinite(content.latitude)&&Number.isFinite(content.longitude)&&Math.abs(content.latitude)<=90&&Math.abs(content.longitude)<=180?'PRESENT':'INVALID';}
export function filterPlaceSources(rows: WorkspaceSource[], regions: WorkspaceSource[], filters: PlaceFilters, selected: string[]) {
    const names = new Map(regions.map(row => [row.id, [row.content.name, ...(row.content.aliases ?? [])].join(' ')]));
    const keyword = filters.search.trim().toLocaleLowerCase();
    return rows.filter(row => {
        const value = row.content, ids = (value.placeRegions ?? []).map((r: any) => r.regionId);
        return (!keyword || [row.id, value.code, value.name, value.otherTypeLabel, ...ids.map((id: string) => names.get(id))].join(' ').toLocaleLowerCase().includes(keyword)) && (!filters.country || value.country === filters.country) && (!filters.regionId || ids.includes(filters.regionId)) && (!filters.type || value.placeType === filters.type) && (!filters.status || row.usageStatus === filters.status) && (!filters.coordinates || filters.coordinates===placeCoordinateState(value)) && (!filters.accommodation || (filters.accommodation === 'LINKED' ? !!value.accommodationId : filters.accommodation==='UNLINKED'?!value.accommodationId:value.accommodationId===filters.accommodation)) && (!filters.selectedOnly || selected.includes(row.id));
    }).sort((a, b) => { const value = (r: WorkspaceSource) => filters.sort === 'id' ? r.id : String(r.content[filters.sort] ?? ''); const compared = value(a).localeCompare(value(b), 'ko', { numeric: true }) || a.id.localeCompare(b.id); return filters.descending ? -compared : compared; });
}
export function placeValues(source: WorkspaceSource | null) { const c = source?.content ?? {}; return { name: c.name ?? '', placeType: c.placeType ?? 'MEETING', otherTypeLabel: c.otherTypeLabel ?? null, country: c.country ?? 'Mongolia', parentPlaceId: c.parentPlaceId ?? null, regionIds: (c.placeRegions ?? []).map((r: any) => r.regionId), accommodationId: c.accommodationId ?? null, lodgingRole: c.lodgingRole ?? null, latitude: c.latitude ?? null, longitude: c.longitude ?? null, displayName: c.displayName ?? null, internalNote: c.internalNote ?? null, coordinateProvenance: c.coordinateProvenance ?? { origin: 'UNKNOWN', sourceId: null, note: null }, classification: c.classification ?? { mode: source?'UNKNOWN':'DIRECT', parentId: null, parentVersion: null }, countryOrigin: c.countryOrigin ?? (source?'UNKNOWN':'DIRECT'), countryParent: c.countryParent ?? null, accommodationParent: c.accommodationParent ?? null }; }
export function regionValues(source: WorkspaceSource | null) { const c = source?.content ?? {}; return { name: c.name ?? '', country: c.country ?? 'Mongolia', description: c.description ?? null, aliases: c.aliases ?? [], parentRegionId: c.parentRegionId ?? null, fieldRegionKeys: c.fieldRegionKeys ?? [] }; }
// The caller owns this draft. Registering a place only returns a selected ID; it never saves the parent.
export interface PlaceReturnContext {
    version: 1;
    employeeId: string;
    scope: string;
    target: 'ELEMENT' | 'BLOCK';
    returnTo: string;
    draft: unknown;
    selectedPlaceId?: string;
    cancelled?: boolean;
    createdAt: number;
}
export function validPlaceReturnContext(value: unknown, employeeId: string): value is PlaceReturnContext { const c = value as PlaceReturnContext; return !!c && c.version === 1 && c.employeeId === employeeId && ['ELEMENT', 'BLOCK'].includes(c.target) && typeof c.scope === 'string' && c.scope.length < 200 && typeof c.createdAt === 'number' && Date.now() - c.createdAt < 24 * 60 * 60 * 1000 && ['/dataset/workspace', '/dataset/elements', '/dataset/blocks'].some(path => c.returnTo === path || c.returnTo.startsWith(path + '?')); }
export function createPlaceReturnContext(context: Omit<PlaceReturnContext, 'version' | 'createdAt'>) { const token = crypto.randomUUID(); sessionStorage.setItem('catalog.placeReturn:' + token, JSON.stringify({ ...context, version: 1, createdAt: Date.now() })); return token; }
export function readPlaceReturnContext(token: string, employeeId: string) { try {
    const c = JSON.parse(sessionStorage.getItem('catalog.placeReturn:' + token) ?? 'null');
    return validPlaceReturnContext(c, employeeId) ? c : null;
}
catch {
    return null;
} }
export function finishPlaceReturn(token: string, employeeId: string, selectedPlaceId?: string) { const context = readPlaceReturnContext(token, employeeId); if (!context)
    throw Error('호출 문맥이 만료되었거나 소유자가 다릅니다.'); const result = { ...context, ...(selectedPlaceId ? { selectedPlaceId, cancelled: false } : { cancelled: true }) }; sessionStorage.setItem('catalog.placeReturn:' + token, JSON.stringify(result)); const url = new URL(context.returnTo, window.location.origin); url.searchParams.set('placeReturn', token); return url.pathname + url.search; }

export function parsePlaceCoordinatePair(raw:string){const parts=raw.trim().split(/[ ,]+/);if(parts.length!==2||parts.some(value=>!value.trim()))return null;const latitude=Number(parts[0]),longitude=Number(parts[1]);return placeCoordinateState({latitude,longitude})==='PRESENT'?{latitude,longitude}:null;}
