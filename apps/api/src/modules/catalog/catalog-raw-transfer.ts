import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import type { TelemetryPoint } from '@tour/domain';
import { DomainError } from '../../lib/errors';
import { CatalogTelemetryService } from './catalog-telemetry.service';
import type { CatalogResolvedActor } from './catalog-command.types';
import { readBoundedSourceRows } from './catalog-source-read';
export interface TransferScope { projectId: string; sourceUserId: string; from: number; to: number; }
export type TransferReader = (scope: TransferScope) => Promise<Record<string, unknown>[]>;
export const readRawTransferLogs: TransferReader = async scope => {
    if (process.env.CATALOG_TELEMETRY_LIVE_READ !== 'enabled') throw new DomainError('LIVE_SOURCE_NOT_VERIFIED', '원천 읽기 설정이 비활성 상태입니다.');
    const provider = (await import('../../lib/supabase')).getSupabaseAdminClient();
    return readBoundedSourceRows(() => provider.from('location_logs').select('client_id,user_id,project_id,lat,lng,accuracy,timestamp',{count:'exact'}).eq('project_id',scope.projectId).eq('user_id',scope.sourceUserId).gte('timestamp',scope.from).lte('timestamp',scope.to).order('timestamp',{ascending:true}).order('client_id',{ascending:true}),4000);
};
/** Read-only raw corridor. Never creates a visit decision, route observation, distance or forecast. */
export async function previewRawTransfer(db: Prisma.TransactionClient, actor: CatalogResolvedActor, payload: unknown, read: TransferReader = readRawTransferLogs) {
    const parsed=z.object({fromOccurrenceId:z.string().min(1).max(191),toOccurrenceId:z.string().min(1).max(191)}).strict().safeParse(payload);
    if(!parsed.success)throw new DomainError('VALIDATION_FAILED','방문 사이의 원시 이동 구간을 선택해주세요.');
    const service=new CatalogTelemetryService(db), ids=[parsed.data.fromOccurrenceId,parsed.data.toOccurrenceId];
    await service.basis(ids.map(id=>({id})),actor);
    const [from,to]=await Promise.all(ids.map(id=>service.occurrence(id)));
    const context=(value:unknown):Record<string,unknown>=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};
    const a=from!.evidence?.events?.[0],b=to!.evidence?.events?.[0];
    if(!a||!b||from!.projectId!==to!.projectId||a.source!=='leadersteps.place_visits'||b.source!==a.source||!a.sourceUserId||a.sourceUserId!==b.sourceUserId||[from!,to!].some(o=>context(o.context).supersededBy))throw new DomainError('VALIDATION_FAILED','같은 여행팀·원천 기록자의 방문만 함께 확인할 수 있습니다.');
    if(['rootUseId','rootRevision','memberScope','resourceScope','vehicle','variant'].some(k=>context(from!.context)[k]!==context(to!.context)[k]))throw new DomainError('VALIDATION_FAILED','참여·자원 문맥이 다른 기록입니다.');
    const start=a.endedAt,end=b.startedAt;
    if(!Number.isFinite(start)||!Number.isFinite(end)||end<start||end-start>86400000)throw new DomainError('VALIDATION_FAILED','원시 종료/시작 시각 또는 최대24시간 범위를 확인해주세요.');
    const all=await db.catalogTelemetryOccurrence.findMany({where:{projectId:from!.projectId}}), ordered=[];
    for(const row of all){const o=await service.occurrence(row.id),event=o.evidence?.events?.[0];if(event?.source===a.source&&event.sourceUserId===a.sourceUserId&&!context(o.context).supersededBy)ordered.push({id:o.id,start:event.startedAt});}
    ordered.sort((x,y)=>x.start-y.start||x.id.localeCompare(y.id));
    if(ordered[ordered.findIndex(o=>o.id===from!.id)+1]?.id!==to!.id)throw new DomainError('VALIDATION_FAILED','중간 방문을 건너뛴 구간은 연결하지 않습니다.');
    const logs=await read({projectId:from!.projectId,sourceUserId:a.sourceUserId,from:start,to:end});
    if(logs.length>4000)throw new DomainError('LIMIT_EXCEEDED','한 구간 GPS4000개 한도를 초과했습니다.');
    const points:TelemetryPoint[]=logs.map(row=>{
        if(row.project_id!==from!.projectId||row.user_id!==a.sourceUserId||typeof row.client_id!=='string'||!Number.isFinite(Number(row.timestamp))||Number(row.timestamp)<start||Number(row.timestamp)>end)throw new DomainError('SOURCE_CONTRACT_MISSING','원천 범위와 GPS 식별 정보를 다시 확인해주세요.');
        const value=(v:unknown)=>v==null||v===''?null:Number.isFinite(Number(v))?Number(v):null;
        return {eventId:row.client_id,at:Number(row.timestamp),lat:value(row.lat),lng:value(row.lng),accuracyM:value(row.accuracy),deviceId:null,sourceUserId:a.sourceUserId};
    }).sort((x,y)=>x.at!-y.at!||x.eventId.localeCompare(y.eventId));
    return {state:'UNVERIFIED_RAW_TRANSFER',fromOccurrenceId:from!.id,toOccurrenceId:to!.id,fromEvidence:from!.latestEvidence,toEvidence:to!.latestEvidence,start,end,elapsedMinutes:(end-start)/60000,points,rawPointCount:points.length,source:'leadersteps.location_logs',readAt:new Date().toISOString(),adopted:false,deviceIdSupported:false};
}
