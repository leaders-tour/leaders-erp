import { DomainError } from '../../lib/errors';
import type { TelemetryRawEvent, TelemetryPoint } from '@tour/domain';
const number = (value: unknown) => { const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN; return Number.isFinite(n) ? n : null; };
const text = (value: unknown) => typeof value === 'string' && value ? value : null;
/** Verified against leadersteps/supabase/schema.sql. No provider/client ID is treated as a hardware ID. */
export function adaptLeaderstepsEvidence(input: {
    visits: Record<string, unknown>[];
    logs: Record<string, unknown>[];
    projects?: Record<string, unknown>[];
}) {
    if (!Array.isArray(input.visits) || !Array.isArray(input.logs) || input.visits.length > 20 || input.logs.length > 4000 || input.projects !== undefined && (!Array.isArray(input.projects) || input.projects.length > 20))
        throw new DomainError('LIMIT_EXCEEDED', '한 번에 방문20개/GPS4000개까지 원천 범위를 나눠주세요.');
    return input.visits.map(visit => {
        const eventId = text(visit.id), projectId = text(visit.project_id), sourceUserId = text(visit.user_id);
        if (!eventId || !projectId || !sourceUserId)
            throw new DomainError('SOURCE_CONTRACT_MISSING', '방문 원천의 id/project_id/user_id가 필요합니다.');
        const points: TelemetryPoint[] = input.logs.filter(row => row.project_id === projectId && row.user_id === sourceUserId).map(row => { const id = text(row.client_id); if (!id)
            throw new DomainError('SOURCE_CONTRACT_MISSING', 'GPS 원천 client_id가 없습니다.'); return { eventId: id, at: number(row.timestamp), lat: number(row.lat), lng: number(row.lng), accuracyM: number(row.accuracy), deviceId: null, sourceUserId }; });
        const sourceProject = input.projects?.find(row => row.id === projectId);
        const event: TelemetryRawEvent = { source: 'leadersteps.place_visits', eventId, raw: { visit, ...(sourceProject ? { sourceProject, projectName: text(sourceProject.name) } : {}), locationLogs: input.logs.filter(row => row.project_id === projectId && row.user_id === sourceUserId) }, startedAt: number(visit.started_at), endedAt: number(visit.ended_at), lat: number(visit.center_lat), lng: number(visit.center_lng), deviceId: null, sourceUserId, sourceCreatedAt: text(visit.created_at), sourceReceivedAt: null, points };
        return { projectId, event };
    });
}
/** Network is opt-in and never runs inside a DB transaction. Tests inject a provider. */
export async function fetchLeaderstepsEvidence(input: {
    projectIds: string[];
    from: string;
    to: string;
    marginMinutes: number;
}, injected?: any) {
    const from = Date.parse(input.from), to = Date.parse(input.to);
    if (!/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(input.from) || !/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(input.to) || !Array.isArray(input.projectIds) || !input.projectIds.length || input.projectIds.length > 20 || input.projectIds.some(id => typeof id !== 'string' || !id || id.length > 191) || !Number.isFinite(from) || !Number.isFinite(to) || to <= from || to - from > 7 * 86400000 || !Number.isFinite(input.marginMinutes) || input.marginMinutes < 0 || input.marginMinutes > 1440)
        throw new DomainError('VALIDATION_FAILED', '프로젝트/시간대 있는 조회 범위(최대7일)/인접 근거 범위를 확인해주세요.');
    if (!injected && process.env.CATALOG_TELEMETRY_LIVE_READ !== 'enabled')
        throw new DomainError('LIVE_SOURCE_NOT_VERIFIED', '실제 원천 API/필드 지원 확인 전에는 네트워크 수집을 실행하지 않습니다. 보존된 원천 자료로 검토해주세요.');
    const provider = injected ?? (await import('../../lib/supabase')).getSupabaseAdminClient();
    const [visits, logs, projects] = await Promise.all([
        provider.from('place_visits').select('id,user_id,project_id,segment_id,center_lat,center_lng,started_at,ended_at,duration_ms,description,pin_type,created_at').in('project_id', input.projectIds).lte('started_at', to).gte('ended_at', from).order('started_at', { ascending: true }).order('id', { ascending: true }).limit(21),
        provider.from('location_logs').select('client_id,user_id,project_id,lat,lng,accuracy,timestamp,provider_id,source,created_at').in('project_id', input.projectIds).gte('timestamp', from - input.marginMinutes * 60000).lte('timestamp', to + input.marginMinutes * 60000).order('timestamp', { ascending: true }).order('client_id', { ascending: true }).limit(4001),
        provider.from('projects').select('id,name,started_at,ended_at').in('id', input.projectIds).limit(20)
    ]);
    if (visits.error || logs.error || projects.error)
        throw new DomainError('EXTERNAL_SERVICE_ERROR', '원천 읽기에 실패했습니다. 저장/판정은 변경하지 않았습니다.');
    if ((visits.data?.length ?? 0) > 20 || (logs.data?.length ?? 0) > 4000)
        throw new DomainError('LIMIT_EXCEEDED', '자료를 생략하지 않습니다. 기간/프로젝트를 더 작게 나눠주세요.');
    return { visits: visits.data ?? [], logs: logs.data ?? [], projects: projects.data ?? [], fetch: { requestedFrom: input.from, requestedTo: input.to, marginMinutes: input.marginMinutes, readAt: new Date().toISOString(), sourceReceivedAt: null, deviceId: null, upstreamVersion: 'UNAVAILABLE' } };
}
