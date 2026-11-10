import { gql, useLazyQuery, useQuery } from '@apollo/client';
export const TELEMETRY_WORKSPACE = gql `query CatalogTelemetryWorkspace($filters:JSON!){catalogTelemetryWorkspace(filters:$filters)}`;
export const TELEMETRY_PREVIEW = gql `query CatalogTelemetryPreview($input:JSON!){catalogTelemetryPreview(input:$input)}`;
export const TELEMETRY_IMPORT_PREVIEW = gql `query CatalogTelemetryImportPreview($input:JSON!){catalogTelemetryImportPreview(input:$input)}`;
export const TELEMETRY_HISTORY = gql `query CatalogTelemetryHistory($input:JSON!){catalogTelemetryHistory(input:$input)}`;
export const TELEMETRY_ESTIMATE = gql `query CatalogTelemetryEstimate($routeId:ID!,$filters:JSON){catalogTelemetryEstimate(routeId:$routeId,filters:$filters)}`;
const ROUTE_REPRESENTATIVES = gql`query CatalogTelemetryRouteRepresentatives($routeIds: [ID!]!) {
    catalogTelemetryRouteRepresentatives(routeIds: $routeIds)
}`;
export function useTelemetryRouteRepresentatives(routeIds: string[]) {
    return useQuery(ROUTE_REPRESENTATIVES, { variables: { routeIds }, skip: !routeIds.length, fetchPolicy: 'network-only' });
}
export function useTelemetryWorkspace(filters: Record<string, unknown>) { return useQuery(TELEMETRY_WORKSPACE, { variables: { filters }, fetchPolicy: 'network-only' }); }
export function useTelemetryPreview() { return useLazyQuery(TELEMETRY_PREVIEW, { fetchPolicy: 'network-only' }); }
export function useTelemetryImportPreview() { return useLazyQuery(TELEMETRY_IMPORT_PREVIEW, { fetchPolicy: 'network-only' }); }
export function useTelemetryHistory() { return useLazyQuery(TELEMETRY_HISTORY, { fetchPolicy: 'network-only' }); }
export function useTelemetryEstimate() { return useLazyQuery(TELEMETRY_ESTIMATE, { fetchPolicy: 'network-only' }); }
export function telemetryInstant(value: string): number | null { if (!value.trim())
    return null; if (!/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) || !Number.isFinite(Date.parse(value)))
    throw Error('시각에 시간대가 필요합니다. 예: 2026-10-29T10:00:00+09:00'); return Date.parse(value); }
export function telemetryOptionalNumber(value: string): number | null { if (!value.trim())
    return null; const n = Number(value); if (!Number.isFinite(n) || n < 0)
    throw Error('0 이상의 숫자를 입력해주세요. 빈칸은 미확인입니다.'); return n; }
