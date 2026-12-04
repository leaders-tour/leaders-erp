import { adaptLeaderstepsEvidence } from './catalog-telemetry-adapter';
import { CatalogPlaceService,currentPlaceValues } from './catalog-place.service';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { analyzeTelemetryVisit, telemetryQuality, telemetryElapsed, telemetryStops, telemetryReplay, resolveTelemetryEstimate, telemetryReviewDraft, type TelemetryPoint, type TelemetryRawEvent, type TelemetryPlace, type TelemetryPolicy, type TelemetryRange, type TelemetryStop, type TelemetryMeasure } from '@tour/domain';
import { DomainError } from '../../lib/errors';
import { canonical, hash } from './catalog-version.service';
import { CatalogPlacementService } from './catalog-placement.service';
import { catalogPolicy } from './catalog-policy';
import type { CatalogResolvedActor } from './catalog-command.types';
const id = z.string().min(1).max(191), finite = z.number().finite();
const point = z.object({ eventId: id, at: finite.nullable(), lat: finite.nullable(), lng: finite.nullable(), accuracyM: finite.nullable(), deviceId: id.nullable(), sourceUserId: id.nullable() }).strict();
const event = z.object({ source: z.string().min(1).max(80), eventId: id, raw: z.unknown(), startedAt: finite.nullable(), endedAt: finite.nullable(), lat: finite.nullable(), lng: finite.nullable(), deviceId: id.nullable(), sourceUserId: id.nullable(), sourceCreatedAt: z.string().nullable(), sourceReceivedAt: z.string().nullable(), points: z.array(point).max(4000) }).strict();
const context = z.object({ rootUseId: id.nullable(), rootRevision: z.number().int().positive().nullable(), memberScope: id.nullable(), resourceScope: id.nullable(), vehicle: z.string().max(80).nullable(), variant: z.string().max(80).nullable(), grouping: z.enum(['SOURCE_EVENT', 'MANUAL_GROUP']), primary: z.object({ source: z.string(), eventId: id }).strict().nullable() }).strict();
const positive = finite.positive();
export const telemetryPolicySchema = z.object({ requireDeviceIdentity: z.boolean(), defaultRadiusM: positive.nullable(), maxGapMinutes: positive, maxSpeedKmh: positive, maxAccuracyM: positive.nullable(), minSamples: z.number().int().min(2).max(100).nullable(), boundaryToleranceMinutes: finite.min(0).nullable(), maxRangeWidthMinutes: finite.min(0).nullable(), representative: z.enum(['NONE', 'MIDPOINT']), allowMissingAccuracy: z.boolean(), overlap: z.enum(['REVIEW', 'PREFER_CHILD']), recentWeight: positive.max(100).nullable(), recentDays: positive.nullable(), stopRadiusM: positive, stopMinMinutes: positive }).strict();
const target = z.object({ id, expectedEvidence: z.number().int().min(0), expectedDecision: z.number().int().min(0) }).strict();
const range = z.object({ min: finite, max: finite }).strict().refine(v => v.min <= v.max);
const visitDecisionInput = target.extend({
    policyVersion: z.number().int().positive(),
    fields: z.object({
        placeId: id.nullable().optional(), arrival: range.nullable().optional(),
        departure: range.nullable().optional(), hold: z.boolean().optional(),
        role: z.enum(['DEPARTURE', 'ARRIVAL', 'STAY', 'PASS']).nullable().optional(),
        reasonCode: z.enum(['OVERLAPPING_PLACES', 'GPS_GAP', 'REVISIT', 'FIELD_CONFIRMATION', 'OTHER']).optional(),
    }).strict(),
    reset: z.array(z.enum(['placeId', 'arrival', 'departure', 'hold', 'role', 'reasonCode'])).max(6),
    reason: z.string().min(1).max(500),
}).strict();
type VisitDecisionInput = z.infer<typeof visitDecisionInput>;
const j = (value: unknown) => canonical(JSON.parse(JSON.stringify(value)));
// Prisma/MySQL JSON may shorten the final binary-float digit (106.80199999999999 → 106.802).
// Preserve stored/raw values; compare finite fractions at 15 significant digits. Safe integers
// (including epoch milliseconds) remain exact. Legacy exact hashes are still readable below.
function fingerprintValue(value:unknown):unknown{if(value instanceof Date)return value.toISOString();if(typeof value==='number'&&Number.isFinite(value)&&!Number.isInteger(value))return Number(value.toPrecision(15));if(Array.isArray(value))return value.map(fingerprintValue);if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,fingerprintValue(item)]));return value;}
const h = (value: unknown) => hash(j(fingerprintValue(value)));
function fail(code: string, message: string): never { throw new DomainError(code, message); }
function parse<T>(schema: z.ZodType<T>, value: unknown): T { const result = schema.safeParse(value); if (!result.success)
    fail('VALIDATION_FAILED', 'GPS 입력·기준 버전·선택 범위를 확인해주세요.'); return result.data; }
function checked(row: {
    content: Prisma.JsonValue;
    contentHash: string;
} | null) { if (!row)
    fail('NOT_FOUND', 'GPS 저장 근거가 없습니다.'); if (h(row.content) !== row.contentHash && hash(j(row.content)) !== row.contentHash)
    fail('INTEGRITY_ERROR', 'GPS 저장 근거 해시가 일치하지 않습니다.'); return row.content as any; }
function result(value: any, changed: boolean, status?: string, before?: unknown) { return { ...value, _command: { status: status ?? (changed ? 'SUCCEEDED' : 'UNCHANGED'), changed }, _auditBefore: before ?? null, _auditAfter: value }; }
const telemetryImportJobSchema=z.object({ rows: z.array(z.object({ projectId: id, context, groupKey: id.nullable(), expectedGeneration: z.number().int().min(0), event }).strict()).min(1).max(100), reason: z.string().min(1).max(500) }).strict();
export class CatalogTelemetryService {
    constructor(private readonly db: Prisma.TransactionClient) { }
    async policy(version: number) { const row = await this.db.catalogTelemetryPolicy.findUnique({ where: { version } }); const content = checked(row); return { ...row!, values: parse(telemetryPolicySchema, content.values), origin: content.origin }; }
    async places() { const rows = await this.db.catalogContentSource.findMany({ where: { kind: 'PLACE', currentVersionNumber: { not: null } }, include: { currentVersion: true } }); return rows.map(row => { const c = row.currentVersion!.content as any; const facts = { type: c.placeType, lat: c.latitude ?? null, lng: c.longitude ?? null, radiusM: c.visitRadiusM ?? null, minStayMinutes: c.visitMinStayMinutes ?? null, mode: c.visitJudgmentType ?? null, parentPlaceId: c.parentPlaceId ?? null }; return { ...facts, id: row.entityId, version: row.currentVersionNumber!, name: String(c.name), factHash: h(facts), usageStatus: row.usageStatus } as TelemetryPlace & {
        usageStatus: string;
    }; }); }
    async occurrence(idValue: string) { const row = await this.db.catalogTelemetryOccurrence.findUnique({ where: { id: idValue } }); if (!row)
        fail('NOT_FOUND', '발생 기록을 찾을 수 없습니다.'); const evidence = row.latestEvidence ? await this.db.catalogTelemetryEvidence.findUnique({ where: { occurrenceId_generation: { occurrenceId: row.id, generation: row.latestEvidence } } }) : null; const decision = row.latestDecision ? await this.db.catalogTelemetryDecision.findUnique({ where: { occurrenceId_number: { occurrenceId: row.id, number: row.latestDecision } } }) : null; return { ...row, evidence: evidence ? checked(evidence) : null, decision: decision ? checked(decision) : null, decisionMeta: decision }; }
    private async accessContext(c: any, actor: CatalogResolvedActor) { if (!c.rootUseId)
        return; const root = await this.db.catalogRootUse.findUnique({ where: { id: c.rootUseId } }); if (!root || root.ownerEmployeeId !== actor.employeeId && actor.role !== 'ADMIN')
        fail('NOT_FOUND', '접근 가능한 사용본 문맥이 없습니다.'); if (!c.rootRevision || !await this.db.catalogUseRevision.findUnique({ where: { useId_number: { useId: c.rootUseId, number: c.rootRevision } } }))
        fail('VALIDATION_FAILED', '사용본의 실제 개정이 필요합니다.'); }
    async basis(targets: Array<{
        id: string;
    }>, actor?: CatalogResolvedActor) {
        const occurrences = [];
        for (const t of [...targets].sort((a, b) => a.id.localeCompare(b.id))) {
            const row = await this.db.catalogTelemetryOccurrence.findUnique({ where: { id: t.id } });
            if (row && actor)
                await this.accessContext(row.context, actor);
            occurrences.push(row ? { id: row.id, evidence: row.latestEvidence, decision: row.latestDecision, context: row.context } : null);
        }
        const places = (await this.places()).map(p => ({ id: p.id, version: p.version, factHash: p.factHash, usageStatus: p.usageStatus })).sort((a, b) => a.id.localeCompare(b.id));
        const policies = await this.db.catalogTelemetryPolicy.findMany({ select: { version: true, status: true, contentHash: true }, orderBy: { version: 'asc' } });
        const segments = await this.db.catalogTelemetrySegment.findMany({ where: { OR: [{ fromOccurrenceId: { in: targets.map(t => t.id) } }, { toOccurrenceId: { in: targets.map(t => t.id) } }] } });
        const manual = [];
        for (const segment of segments) {
            const row = await this.db.catalogTelemetrySegmentVersion.findUnique({ where: { segmentId_number: { segmentId: segment.id, number: segment.latestRevision } } });
            const c = row ? checked(row) : null;
            if (Object.keys(c?.manual ?? {}).length || (c?.stops ?? []).length || c?.routeBinding)
                manual.push({ id: segment.id, manual: c?.manual ?? {}, stops: c?.stops ?? [], routeBinding: c?.routeBinding ?? null });
        }
        manual.sort((a, b) => a.id.localeCompare(b.id));
        return { occurrences, places, policies, manual };
    }
    async preview(payload: Record<string, unknown>, actor: CatalogResolvedActor) {
        const data = parse(z.object({ targets: z.array(target).min(1).max(100), policyVersion: z.number().int().positive(), retainProtected: z.boolean().optional(), draftPolicy: telemetryPolicySchema.optional(),placeDraft:z.object({placeId:id,radiusM:positive,mode:z.enum(['STAY','PASS']),minStayMinutes:finite.min(0).nullable()}).strict().refine(v=>v.mode==='PASS'||v.minStayMinutes!=null).optional() }).strict(), payload);
        if (new Set(data.targets.map(t => t.id)).size !== data.targets.length)
            fail('VALIDATION_FAILED', '선택한 발생이 중복되었습니다.');
        const stored = await this.policy(data.policyVersion), policy = data.draftPolicy ?? stored.values;
        const basis = await this.basis(data.targets, actor);
        const rows = [];
        for (const t of data.targets)
            try {
                const o = await this.occurrence(t.id);
                await this.accessContext(o.context, actor);
                if ((o.context as any).supersededBy)
                    fail('GROUPED', '병합된 이전 발생은 판정하지 않습니다.');
                if (o.latestEvidence !== t.expectedEvidence || o.latestDecision !== t.expectedDecision)
                    fail('CONFLICT', '발생의 근거/판정이 바뀌었습니다.');
                const proposal = await this.propose(o, stored, policy,data.placeDraft);
                const protectedValue = proposal.manualConflict && !data.retainProtected;
                rows.push({ id: t.id, status: protectedValue ? 'PROTECTED' : o.decision && h(o.decision) === h(proposal) ? 'SAME' : 'CHANGED', before: o.decision, after: proposal, impact: await this.db.catalogTelemetrySegment.findMany({ where: { OR: [{ fromOccurrenceId: o.id }, { toOccurrenceId: o.id }] }, select: { id: true } }) });
            }
            catch (error) {
                rows.push({ id: t.id, status: 'FAILED', errorCode: (error as any).code ?? 'INTERNAL_ERROR', message: (error as Error).message });
            }
        return { basisHash: h(basis), policyStatus: stored.status, draftOnly: !!data.draftPolicy||!!data.placeDraft, rows, request: { targets: data.targets, policyVersion: data.policyVersion, retainProtected: data.retainProtected ?? false, basisHash: h(basis) }, canApply: stored.status === 'APPROVED' && !data.draftPolicy && !data.placeDraft };
    }
    private async propose(o: any, policy: any, values: TelemetryPolicy,placeDraft?:{placeId:string;radiusM:number;mode:'STAY'|'PASS';minStayMinutes:number|null}) {
        const raw = o.evidence?.events as TelemetryRawEvent[] | undefined;
        if (!raw?.length)
            fail('EVIDENCE_MISSING', '수집된 원시 근거가 없습니다.');
        const places=(await this.places()).map(p=>{if(!placeDraft||p.id!==placeDraft.placeId)return p;const next={...p,radiusM:placeDraft.radiusM,mode:placeDraft.mode,minStayMinutes:placeDraft.mode==='PASS'?null:placeDraft.minStayMinutes};return {...next,factHash:h({type:next.type,lat:next.lat,lng:next.lng,radiusM:next.radiusM,minStayMinutes:next.minStayMinutes,mode:next.mode,parentPlaceId:next.parentPlaceId})};});if(placeDraft&&!places.some(p=>p.id===placeDraft.placeId))fail('NOT_FOUND','비교할 장소가 없습니다.');
        const auto = analyzeTelemetryVisit(raw, places.filter(p => p.usageStatus === 'ACTIVE'), values, (o.context as any).primary);
        const manual = o.decision?.manual ?? (o.context as any).retainedManual ?? {};
        const selectedId = Object.hasOwn(manual, 'placeId') ? manual.placeId.value : auto.placeId;
        const selected = places.find(p => p.id === selectedId) ?? null;
        const candidate = auto.candidates.find(c => c.place.id === selectedId);
        const arrival = Object.hasOwn(manual, 'arrival') ? manual.arrival.value : candidate?.arrival ?? auto.arrival, departure = Object.hasOwn(manual, 'departure') ? manual.departure.value : candidate?.departure ?? auto.departure;
        if (arrival && departure && arrival.min > departure.max)
            fail('TIME_ORDER', '도착이 출발보다 늦습니다.');
        const manualConflict = Object.hasOwn(manual, 'placeId') && (manual.placeId.value !== auto.placeId) && auto.status === 'CONFIRMED';
        const timeEligible = policy.status === 'APPROVED' && !!arrival && !!departure && (manual.arrival?.value && manual.departure?.value || candidate && !candidate.reasons.length);
        return { timeEligible: !!timeEligible, evidenceGeneration: o.latestEvidence, policyVersion: policy.version, policyHash: policy.contentHash, policyStatus: policy.status, auto, manual, manualConflict, placeId: selectedId ?? null, place: selected, arrival, departure, status: manual.hold?.value ? 'HOLD' : Object.hasOwn(manual, 'placeId') ? selectedId ? 'MANUAL' : 'UNLINKED' : auto.status, scope: o.context };
    }
    private async writeDecision(o: any, content: any, actor: CatalogResolvedActor) { if (!actor.employeeId)
        fail('FORBIDDEN', '판정에는 실제 직원이 필요합니다.'); if (o.decision && h(o.decision) === h(content))
        return false; await this.db.catalogTelemetryDecision.create({ data: { occurrenceId: o.id, number: o.latestDecision + 1, evidenceGeneration: o.latestEvidence, policyVersion: content.policyVersion, content: j(content), contentHash: h(content), employeeId: actor.employeeId } }); await this.db.catalogTelemetryOccurrence.update({ where: { id: o.id }, data: { latestDecision: o.latestDecision + 1 } }); return true; }
    private async segmentWrite(segment: any, content: any) { if (segment.latestRevision) {
        const old = await this.db.catalogTelemetrySegmentVersion.findUniqueOrThrow({ where: { segmentId_number: { segmentId: segment.id, number: segment.latestRevision } } });
        if (old.contentHash === h(content))
            return false;
    } await this.db.catalogTelemetrySegmentVersion.create({ data: { segmentId: segment.id, number: segment.latestRevision + 1, content: j(content), contentHash: h(content) } }); await this.db.catalogTelemetrySegment.update({ where: { id: segment.id }, data: { latestRevision: segment.latestRevision + 1 } }); return true; }
    private async invalidate(ids: string[], reason: string) { const segments = await this.db.catalogTelemetrySegment.findMany({ where: { OR: [{ fromOccurrenceId: { in: ids } }, { toOccurrenceId: { in: ids } }] } }); let count = 0; for (const segment of segments) {
        if (!segment.latestRevision)
            continue;
        const old = checked(await this.db.catalogTelemetrySegmentVersion.findUnique({ where: { segmentId_number: { segmentId: segment.id, number: segment.latestRevision } } }));
        count += Number(await this.segmentWrite(segment, { ...old, invalidated: true, invalidationReason: reason }));
    } return count; }
    async import(payload: Record<string, unknown>, actor: CatalogResolvedActor) {
        const data = parse(telemetryImportJobSchema, payload);
        const groups = new Map<string, {
            o: any;
            events: Map<string, TelemetryRawEvent>;
        }>();
        const received = new Map<string, string>();
        for (const row of data.rows) {
            await this.accessContext(row.context, actor);
            if (row.groupKey && row.context.grouping !== 'MANUAL_GROUP')
                fail('VALIDATION_FAILED', '여러 원천을 묶으려면 명시 병합 문맥이 필요합니다.');
            const identityKey = JSON.stringify([row.event.source, row.event.eventId]);
            if (received.has(identityKey) && received.get(identityKey) !== h(row.event))
                fail('VALIDATION_FAILED', '한 요청 안의 같은 이벤트 내용이 다릅니다.');
            received.set(identityKey, h(row.event));
            const identity = await this.db.catalogTelemetryIdentity.findUnique({ where: { source_eventId: { source: row.event.source, eventId: row.event.eventId } } });
            let o: any;
            if (identity) {
                o = await this.occurrence(identity.occurrenceId);
                if ((o.context as any).supersededBy)
                    o = await this.occurrence((o.context as any).supersededBy);
            }
            else {
                const key = h(row.groupKey ? ['MANUAL_GROUP', row.projectId, row.groupKey] : ['SOURCE_EVENT', row.projectId, row.event.source, row.event.eventId]);
                const existing = await this.db.catalogTelemetryOccurrence.findUnique({ where: { physicalKey: key } });
                o = existing ? await this.occurrence(existing.id) : await this.db.catalogTelemetryOccurrence.create({ data: { physicalKey: key, projectId: row.projectId, context: j({ ...row.context, transport: 'EXPLICIT_PAYLOAD' }) } });
                await this.db.catalogTelemetryIdentity.create({ data: { source: row.event.source, eventId: row.event.eventId, occurrenceId: o.id } });
            }
            if (o.projectId !== row.projectId)
                fail('IDENTITY_CONFLICT', '원천 이벤트의 프로젝트가 바뀔 수 없습니다.');
            if (!groups.has(o.id))
                groups.set(o.id, { o, events: new Map((o.evidence?.events ?? []).map((e: TelemetryRawEvent) => [JSON.stringify([e.source, e.eventId]), e])) });
            const group = groups.get(o.id)!;
            const prior = group.events.get(identityKey);
            if (prior && h(prior) === h(row.event))
                continue;
            if (group.o.latestEvidence !== row.expectedGeneration)
                fail('CONFLICT', '수집을 시작한 뒤 근거 세대가 바뀌었습니다.');
            const c = group.o.context as any;
            for (const key of ['rootUseId', 'rootRevision', 'memberScope', 'resourceScope', 'vehicle', 'variant'])
                if ((c[key] ?? null) !== (row.context as any)[key])
                    fail('SCOPE_CONFLICT', '다른 참여/자원/사용본 범위를 같은 발생으로 묶을 수 없습니다.');
            group.events.set(identityKey, row.event as TelemetryRawEvent);
        }
        const rows = [];
        let changed = false;
        for (const { o, events } of groups.values()) {
            const content = { events: [...events.values()].sort((a, b) => JSON.stringify([a.source, a.eventId]).localeCompare(JSON.stringify([b.source, b.eventId]))), context: o.context };
            if (o.evidence && h(o.evidence) === h(content)) {
                rows.push({ id: o.id, status: 'UNCHANGED', generation: o.latestEvidence });
                continue;
            }
            if (JSON.stringify(content).length > 800000)
                fail('LIMIT_EXCEEDED', '발생 근거가 너무 큽니다. 원천 기록 범위를 나눠주세요.');
            await this.db.catalogTelemetryEvidence.create({ data: { occurrenceId: o.id, generation: o.latestEvidence + 1, content: j(content), contentHash: h(content) } });
            await this.db.catalogTelemetryOccurrence.update({ where: { id: o.id }, data: { latestEvidence: o.latestEvidence + 1 } });
            await this.invalidate([o.id], 'NEW_EVIDENCE');
            rows.push({ id: o.id, status: 'COLLECTED_REVIEW_REQUIRED', generation: o.latestEvidence + 1, priorDecisionPreserved: o.latestDecision > 0 });
            changed = true;
        }
        return result({ rows }, changed);
    }
    async savePolicy(payload: Record<string, unknown>, actor: CatalogResolvedActor, approve = false) {
        if (!actor.employeeId)
            fail('FORBIDDEN', '기준을 저장할 직원이 필요합니다.');
        const latest = await this.db.catalogTelemetryPolicy.findFirst({ orderBy: { version: 'desc' } });
        if (payload.expectedVersion !== (latest?.version ?? 0))
            fail('CONFLICT', 'GPS 기준 버전이 바뀌었습니다.');
        let content: any, status = 'DRAFT';
        if (approve) {
            const draft = await this.policy(Number(payload.draftVersion));
            if (draft.version !== latest?.version || draft.status !== 'DRAFT')
                fail('CONFLICT', '최신 검토용 기준만 승인할 수 있습니다.');
            content = draft.content;
            status = 'APPROVED';
        }
        else
            content = { values: parse(telemetryPolicySchema, payload.values), origin: 'USER_REVIEW_DRAFT', lateEvidence: 'REVIEW_ONLY' };
        if (latest?.contentHash === h(content) && latest.status === status)
            return result({ policy: latest }, false);
        const row = await this.db.catalogTelemetryPolicy.create({ data: { version: (latest?.version ?? 0) + 1, status, content: j(content), contentHash: h(content), employeeId: actor.employeeId } });
        return result({ policy: row }, true, undefined, latest);
    }
    async apply(payload: Record<string, unknown>, actor: CatalogResolvedActor) {
        const data = parse(z.object({ targets: z.array(target).min(1).max(100), policyVersion: z.number().int().positive(), retainProtected: z.boolean(), basisHash: z.string().length(64), reason: z.string().min(1).max(500) }).strict(), payload);
        if (h(await this.basis(data.targets)) !== data.basisHash)
            fail('STALE_PREVIEW', '원시 근거·기준·장소·수동값이 바뀌었습니다. 다시 비교해주세요.');
        const p = await this.policy(data.policyVersion);
        if (p.status !== 'APPROVED')
            fail('POLICY_NOT_APPROVED', '검토용 기준은 미리보기만 가능합니다. 승인된 기준을 선택해주세요.');
        const latestApproved = await this.db.catalogTelemetryPolicy.findFirst({ where: { status: 'APPROVED' }, orderBy: { version: 'desc' } });
        if (latestApproved?.version !== p.version)
            fail('STALE_POLICY', '최신 승인 기준으로 다시 비교해주세요.');
        const preview = await this.preview({ targets: data.targets, policyVersion: data.policyVersion, retainProtected: data.retainProtected }, actor);
        let changed = false;
        const rows = [];
        for (const row of preview.rows) {
            if (row.status === 'FAILED' || row.status === 'PROTECTED') {
                rows.push(row);
                continue;
            }
            const o = await this.occurrence(row.id);
            const wrote = await this.writeDecision(o, row.after, actor);
            changed ||= wrote;
            rows.push({ id: row.id, status: wrote ? 'SUCCEEDED' : 'UNCHANGED' });
        }
        const nextTargets = [];
        for (const t of data.targets) {
            const row = await this.db.catalogTelemetryOccurrence.findUnique({ where: { id: t.id } });
            if (row)
                nextTargets.push({ id: row.id, expectedEvidence: row.latestEvidence, expectedDecision: row.latestDecision });
        }
        const out = result({ rows, policyVersion: p.version, derivation: changed ? 'PENDING' : 'UNCHANGED' }, changed);
        return changed ? { ...out, _followup: { kind: 'REBUILD_TELEMETRY', payload: { targets: nextTargets, basisHash: h(await this.basis(nextTargets)) } } } : out;
    }
    private async proposeVisitDecision(data: VisitDecisionInput, actor: CatalogResolvedActor) {
        const o = await this.occurrence(data.id);
        await this.accessContext(o.context, actor);
        if (o.context && (o.context as any).supersededBy)
            fail('GROUPED', '병합된 이전 발생은 판정하지 않습니다.');
        if (o.latestEvidence !== data.expectedEvidence || o.latestDecision !== data.expectedDecision)
            fail('CONFLICT', '근거/판정이 바뀌었습니다.');
        const manual = { ...(o.decision?.manual ?? {}) };
        for (const key of data.reset)
            delete manual[key];
        for (const [key, value] of Object.entries(data.fields)) {
            if (data.reset.includes(key as never))
                fail('VALIDATION_FAILED', '같은 필드를 지정하면서 해제할 수 없습니다.');
            if (key === 'placeId' && value && !await this.db.catalogContentSource.findUnique({ where: { kind_entityId: { kind: 'PLACE', entityId: value as string } } }))
                fail('NOT_FOUND', '수동 연결할 장소가 없습니다.');
            if (!manual[key] || h(manual[key].value) !== h(value) || (key === 'reasonCode' && manual[key].reason !== data.reason))
                manual[key] = { value, employeeId: actor.employeeId, reason: data.reason, at: new Date().toISOString(), evidenceGeneration: o.latestEvidence };
        }
        const p = await this.policy(data.policyVersion), proposal = await this.propose({ ...o, decision: { ...o.decision, manual } }, p, p.values);
        return { o, proposal };
    }

    async visitDecisionPreview(payload: Record<string, unknown>, actor: CatalogResolvedActor) {
        const input = parse(visitDecisionInput, payload);
        const { o, proposal } = await this.proposeVisitDecision(input, actor);
        const selected = Object.keys(input.fields).length || input.reset.length ? proposal : o.decision;
        const impact = await this.visitMovementImpact(o, selected);
        const followup = await this.db.catalogFollowup.findFirst({
            where: {
                kind: 'REBUILD_TELEMETRY',
                command: {
                    operation: 'GPS_DECIDE',
                    AND: [
                        { payload: { path: '$.id', equals: o.id } },
                        { payload: { path: '$.expectedDecision', equals: o.latestDecision - 1 } },
                    ],
                },
            },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            select: { id: true, status: true },
        });
        const latestAttempt = followup?.status === 'PENDING' ? await this.db.catalogCommandRequest.findFirst({
            where: { operation: 'GPS_FOLLOWUP', payload: { path: '$.taskId', equals: followup.id } },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            select: { status: true },
        }) : null;
        const derivation = latestAttempt?.status === 'FAILED' ? 'FAILED' : followup?.status ?? null;
        return { movements: impact.movements, derivation };
    }

    async decide(payload: Record<string, unknown>, actor: CatalogResolvedActor) {
        const { o, proposal } = await this.proposeVisitDecision(parse(visitDecisionInput, payload), actor);
        const topologyChanged = (o.decision?.placeId ?? null) !== proposal.placeId ||
            h(o.decision?.arrival ?? null) !== h(proposal.arrival) ||
            h(o.decision?.departure ?? null) !== h(proposal.departure);
        const additionalPairKeys = topologyChanged ? (await this.visitMovementImpact(o, proposal)).additionalPairKeys : [];
        const changed = await this.writeDecision(o, proposal, actor);
        if (changed) await this.invalidate([o.id], 'MANUAL_DECISION');
        const out = result({ id: o.id, decision: proposal, derivation: changed ? 'PENDING' : 'UNCHANGED' }, changed, undefined, o.decision);
        const targets = [{ id: o.id, expectedEvidence: o.latestEvidence, expectedDecision: o.latestDecision + (changed ? 1 : 0) }];
        return changed ? { ...out, _followup: { kind: 'REBUILD_TELEMETRY', payload: {
            targets, basisHash: h(await this.basis(targets)), additionalPairKeys,
        } } } : out;
    }
    private async segmentContent(from: any, to: any, old: any, policy: any) {
        const a = from.decision, b = to.decision;
        const elapsed = telemetryElapsed(a.departure, b.arrival);
        const points = (a.auto.rawPoints as TelemetryRawEvent['points']).concat(b.auto.rawPoints);
        const dedup = new Map<string, any>();
        for (const point of points)
            dedup.set(JSON.stringify([point.sourceUserId, point.deviceId, point.eventId]), point);
        const selected = [...dedup.values()].filter(p => p.at != null && a.departure && b.arrival && p.at >= a.departure.min && p.at <= b.arrival.max).sort((x, y) => x.at - y.at || x.eventId.localeCompare(y.eventId));
        const quality = telemetryQuality(selected, policy.values);
        const boundary = policy.values.boundaryToleranceMinutes;
        if (boundary == null || !selected.length || selected[0].at - a.departure.max > boundary * 60000 || b.arrival.min - selected.at(-1).at > boundary * 60000)
            quality.reasons.push('BOUNDARY_MISSING');
        for (const reason of [...a.auto.quality.reasons, ...b.auto.quality.reasons])
            if (['TIME_ORDER', 'SAME_TIME_CONFLICT', 'MULTI_TRACK_REVIEW_REQUIRED'].includes(reason) && !quality.reasons.includes(reason))
                quality.reasons.push(reason);
        const stops: TelemetryStop[] = old?.stops ?? [];
        let separated: any = null, stopReviewRequired = false;
        try {
            if (a.departure && b.arrival)
                separated = telemetryStops(stops, a.departure.max, b.arrival.min);
        }
        catch {
            stopReviewRequired = true;
        }
        const assessmentCurrent = old?.stopAssessment?.fromEvidence === from.latestEvidence && old?.stopAssessment?.toEvidence === to.latestEvidence;
        const moving = assessmentCurrent && !stops.some(v => v.reason === 'UNCLASSIFIED') && elapsed && separated && !stopReviewRequired && elapsed.min >= separated.minutes ? { min: elapsed.min - separated.minutes, max: elapsed.max - separated.minutes } : null;
        return { from: { id: from.id, evidence: from.latestEvidence, decision: from.latestDecision, placeId: a.placeId, placeFactHash: a.place?.factHash }, to: { id: to.id, evidence: to.latestEvidence, decision: to.latestDecision, placeId: b.placeId, placeFactHash: b.place?.factHash }, policyVersion: policy.version, scope: from.context, departure: a.departure, arrival: b.arrival, elapsed, moving, distanceKm: quality.reasons.length ? null : quality.distanceKm, autoIncludeTime: !!elapsed && policy.values.maxRangeWidthMinutes != null && elapsed.max - elapsed.min <= policy.values.maxRangeWidthMinutes && a.timeEligible && b.timeEligible && policy.status === 'APPROVED' && !a.manual.hold?.value && !b.manual.hold?.value, autoIncludeDistance: !quality.reasons.length && policy.status === 'APPROVED', quality, rawPath: selected, displayPath: selected.filter((_, i) => i % Math.max(1, Math.ceil(selected.length / 300)) === 0 || i === selected.length - 1), displaySimplified: selected.length > 300, replay: telemetryReplay(selected, policy.values), stops, stopAssessment: old?.stopAssessment ?? null, stopReviewRequired: stopReviewRequired || !assessmentCurrent || stops.some(v => v.reason === 'UNCLASSIFIED'), manual: old?.manual ?? {}, routeBinding: old?.routeBinding ?? null, invalidated: false, invalidationReason: null, timeBasisContract: { elapsedIncludesStops: true, movingDeductsConfirmedUnion: true, stopPolicyVersion: policy.version, separatedStopIds: moving ? separated?.stopIds ?? [] : [] } };
    }
    private movementPairs(occurrences: Awaited<ReturnType<CatalogTelemetryService['occurrence']>>[]) {
        const groups = new Map<string, typeof occurrences>();
        for (const o of occurrences) {
            if ((o.context as any).supersededBy || !o.decision?.placeId || o.decision.evidenceGeneration !== o.latestEvidence || !o.decision.departure || !o.decision.arrival)
                continue;
            const scope = { ...(o.context as any) };
            delete scope.primary;
            delete scope.transport;
            delete scope.grouping;
            delete scope.members;
            delete scope.retainedManual;
            delete scope.manualOriginOccurrenceId;
            delete scope.sourceDecisions;
            if (!scope.memberScope && !scope.resourceScope) {
                scope.sourceUsers = [...new Set((o.evidence.events as TelemetryRawEvent[]).map(e => e.sourceUserId).filter(Boolean))].sort();
                if (!scope.sourceUsers.length)
                    continue;
            }
            const key = h(scope);
            groups.set(key, [...(groups.get(key) ?? []), o]);
        }
        const pairs = new Map<string, { from: typeof occurrences[number]; to: typeof occurrences[number] }>();
        for (const group of groups.values()) {
            group.sort((a, b) => a.decision.arrival.min - b.decision.arrival.min || a.id.localeCompare(b.id));
            for (let i = 1; i < group.length; i++) {
                const from = group[i - 1]!, to = group[i]!;
                if (from.decision.placeId !== to.decision.placeId) pairs.set(h([from.id, to.id]), { from, to });
            }
        }
        return pairs;
    }

    private async visitMovementImpact(o: Awaited<ReturnType<CatalogTelemetryService['occurrence']>>, proposal: any) {
        const source = await this.db.catalogTelemetryOccurrence.findMany({ where: { projectId: o.projectId }, select: { id: true } });
        const occurrences = [];
        for (const row of source) occurrences.push(row.id === o.id ? o : await this.occurrence(row.id));
        const before = this.movementPairs(occurrences);
        const after = this.movementPairs(occurrences.map(row => row.id === o.id ? { ...row, decision: proposal } : row));
        const additionalPairKeys: string[] = [];
        const movements = [];
        for (const [key, pair] of before) {
            if (!after.has(key)) movements.push(this.movementPreview(pair, 'REMOVED'));
        }
        for (const [key, pair] of after) {
            const touchesVisit = pair.from.id === o.id || pair.to.id === o.id;
            if (before.has(key) && !touchesVisit) continue;
            if (!touchesVisit) additionalPairKeys.push(key);
            movements.push(this.movementPreview(pair, before.has(key) ? 'RECHECKED' : 'ADDED'));
        }
        return { movements, additionalPairKeys };
    }

    private movementPreview({ from, to }: { from: Awaited<ReturnType<CatalogTelemetryService['occurrence']>>; to: Awaited<ReturnType<CatalogTelemetryService['occurrence']>> }, change: string) {
        const departure = from.decision.departure, arrival = to.decision.arrival;
        return {
            fromId: from.id, toId: to.id, fromPlaceId: from.decision.placeId, toPlaceId: to.decision.placeId,
            departure, arrival, elapsed: telemetryElapsed(departure, arrival), change,
            held: !!(from.decision.manual?.hold?.value || to.decision.manual?.hold?.value),
        };
    }

    async rebuild(ids: string[], additionalPairKeys: string[] = []) {
        const selected = await this.db.catalogTelemetryOccurrence.findMany({ where: { id: { in: ids } } });
        const projects = [...new Set(selected.map(r => r.projectId))];
        for (const projectId of projects) {
            const source = await this.db.catalogTelemetryOccurrence.findMany({ where: { projectId } });
            const occurrences = [];
            for (const row of source) occurrences.push(await this.occurrence(row.id));
            const pairs = this.movementPairs(occurrences);
            for (const [key, { from, to }] of pairs) {
                if (!ids.includes(from.id) && !ids.includes(to.id) && !additionalPairKeys.includes(key)) continue;
                let segment = await this.db.catalogTelemetrySegment.findUnique({ where: { pairKey: key } });
                if (!segment)
                    segment = await this.db.catalogTelemetrySegment.create({ data: { pairKey: key, fromOccurrenceId: from.id, toOccurrenceId: to.id } });
                const old = segment.latestRevision ? checked(await this.db.catalogTelemetrySegmentVersion.findUnique({ where: { segmentId_number: { segmentId: segment.id, number: segment.latestRevision } } })) : null;
                const policy = await this.policy(to.decision.policyVersion);
                await this.segmentWrite(segment, await this.segmentContent(from, to, old, policy));
            }
            const oldSegments = await this.db.catalogTelemetrySegment.findMany({ where: { OR: [{ fromOccurrenceId: { in: source.map(r => r.id) } }, { toOccurrenceId: { in: source.map(r => r.id) } }] } });
            for (const segment of oldSegments)
                if (!pairs.has(segment.pairKey) && segment.latestRevision) {
                    const c = checked(await this.db.catalogTelemetrySegmentVersion.findUnique({ where: { segmentId_number: { segmentId: segment.id, number: segment.latestRevision } } }));
                    await this.segmentWrite(segment, { ...c, invalidated: true, invalidationReason: 'ADJACENCY_CHANGED' });
                }
        }
    }
    async effective(segment: any) { const content = checked(await this.db.catalogTelemetrySegmentVersion.findUnique({ where: { segmentId_number: { segmentId: segment.id, number: segment.latestRevision } } })); const from = await this.occurrence(segment.fromOccurrenceId), to = await this.occurrence(segment.toOccurrenceId), places = await this.places(); const approved = await this.db.catalogTelemetryPolicy.findFirst({ where: { status: 'APPROVED' }, orderBy: { version: 'desc' } }); const valid = !from.decision?.manual?.hold?.value && !to.decision?.manual?.hold?.value && !content.invalidated && from.latestEvidence === content.from.evidence && to.latestEvidence === content.to.evidence && from.latestDecision === content.from.decision && to.latestDecision === content.to.decision && approved?.version === content.policyVersion && places.find(p => p.id === content.from.placeId && p.usageStatus==='ACTIVE')?.factHash === content.from.placeFactHash && places.find(p => p.id === content.to.placeId && p.usageStatus==='ACTIVE')?.factHash === content.to.placeFactHash; let classificationNeedsReview = false; if (content.routeBinding) {
        const source = await this.db.catalogContentSource.findUnique({ where: { kind_entityId: { kind: 'ROUTE', entityId: content.routeBinding.routeId } }, include: { currentVersion: true } });
        const c = source?.currentVersion?.content as any, p = c?.telemetryProfile;
        classificationNeedsReview = !p || content.routeBinding.signature !== h({ from: c.fromPlaceId, to: c.toPlaceId, vehicle: p.vehicle, variant: p.variant, timeBasis: p.timeBasis });
    } return { ...segment, content, effectiveValid: valid, classificationNeedsReview, needsReview: !valid || classificationNeedsReview }; }
    async segmentEdit(payload: Record<string, unknown>, actor: CatalogResolvedActor, stops = false) {
        const segment = await this.db.catalogTelemetrySegment.findUnique({ where: { id: String(payload.segmentId) } });
        if (!segment || segment.latestRevision !== payload.expectedRevision)
            fail('CONFLICT', '관측 구간의 개정이 바뀌었습니다.');
        const current = await this.effective(segment);
        await this.accessContext(current.content.scope, actor);
        if (!current.effectiveValid)
            fail('REVIEW_REQUIRED', '현재 근거로 재판정한 뒤 관측을 보완해주세요.');
        const content = { ...current.content };
        if (stops) {
            const values = parse(z.array(z.object({ id, start: finite, end: finite, reason: z.enum(['MEAL', 'SIGHTSEEING', 'FUEL', 'TRAFFIC', 'UNCLASSIFIED', 'OTHER']), confirmed: z.boolean(), separate: z.boolean(), executionId: id.nullable() }).strict()).max(100), payload.stops);
            if (new Set(values.map(v => v.id)).size !== values.length)
                fail('VALIDATION_FAILED', '정차ID가 중복되었습니다.');
            if (values.some(v => v.separate && v.reason === 'UNCLASSIFIED'))
                fail('VALIDATION_FAILED', '미분류 정차를 임의 차감할 수 없습니다.');
            for (const value of values)
                if (value.executionId) {
                    const scope = content.scope;
                    if (!scope.rootUseId || !scope.rootRevision || !await this.db.catalogUseExecution.findFirst({ where: { useId: scope.rootUseId, revisionNumber: scope.rootRevision, executionId: value.executionId } }))
                        fail('VALIDATION_FAILED', '같은 사용본 개정의 실제 실행ID가 필요합니다.');
                }
            try {
                telemetryStops(values, content.departure.max, content.arrival.min);
            }
            catch {
                fail('VALIDATION_FAILED', '정차 범위·분리 확인 상태를 확인해주세요.');
            }
            content.stops = values;
            content.stopAssessment = { employeeId: actor.employeeId, reason: payload.reason, fromEvidence: content.from.evidence, toEvidence: content.to.evidence };
            const policy = await this.policy(content.policyVersion);
            const from = await this.occurrence(segment.fromOccurrenceId), to = await this.occurrence(segment.toOccurrenceId);
            Object.assign(content, await this.segmentContent(from, to, content, policy));
        }
        else {
            const fields = parse(z.object({ timeExcluded: z.boolean().optional(), distanceExcluded: z.boolean().optional(), lineExcluded: z.boolean().optional(), moving: range.nullable().optional(), elapsed: range.nullable().optional(), distanceKm: finite.min(0).nullable().optional() }).strict(), payload.fields);
            const reset = parse(z.array(z.enum(['timeExcluded', 'distanceExcluded', 'lineExcluded', 'moving', 'elapsed', 'distanceKm'])).max(6), payload.reset ?? []);
            const manual = { ...content.manual };
            for (const key of reset)
                delete manual[key];
            for (const [key, value] of Object.entries(fields)) {
                if (reset.includes(key as never))
                    fail('VALIDATION_FAILED', '동일 필드를 지정하고 해제할 수 없습니다.');
                if ((key === 'elapsed' || key === 'moving') && value && (value as any).min < 0)
                    fail('VALIDATION_FAILED', '음수 이동시간은 지정할 수 없습니다.');
                if (!manual[key] || h(manual[key].value) !== h(value))
                    manual[key] = { value, employeeId: actor.employeeId, reason: payload.reason, at: new Date().toISOString() };
            }
            content.manual = manual;
        }
        const changed = await this.segmentWrite(segment, content);
        return result({ segmentId: segment.id, content }, changed, undefined, current.content);
    }
    private isRouteLine(segment: Awaited<ReturnType<CatalogTelemetryService['effective']>>, routeId: string) {
        const content = segment.content;
        return !segment.needsReview && content.routeBinding?.routeId === routeId &&
            content.routeBinding.direction === 'FORWARD' && !content.manual.lineExcluded?.value &&
            !content.quality?.reasons?.length && (content.rawPath?.length ?? 0) > 1;
    }

    async routeRepresentatives(input: unknown, actor: CatalogResolvedActor) {
        const routeIds = parse(z.array(id).max(100), input);
        if (!routeIds.length) return {};
        const sources = await this.db.catalogContentSource.findMany({
            where: { kind: 'ROUTE', entityId: { in: routeIds } },
            include: { currentVersion: true },
        });
        const rows = await this.db.catalogTelemetrySegment.findMany({
            include: { versions: { orderBy: { number: 'desc' }, take: 1 } },
        });
        type Line = { id: string; revision: number; at: number; points: TelemetryPoint[] };
        const candidates = new Map<string, Line[]>();
        for (const { versions, ...row } of rows) {
            const content = versions[0]?.content as any;
            const routeId = content?.routeBinding?.routeId;
            if (!routeIds.includes(routeId) || content.routeBinding.direction !== 'FORWARD') continue;
            try {
                await this.accessContext(content.scope, actor);
            } catch (error) {
                if (error instanceof DomainError && ['NOT_FOUND', 'FORBIDDEN'].includes(error.code)) continue;
                throw error;
            }
            const segment = await this.effective(row);
            if (!this.isRouteLine(segment, routeId)) continue;
            const lines = candidates.get(routeId) ?? [];
            lines.push({ id: row.id, revision: row.latestRevision, at: segment.content.departure.min, points: segment.content.rawPath });
            candidates.set(routeId, lines);
        }
        return Object.fromEntries(sources.map(source => {
            const saved = (source.currentVersion?.content as any)?.representativeRecord;
            const lines = candidates.get(source.entityId) ?? [];
            const line = saved ? lines.find(item => item.id === saved.id && h(item.points) === saved.pathHash) :
                lines.length === 1 ? lines[0] : undefined;
            const state = saved ? line ? 'MANUAL' : 'UNAVAILABLE' : line ? 'AUTO' : lines.length ? 'UNSET' : 'EMPTY';
            return [source.entityId, { state, line: line ?? null }];
        }));
    }

    async saveRouteRepresentative(payload: Record<string, unknown>, actor: CatalogResolvedActor) {
        const data = parse(z.object({
            kind: z.literal('ROUTE'), entityId: id, expectedVersion: z.number().int().positive(),
            record: z.object({ id, revision: z.number().int().positive() }).strict().nullable(),
            reason: z.string().trim().min(1).max(500),
        }).strict(), payload);
        const source = await this.db.catalogContentSource.findUnique({
            where: { kind_entityId: { kind: 'ROUTE', entityId: data.entityId } },
            include: { currentVersion: true },
        });
        if (!source?.currentVersion) fail('NOT_FOUND', '경로를 찾을 수 없습니다.');
        const before = (source!.currentVersion!.content as any).representativeRecord ?? null;
        let representativeRecord = null;
        if (data.record) {
            const row = await this.db.catalogTelemetrySegment.findUnique({ where: { id: data.record.id } });
            if (!row || row.latestRevision !== data.record.revision)
                fail('CONFLICT', '이동 기록이 바뀌었습니다. 다시 확인해주세요.');
            const segment = await this.effective(row);
            await this.accessContext(segment.content.scope, actor);
            if (!this.isRouteLine(segment, data.entityId))
                fail('REVIEW_REQUIRED', '이 경로에서 비교할 수 있는 정방향 GPS 기록을 선택해주세요.');
            representativeRecord = { ...data.record, pathHash: h(segment.content.rawPath) };
        }
        const saved = await new CatalogPlacementService(this.db).write({
            kind: data.kind, entityId: data.entityId, expectedVersionNumber: data.expectedVersion,
            reason: data.reason, placements: [],
        }, { representativeRecord }, 'TELEMETRY_ROUTE_REPRESENTATIVE');
        return result({ representativeRecord }, saved!.currentVersionNumber !== data.expectedVersion, undefined, before);
    }

    async routeProfile(payload: Record<string, unknown>) { const data = parse(z.object({ routeId: id, expectedVersion: z.number().int().positive(), values: z.object({ vehicle: z.string().max(80).nullable(), variant: z.string().max(80).nullable(), timeBasis: z.enum(['ELAPSED', 'MOVING']), allowReverse: z.boolean(), manualTime: finite.min(0).nullable(), manualDistance: finite.min(0).nullable(), mode: z.enum(['AUTO', 'MANUAL']), bufferMinutes: finite.min(0).max(1440) }).strict(), reason: z.string().min(1).max(500) }).strict(), payload); const source = await this.db.catalogContentSource.findUnique({ where: { kind_entityId: { kind: 'ROUTE', entityId: data.routeId } } }); if (!source)
        fail('NOT_FOUND', '고정 경로 원본을 먼저 등록해주세요.'); const saved = await new CatalogPlacementService(this.db).write({ kind: 'ROUTE', entityId: data.routeId, expectedVersionNumber: data.expectedVersion, reason: data.reason, placements: [] }, { telemetryProfile: data.values }, 'TELEMETRY_ROUTE_PROFILE'); const changed = saved!.currentVersionNumber !== source.currentVersionNumber; return { ...result({ source: saved }, changed), ...(changed ? { _followup: { kind: 'REBUILD_DERIVATIONS', payload: { kind: 'ROUTE', entityId: data.routeId } } } : {}) }; }
    async bindRoute(payload: Record<string, unknown>, actor: CatalogResolvedActor) { const segment = await this.db.catalogTelemetrySegment.findUnique({ where: { id: String(payload.segmentId) } }); if (!segment || segment.latestRevision !== payload.expectedRevision)
        fail('CONFLICT', '관측 버전이 바뀌었습니다.'); const s = await this.effective(segment); await this.accessContext(s.content.scope, actor); if (!s.effectiveValid)
        fail('REVIEW_REQUIRED', '유효한 관측만 경로에 분류할 수 있습니다.'); const route = await this.db.catalogContentSource.findUnique({ where: { kind_entityId: { kind: 'ROUTE', entityId: String(payload.routeId) } }, include: { currentVersion: true } }); if (!route?.currentVersion || route.currentVersionNumber !== payload.expectedRouteVersion)
        fail('CONFLICT', '경로 버전이 바뀌었습니다.'); const c = route.currentVersion.content as any, p = c.telemetryProfile; if (!p)
        fail('REVIEW_REQUIRED', '경로의 차종·방향·시간 기준을 먼저 저장해주세요.'); const reverse = c.fromPlaceId === s.content.to.placeId && c.toPlaceId === s.content.from.placeId; if (!(c.fromPlaceId === s.content.from.placeId && c.toPlaceId === s.content.to.placeId) && !reverse)
        fail('VALIDATION_FAILED', '경로와 관측의 출발·도착 장소가 다릅니다.'); if (p.vehicle !== (s.content.scope.vehicle ?? null) || p.variant !== (s.content.scope.variant ?? null))
        fail('VALIDATION_FAILED', '차종/변형이 다른 관측을 섞을 수 없습니다.'); const content = { ...s.content, routeBinding: { routeId: route.entityId, version: route.currentVersionNumber, signature: h({ from: c.fromPlaceId, to: c.toPlaceId, vehicle: p.vehicle, variant: p.variant, timeBasis: p.timeBasis }), direction: reverse ? 'REVERSE' : 'FORWARD' } }; const changed = await this.segmentWrite(segment, content); return result({ segmentId: segment.id, content }, changed, undefined, s.content); }
    async estimate(routeId: string, actor?: CatalogResolvedActor, filters: Record<string, string> = {}) {
        filters=parse(z.object({projectId:z.string().max(191).optional(),placeId:z.string().max(191).optional(),regionId:z.string().max(191).optional(),status:z.enum(['UNJUDGED','REVIEW','CONFIRMED','MANUAL','UNLINKED','HOLD']).optional(),direction:z.enum(['BOTH','FORWARD','REVERSE']).optional(),from:z.string().datetime({offset:true}).optional(),to:z.string().datetime({offset:true}).optional()}).strict(),Object.fromEntries(Object.entries(filters).filter(([,v])=>v!==''))) as Record<string,string>;
        for (const key of ['from', 'to'])
            if (filters[key] && !z.string().datetime({ offset: true }).safeParse(filters[key]).success)
                fail('VALIDATION_FAILED', '조회 시각에 시간대가 필요합니다.');
        if (filters.from && filters.to && Date.parse(filters.from) > Date.parse(filters.to))
            fail('VALIDATION_FAILED', '기간이 역전되었습니다.');
        const route = await this.db.catalogContentSource.findUnique({ where: { kind_entityId: { kind: 'ROUTE', entityId: routeId } }, include: { currentVersion: true } });
        if (!route?.currentVersion)
            fail('NOT_FOUND', '경로 원본이 없습니다.');
        const c = route.currentVersion.content as any, p = c.telemetryProfile;
        if (!p)
            return { state: 'REVIEW_REQUIRED', reason: '경로 조건과 수동값 출처를 먼저 확정해주세요.', mapAdapter: { state: 'UNINTEGRATED' } };
        const policy = await this.db.catalogTelemetryPolicy.findFirst({ where: { status: 'APPROVED' }, orderBy: { version: 'desc' } });
        const values = policy ? (await this.policy(policy.version)).values : telemetryReviewDraft;
        const signature = h({ from: c.fromPlaceId, to: c.toPlaceId, vehicle: p.vehicle, variant: p.variant, timeBasis: p.timeBasis });
        const rows = policy ? await this.db.catalogTelemetrySegment.findMany() : [];
        const regionPlaces=filters.regionId?(await this.db.catalogContentSource.findMany({where:{kind:'PLACE'},include:{currentVersion:true}})).filter(r=>((r.currentVersion?.content as any)?.placeRegions??[]).some((p:any)=>p.regionId===filters.regionId)).map(r=>r.entityId):null;
        const observations: TelemetryMeasure[] = [];
        for (const row of rows) {
            const s = await this.effective(row), v = s.content;
            if (actor) {
                try {
                    await this.accessContext(v.scope, actor);
                }
                catch {
                    continue;
                }
            }
            if (filters.from && v.arrival?.max < Date.parse(filters.from) || filters.to && v.departure?.min > Date.parse(filters.to))
                continue;
            if (filters.direction && filters.direction !== 'BOTH' && v.routeBinding?.direction !== filters.direction)
                continue;
            if (v.routeBinding?.routeId !== routeId || v.routeBinding.signature !== signature)
                continue;
            if(filters.placeId&&![v.from.placeId,v.to.placeId].includes(filters.placeId))continue;if(regionPlaces&&![v.from.placeId,v.to.placeId].some(id=>regionPlaces.includes(id)))continue;
            if(filters.projectId||filters.status){const ends=await Promise.all([this.occurrence(row.fromOccurrenceId),this.occurrence(row.toOccurrenceId)]);if(filters.projectId&&ends[0]!.projectId!==filters.projectId)continue;if(filters.status&&!ends.some(o=>(o.decision?.status??'UNJUDGED')===filters.status))continue;}
            const elapsed = v.manual.elapsed ? v.manual.elapsed.value : v.elapsed;
            const distance = v.manual.distanceKm ? v.manual.distanceKm.value : v.distanceKm;
            observations.push({includeLine:!v.manual.lineExcluded?.value&&!v.quality?.reasons?.length&&(v.rawPath?.length??0)>1,timeOrigin: (p.timeBasis === 'MOVING' ? v.manual.moving : v.manual.elapsed)?.value != null ? 'HUMAN' : 'GPS', distanceOrigin: v.manual.distanceKm?.value != null ? 'HUMAN' : 'GPS', id: s.id, valid: s.effectiveValid, includeTime: (v.autoIncludeTime || (p.timeBasis === 'MOVING' ? v.manual.moving : v.manual.elapsed)?.value != null) && !(v.manual.timeExcluded?.value), includeDistance: (v.autoIncludeDistance || v.manual.distanceKm?.value != null) && !(v.manual.distanceExcluded?.value), elapsed, moving: v.manual.moving ? v.manual.moving.value : v.stopReviewRequired ? null : v.moving, distanceKm: distance, at: v.arrival?.max ?? 0, direction: v.routeBinding.direction, vehicle: v.scope.vehicle ?? null, variant: v.scope.variant ?? null });
        }
        const estimate=resolveTelemetryEstimate({observations,...p,policy:values,now:Date.now()});
        const evidence=[];for(const sampleId of estimate.sampleIds.time){const segment=rows.find(r=>r.id===sampleId);if(!segment)continue;const version=await this.db.catalogTelemetrySegmentVersion.findUniqueOrThrow({where:{segmentId_number:{segmentId:sampleId,number:segment.latestRevision}}}),v=version.content as unknown as {policyVersion:number;stopReviewRequired?:boolean;stops?:TelemetryStop[]};evidence.push({id:sampleId,revision:segment.latestRevision,policyVersion:v.policyVersion,stopReviewRequired:!!v.stopReviewRequired,stops:(v.stops??[]).map(s=>({id:s.id,minutes:(s.end-s.start)/60000,confirmed:s.confirmed,separate:s.separate,reason:s.reason}))});}
        return { state: policy ? 'READY' : 'MANUAL_ONLY', queryWindow: filters, computedAt: new Date().toISOString(), routeId, routeVersion: route.currentVersionNumber, profile: p, policyVersion: policy?.version ?? null, ...estimate,evidence };
    }
    async merge(payload: Record<string, unknown>, actor: CatalogResolvedActor) { const data = parse(z.object({ ids: z.array(id).min(2).max(10), expected: z.array(target).min(2).max(10), groupKey: id, inheritManualFrom: id.nullable().optional(), primary: z.object({ source: z.string(), eventId: id }).strict(), reason: z.string().min(1).max(500) }).strict(), payload); if (new Set(data.ids).size !== data.ids.length)
        fail('VALIDATION_FAILED', '병합 발생ID가 중복되었습니다.'); const old = []; for (const value of data.ids) {
        const o = await this.occurrence(value);
        await this.accessContext(o.context, actor);
        const expected = data.expected.find(t => t.id === value);
        if (!expected || expected.expectedEvidence !== o.latestEvidence || expected.expectedDecision !== o.latestDecision || (o.context as any).supersededBy)
            fail('CONFLICT', '병합할 발생이 바뀌었습니다.');
        old.push(o);
    } const first = old[0]!, scope = { ...(first.context as any) }; delete scope.transport; delete scope.primary; delete scope.grouping; delete scope.members; delete scope.retainedManual; delete scope.manualOriginOccurrenceId; delete scope.sourceDecisions; for (const o of old) {
        const c = { ...(o.context as any) };
        delete c.transport;
        delete c.primary;
        delete c.grouping;
        delete c.members;
        delete c.retainedManual;
        delete c.manualOriginOccurrenceId;
        delete c.sourceDecisions;
        if (o.projectId !== first.projectId || h(c) !== h(scope))
            fail('SCOPE_CONFLICT', '서로 다른 프로젝트/참여·자원 범위를 병합할 수 없습니다.');
    } const events = old.flatMap(o => o.evidence?.events ?? []); if (!events.some(e => e.source === data.primary.source && e.eventId === data.primary.eventId))
        fail('VALIDATION_FAILED', '실제로 보존된 대표 원천을 선택해주세요.'); const key = h(['MANUAL_GROUP', first.projectId, data.groupKey]); if (await this.db.catalogTelemetryOccurrence.findUnique({ where: { physicalKey: key } }))
        fail('CONFLICT', '이미 존재하는 물리적 발생 그룹입니다.'); const hasManual = old.some(row => Object.keys(row.decision?.manual ?? {}).length); const chosen = data.inheritManualFrom ? old.find(row => row.id === data.inheritManualFrom) : null; if (hasManual && (!chosen || !Object.keys(chosen.decision?.manual ?? {}).length))
        fail('REVIEW_REQUIRED', '기존 수동값을 비교하고 유지할 실제 발생을 선택해주세요.'); const retainedManual = chosen?.decision?.manual ?? {}; const ctx = { ...scope, retainedManual, manualOriginOccurrenceId: chosen?.id ?? null, sourceDecisions: old.map(row => ({ id: row.id, number: row.latestDecision })), grouping: 'MANUAL_GROUP', primary: data.primary, transport: 'EXPLICIT_GROUP', members: data.ids }; const o = await this.db.catalogTelemetryOccurrence.create({ data: { physicalKey: key, projectId: first.projectId, context: j(ctx) } }); const content = { events, context: ctx }; await this.db.catalogTelemetryEvidence.create({ data: { occurrenceId: o.id, generation: 1, content: j(content), contentHash: h(content) } }); await this.db.catalogTelemetryOccurrence.update({ where: { id: o.id }, data: { latestEvidence: 1 } }); for (const original of old)
        await this.db.catalogTelemetryOccurrence.update({ where: { id: original.id }, data: { context: j({ ...original.context as any, supersededBy: o.id }) } }); await this.invalidate(data.ids, 'EXPLICIT_GROUPING'); return result({ id: o.id, members: data.ids }, true); }
    async workspace(filters: Record<string, unknown>, actor: CatalogResolvedActor) { filters=parse(z.object({visitTotals:z.boolean().optional(),reviewOnly:z.boolean().optional(),relatedPlaceId:z.string().max(191).optional(),occurrenceId:z.string().max(191).optional(),projectId:z.string().max(191).optional(),placeId:z.string().max(191).optional(),regionId:z.string().max(191).optional(),status:z.enum(['UNJUDGED','REVIEW','CONFIRMED','MANUAL','UNLINKED','HOLD']).optional(),from:z.string().datetime({offset:true}).optional(),to:z.string().datetime({offset:true}).optional()}).strict(),filters); for (const key of ['from', 'to'])
        if (filters[key] && !z.string().datetime({ offset: true }).safeParse(filters[key]).success)
            fail('VALIDATION_FAILED', '기간 필터는 시간대가 있는 ISO 시각이어야 합니다.'); if (filters.from && filters.to && Date.parse(String(filters.from)) > Date.parse(String(filters.to)))
        fail('VALIDATION_FAILED', '기간이 역전되었습니다.'); let regionPlaces: string[] | null = null; if (filters.regionId) {
        regionPlaces = (await this.db.catalogContentSource.findMany({ where: { kind: 'PLACE' }, include: { currentVersion: true } })).filter(row => ((row.currentVersion?.content as any)?.placeRegions ?? []).some((r: any) => r.regionId === filters.regionId)).map(row => row.entityId);
    } const policies = await this.db.catalogTelemetryPolicy.findMany({ orderBy: { version: 'desc' }, take: 100 }); const currentPlaces=await this.places();const approvedPolicy=policies.find(p=>p.status==='APPROVED');const occurrences = []; let visitTotal = 0, reviewTotal = 0; const projectId=typeof filters.projectId==='string'&&filters.projectId?filters.projectId:undefined; let cursor:string|undefined,done=false;while((filters.visitTotals || occurrences.length<=500)&&!done){const sources=await this.db.catalogTelemetryOccurrence.findMany({where:{projectId,...(typeof filters.occurrenceId==='string'?{id:filters.occurrenceId}:{})},orderBy:[{createdAt:'desc'},{id:'desc'}],take:200,...(cursor?{cursor:{id:cursor},skip:1}:{})});if(!sources.length)break;cursor=sources.at(-1)!.id;done=sources.length<200;for(const row of sources){if(!filters.visitTotals && occurrences.length>500)break;
        const o = await this.occurrence(row.id);
        try {
            await this.accessContext(o.context, actor);
        }
        catch {
            continue;
        }
        if ((o.context as any).supersededBy)
            continue;
        if (filters.relatedPlaceId && o.decision?.placeId !== filters.relatedPlaceId && !o.decision?.auto?.candidates?.some((candidate: {place: {id: string}}) => candidate.place.id === filters.relatedPlaceId)) continue;
        if (filters.placeId && o.decision?.placeId !== filters.placeId)
            continue;
        if (regionPlaces && !regionPlaces.includes(o.decision?.placeId))
            continue;
        if (filters.status && (o.decision?.status??'UNJUDGED') !== filters.status)
            continue;
        if((filters.from||filters.to)&&!o.evidence?.events?.some((e:any)=>{const start=typeof e.startedAt==='number'?e.startedAt:e.endedAt,end=typeof e.endedAt==='number'?e.endedAt:start;return typeof start==='number'&&typeof end==='number'&&(!filters.from||end>=Date.parse(String(filters.from)))&&(!filters.to||start<=Date.parse(String(filters.to)));}))continue;
        const needsReview = o.latestDecision === 0 || !!o.decision?.manual?.hold?.value || o.decision?.evidenceGeneration !== o.latestEvidence || o.decision?.policyVersion!==approvedPolicy?.version || !!o.decision?.placeId && currentPlaces.find(p=>p.id===o.decision.placeId&&p.usageStatus==='ACTIVE')?.factHash!==o.decision?.place?.factHash;
        const needsPlace = needsReview || !o.decision?.placeId;
        visitTotal++;
        if (needsPlace) reviewTotal++;
        if ((!filters.reviewOnly || needsPlace) && occurrences.length <= 500) occurrences.push({ ...o, needsReview });
    }} const hasMore=occurrences.length>500;if(hasMore)occurrences.pop();const segments = []; for (const row of await this.db.catalogTelemetrySegment.findMany({where:projectId?{fromOccurrence:{projectId}}:undefined})) {
        try {
            const s = await this.effective(row);
            await this.accessContext(s.content.scope, actor);
            if (filters.placeId && ![s.content.from.placeId, s.content.to.placeId].includes(filters.placeId))
                continue;
            if (regionPlaces && ![s.content.from.placeId, s.content.to.placeId].some(id => regionPlaces!.includes(id)))
                continue;
            if (filters.from && s.content.arrival?.max < Date.parse(String(filters.from)) || filters.to && s.content.departure?.min > Date.parse(String(filters.to)))
                continue;
            if(filters.status){const endpoints=await Promise.all([this.occurrence(row.fromOccurrenceId),this.occurrence(row.toOccurrenceId)]);if(!endpoints.some(o=>(o.decision?.status??'UNJUDGED')===filters.status))continue;}
            segments.push(s);
        }
        catch (error) {
            if ((error as any).code === 'NOT_FOUND')
                continue;
            throw error;
        }
    } const followups = actor.role === 'ADMIN' ? await this.db.catalogFollowup.findMany({ where: { kind: { in: ['REBUILD_TELEMETRY', 'REBUILD_DERIVATIONS'] }, status: { in: ['PENDING', 'REVIEW_REQUIRED'] } }, select: { id: true, kind: true, status: true, createdAt: true }, take: 100 }) : []; return { ...(filters.visitTotals ? {visitTotal, reviewTotal} : {}), followups, policies, defaultReviewDraft: telemetryReviewDraft, occurrences, segments, hasMore, adapters: { leadersteps: { state: process.env.CATALOG_TELEMETRY_LIVE_READ === 'enabled' ? 'READ_ENABLED_NOT_SYNCED' : 'READ_DISABLED', deviceId: 'UNSUPPORTED', sourceReceivedAt: 'UNSUPPORTED', eventId: 'client_id / place_visits.id', accuracy: 'location_logs.accuracy', sourceUserId: 'user_id' }, mapEstimate: { state: 'UNINTEGRATED', reason: '지도 길찾기 API의 지원/키/운영 조건이 확인되지 않았습니다.' }, legacy: { state: 'PRESERVED_NOT_MIGRATED', reason: '기존 native 판정/관측은 원본 보존, 원시 근거 연결 전 통계에 합치지 않습니다.' } } }; }
    async rebuildCommand(payload: Record<string, unknown>, actor?: CatalogResolvedActor) { const targets = parse(z.array(target).min(1).max(100), payload.targets); if (payload.basisHash !== h(await this.basis(targets)))
        fail('STALE_PREVIEW', '파생 처리보다 새로운 근거/판정/수동값이 있습니다. 재비교해주세요.'); for (const t of targets) {
        const o = await this.occurrence(t.id);
        if (actor)
            await this.accessContext(o.context, actor);
        if (o.latestEvidence !== t.expectedEvidence || o.latestDecision !== t.expectedDecision || o.decision?.evidenceGeneration !== o.latestEvidence)
            fail('REVIEW_REQUIRED', '최신 근거에 대한 판정을 먼저 채택해주세요.');
    } const before = await this.db.catalogTelemetrySegment.findMany({ select: { id: true, latestRevision: true }, orderBy: { id: 'asc' } }); await this.rebuild(targets.map(t => t.id), actor ? [] : parse(z.array(z.string().length(64)).max(100), payload.additionalPairKeys ?? [])); const after = await this.db.catalogTelemetrySegment.findMany({ select: { id: true, latestRevision: true }, orderBy: { id: 'asc' } }); const changed = h(before) !== h(after); return result({ targets, derivation: changed ? 'SUCCEEDED' : 'UNCHANGED' }, changed); }
    async followup(payload: Record<string, unknown>) {
        const pending = await this.db.catalogFollowup.findMany({ where: { ...(typeof payload.taskId === 'string' ? { id: payload.taskId } : {}), status: { in: ['PENDING', 'REVIEW_REQUIRED'] } }, take: 100 });
        let changed = false;
        const rows = [];
        for (const task of pending) {
            if (task.kind === 'REBUILD_TELEMETRY') {
                try {
                    await this.rebuildCommand(task.payload as Record<string, unknown>);
                    await this.db.catalogFollowup.update({ where: { id: task.id }, data: { status: 'SUCCEEDED' } });
                    rows.push({ id: task.id, status: 'SUCCEEDED' });
                    changed = true;
                }
                catch (error) {
                    if (!['STALE_PREVIEW', 'REVIEW_REQUIRED'].includes((error as any).code))
                        throw error;
                    await this.db.catalogFollowup.update({ where: { id: task.id }, data: { status: 'REVIEW_REQUIRED' } });
                    rows.push({ id: task.id, status: 'REVIEW_REQUIRED', reason: (error as any).code });
                    changed = true;
                }
                continue;
            }
            const source = task.payload as any;
            const places = await this.places();
            let pendingReview = false, invalidated = 0;
            for (const segment of await this.db.catalogTelemetrySegment.findMany()) {
                const s = await this.effective(segment);
                if (source.kind === 'PLACE' && ![s.content.from.placeId, s.content.to.placeId].includes(source.entityId))
                    continue;
                if (source.kind === 'ROUTE' && s.content.routeBinding?.routeId !== source.entityId)
                    continue;
                if (source.kind === 'ROUTE' && s.classificationNeedsReview) {
                    pendingReview = true;
                    continue;
                }
                if (!s.effectiveValid) {
                    pendingReview = true;
                    if (!s.content.invalidated) {
                        await this.segmentWrite(segment, { ...s.content, invalidated: true, invalidationReason: 'SOURCE_POLICY_DRIFT' });
                        invalidated++;
                    }
                }
            }
            if (source.kind === 'PLACE')
                for (const row of await this.db.catalogTelemetryOccurrence.findMany()) {
                    const o = await this.occurrence(row.id);
                    if (o.decision?.placeId === source.entityId && o.decision.place?.factHash !== places.find(p => p.id === source.entityId)?.factHash)
                        pendingReview = true;
                }
            const status = pendingReview ? 'REVIEW_REQUIRED' : 'SUCCEEDED';
            await this.db.catalogFollowup.update({ where: { id: task.id }, data: { status } });
            rows.push({ id: task.id, status, invalidated, analysis: pendingReview ? 'REVIEW_REQUIRED_NOT_AUTO_ADOPTED' : 'UNCHANGED' });
            changed = true;
        }
        return result({ rows }, changed);
    }
    async importPreview(payload: Record<string, unknown>, actor: CatalogResolvedActor) { const raw = payload.source as any; const ctx = parse(context, payload.context); await this.accessContext(ctx, actor); const adapted = adaptLeaderstepsEvidence(raw); const rows = []; for (const item of adapted) {
        const identity = await this.db.catalogTelemetryIdentity.findUnique({ where: { source_eventId: { source: item.event.source, eventId: item.event.eventId } } });
        let o = identity ? await this.occurrence(identity.occurrenceId) : null;
        if ((o?.context as any)?.supersededBy)
            o = await this.occurrence((o!.context as any).supersededBy);
        const old = o?.evidence?.events?.find((e: any) => e.source === item.event.source && e.eventId === item.event.eventId);
        rows.push({ ...item, context: ctx, groupKey: null, expectedGeneration: o?.latestEvidence ?? 0, status: old && h(old) === h(item.event) ? 'UNCHANGED' : o ? 'RAW_UPDATE_REVIEW_REQUIRED' : 'NEW_SOURCE_EVENT', occurrenceId: o?.id ?? null });
    } return { rows, request: { rows: rows.map(({ status, occurrenceId, ...row }) => row) }, capabilities: { deviceId: 'UNSUPPORTED', receivedAt: 'UNSUPPORTED', network: 'NOT_CALLED', sourceSchema: 'leadersteps/supabase/schema.sql' }, automaticAdoption: false }; }
    // Executed inside the command bus transaction: criterion and selected heads commit together.
    async ruleApply(payload: Record<string, unknown>, actor: CatalogResolvedActor) {
        const data = parse(z.object({ placeId: id, expectedVersion: z.number().int().positive(), mode: z.enum(['STAY', 'PASS']), radiusM: positive, minStayMinutes: finite.min(0).nullable(), targets: z.array(target).min(1).max(100).refine(v => new Set(v.map(t => t.id)).size === v.length), policyVersion: z.number().int().positive(), basisHash: z.string().length(64), reason: z.string().min(1).max(500) }).strict(), payload);
        if (h(await this.basis(data.targets, actor)) !== data.basisHash)
            fail('STALE_PREVIEW', '근거 또는 장소 기준이 바뀌었습니다. 다시 비교해주세요.');
        const before = await this.db.catalogContentSource.findUnique({ where: { kind_entityId: { kind: 'PLACE', entityId: data.placeId } }, include: { currentVersion: true } });
        if (before?.currentVersionNumber !== data.expectedVersion)
            fail('STALE_PREVIEW', '장소 기준 버전이 바뀌었습니다. 다시 비교해주세요.');
        const draft = { placeId: data.placeId, mode: data.mode, radiusM: data.radiusM, minStayMinutes: data.minStayMinutes };
        const preview = await this.preview({ targets: data.targets, policyVersion: data.policyVersion, retainProtected: false, placeDraft: draft }, actor);
        if (preview.rows.some(row => row.status !== 'CHANGED'))
            fail('SELECTION_CHANGED', '변경 가능한 기록만 선택해주세요. 보호·유지·실패 기록은 반영할 수 없습니다.');
        const saved = await this.rule({ ...draft, expectedVersion: data.expectedVersion, reason: data.reason });
        // Recompute the basis only after our own rule write; competing writes are locked out.
        const applied = await this.apply({ targets: data.targets, policyVersion: data.policyVersion, retainProtected: false, basisHash: h(await this.basis(data.targets)), reason: data.reason }, actor);
        if (applied.rows.some((row: { status: string }) => !['SUCCEEDED', 'UNCHANGED'].includes(row.status)))
            fail('SELECTION_CHANGED', '저장 중 선택 기록을 반영할 수 없어 기준 저장도 취소했습니다. 다시 비교해주세요.');
        const followups = [saved, applied].flatMap(value => '_followup' in value ? [value._followup] : []);
        return { ...applied, _followup: undefined, source: saved.source, _followups: followups,
            _auditBefore: { source: before, decisions: preview.rows.map(row => ({ id: row.id, content: row.before })) },
            _auditAfter: { source: saved.source, decisions: applied.rows },
            _command: { status: 'SUCCEEDED', changed: true } };
    }
    async rule(payload: Record<string, unknown>) { const data = parse(z.object({ placeId: id, expectedVersion: z.number().int().positive(), mode: z.enum(['STAY', 'PASS']), radiusM: positive, minStayMinutes: finite.min(0).nullable(), reason: z.string().min(1).max(500) }).strict(), payload); if (data.mode === 'STAY' && data.minStayMinutes == null)
        fail('VALIDATION_FAILED', '체류 판정에는 최소 체류 기준이 필요합니다.'); const before = await this.db.catalogContentSource.findUnique({ where: { kind_entityId: { kind: 'PLACE', entityId: data.placeId } } }); const source = await new CatalogPlacementService(this.db).write({ kind: 'PLACE', entityId: data.placeId, expectedVersionNumber: data.expectedVersion, placements: [], reason: data.reason }, { visitJudgmentType: data.mode, visitRadiusM: data.radiusM, visitMinStayMinutes: data.mode === 'PASS' ? null : data.minStayMinutes }, 'GPS_PLACE_RULE_SAVED'); if (source!.currentVersionNumber === before?.currentVersionNumber)
        return result({ source }, false); return { ...result({ source }, true), _followup: { kind: 'REBUILD_DERIVATIONS', payload: { kind: 'PLACE', entityId: data.placeId } } }; }
    private async sampleBasis(payload: Record<string, unknown>, actor: CatalogResolvedActor) { const o = await this.occurrence(String(payload.occurrenceId)); await this.accessContext(o.context, actor); if (o.latestEvidence !== payload.expectedEvidence)
        fail('CONFLICT', '표본 근거가 바뀌었습니다.'); const points = (o.evidence?.events ?? []).flatMap((e: any) => e.points); const selected = points.find((p: any) => p.eventId === payload.pointId); if (!selected || selected.lat == null || selected.lng == null)
        fail('VALIDATION_FAILED', '현재 근거의 실제 좌표 표본을 선택해주세요.'); const values = payload.values as Record<string, unknown>; if (!values || values.latitude !== selected.lat || values.longitude !== selected.lng)
        fail('VALIDATION_FAILED', '보정 좌표는 선택한 원시 표본과 같아야 합니다.'); return {o,selected,values}; }
    async validateJobInput(operation:string,payload:Record<string,unknown>,actor:CatalogResolvedActor){
        if(operation==='GPS_SAMPLE_PLACE'){
            const {o}=await this.sampleBasis(payload,actor);
            const place=payload.placeId?await this.db.catalogContentSource.findUnique({where:{kind_entityId:{kind:'PLACE',entityId:String(payload.placeId)}}}):null;
            if(payload.placeId&&(!place||place.currentVersionNumber!==payload.expectedPlaceVersion))fail('CONFLICT','표본을 적용할 장소 버전이 바뀌었습니다.');
            return {occurrenceId:o.id,evidenceGeneration:o.latestEvidence,placeVersion:place?.currentVersionNumber??null};
        }
        const d=parse(telemetryImportJobSchema,payload);
        for(const row of d.rows)await this.accessContext(row.context,actor);
        return {eventCount:d.rows.length};
    }
    async jobRetryInput(operation:string,old:Record<string,unknown>,edits:Record<string,unknown>,reason:string,actor:CatalogResolvedActor){
        if(operation==='GPS_SAMPLE_PLACE'){
            const o=await this.occurrence(String(old.occurrenceId));
            await this.accessContext(o.context,actor);
            const place=old.placeId?await this.db.catalogContentSource.findUnique({where:{kind_entityId:{kind:'PLACE',entityId:String(old.placeId)}},include:{currentVersion:true}}):null;
            const oldValues=old.values as Record<string,unknown>,values=place?.currentVersion?{...currentPlaceValues(place.currentVersion.content),latitude:oldValues.latitude,longitude:oldValues.longitude}:{...oldValues,...edits};
            const payload={...old,reason,expectedEvidence:o.latestEvidence,expectedPlaceVersion:place?.currentVersionNumber??null,values};
            const current=await this.validateJobInput(operation,payload,actor);
            return {payload,comparison:{previousEvidence:old.expectedEvidence,previousPlaceVersion:old.expectedPlaceVersion,current}};
        }
        const payload=parse(telemetryImportJobSchema,{...old,reason}),comparison=[];
        for(const row of payload.rows){
            await this.accessContext(row.context,actor);
            const identity=await this.db.catalogTelemetryIdentity.findUnique({where:{source_eventId:{source:row.event.source,eventId:row.event.eventId}}});
            const physical=identity?null:await this.db.catalogTelemetryOccurrence.findUnique({where:{physicalKey:h(row.groupKey?['MANUAL_GROUP',row.projectId,row.groupKey]:['SOURCE_EVENT',row.projectId,row.event.source,row.event.eventId])}});
            let o=identity||physical?await this.occurrence(identity?.occurrenceId??physical!.id):null;
            const superseded=(o?.context as {supersededBy?:string}|null)?.supersededBy;if(superseded)o=await this.occurrence(superseded);
            if(o&&o.projectId!==row.projectId)fail('IDENTITY_CONFLICT','원천 이벤트의 프로젝트가 바뀔 수 없습니다.');
            const previous=row.expectedGeneration, current=o?.latestEvidence??0, existing=o?.evidence?.events?.find((e:TelemetryRawEvent)=>e.source===row.event.source&&e.eventId===row.event.eventId);
            if(previous!==current&&existing&&h(existing)!==h(row.event))fail('REVIEW_REQUIRED','같은 원천 기록이 변경됐습니다. 방문 검토에서 최신 원천을 다시 비교해주세요.');
            row.expectedGeneration=current;comparison.push({projectId:row.projectId,previousGeneration:previous,currentGeneration:current,same:!!existing&&h(existing)===h(row.event)});
        }
        return {payload,comparison};
    }
    async sample(payload:Record<string,unknown>,actor:CatalogResolvedActor){
        const {o,selected,values}=await this.sampleBasis(payload,actor);
        const source = await new CatalogPlaceService(this.db).save('PLACE_SAVE', { kind: 'PLACE', entityId: payload.placeId ?? null, expectedVersionNumber: payload.expectedPlaceVersion ?? null, values: { ...values, coordinateProvenance: { origin: 'SAMPLE', sourceId: selected.eventId, note: 'GPS occurrence ' + o.id + ' evidence ' + o.latestEvidence } }, reason: payload.reason }); return { ...result({ source, occurrenceId: o.id, evidenceGeneration: o.latestEvidence }, source!.currentVersionNumber !== payload.expectedPlaceVersion), ...(source!.currentVersionNumber !== payload.expectedPlaceVersion ? {_followup: { kind: 'REBUILD_DERIVATIONS', payload: { kind: 'PLACE', entityId: source!.entityId } }} : {}) }; }
    async policyApply(payload: Record<string, unknown>, actor: CatalogResolvedActor) { const data = payload as any; if (data.basisHash !== h(await this.basis(data.targets)))
        fail('STALE_PREVIEW', '기준/근거가 바뀌었습니다.'); const approved = await this.savePolicy({ expectedVersion: data.expectedVersion, draftVersion: data.draftVersion }, actor, true); const policyVersion = approved.policy.version; const targets = parse(z.array(target).min(1).max(100), data.targets); const applied = await this.apply({ targets, policyVersion, retainProtected: data.retainProtected ?? false, basisHash: h(await this.basis(targets)), reason: data.reason }, actor); return { ...applied, approvedPolicy: approved.policy, _command: { status: 'SUCCEEDED', changed: true }, _auditBefore: { draftVersion: data.draftVersion }, _auditAfter: { policy: approved.policy, rows: applied.rows } }; }
    async history(payload: Record<string, unknown>, actor: CatalogResolvedActor) { if (payload.kind === 'SEGMENT') {
        const segment = await this.db.catalogTelemetrySegment.findUnique({ where: { id: String(payload.id) } });
        if (!segment)
            fail('NOT_FOUND', '구간이 없습니다.');
        const current = await this.effective(segment);
        await this.accessContext(current.content.scope, actor);
        const versions = await this.db.catalogTelemetrySegmentVersion.findMany({ where: { segmentId: segment.id }, orderBy: { number: 'desc' }, take: 20 });
        return { versions: versions.map(row => ({ ...row, content: checked(row) })), hasMore: segment.latestRevision > 20 };
    } const occurrence = await this.occurrence(String(payload.id)); await this.accessContext(occurrence.context, actor); const evidence = await this.db.catalogTelemetryEvidence.findMany({ where: { occurrenceId: occurrence.id }, orderBy: { generation: 'desc' }, take: 20 }), decisions = await this.db.catalogTelemetryDecision.findMany({ where: { occurrenceId: occurrence.id }, orderBy: { number: 'desc' }, take: 20 }); return { evidence: evidence.map(row => ({ ...row, content: checked(row) })), decisions: decisions.map(row => ({ ...row, content: checked(row) })), hasMore: occurrence.latestEvidence > 20 || occurrence.latestDecision > 20 }; }
    async primary(payload: Record<string, unknown>, actor: CatalogResolvedActor) { const data = parse(z.object({ id, expectedEvidence: z.number().int().positive(), source: z.string(), eventId: id, reason: z.string().min(1).max(500) }).strict(), payload); const o = await this.occurrence(data.id); await this.accessContext(o.context, actor); if (o.latestEvidence !== data.expectedEvidence)
        fail('CONFLICT', '대표 원천을 고르기 전 근거가 바뀌었습니다.'); if (!o.evidence.events.some((e: any) => e.source === data.source && e.eventId === data.eventId))
        fail('NOT_FOUND', '현재 보존된 원천을 선택해주세요.'); const primary = { source: data.source, eventId: data.eventId }; if (h((o.context as any).primary ?? null) === h(primary))
        return result({ id: o.id }, false); const ctx = { ...o.context as any, primary }, content = { events: o.evidence.events, context: ctx }; await this.db.catalogTelemetryEvidence.create({ data: { occurrenceId: o.id, generation: o.latestEvidence + 1, content: j(content), contentHash: h(content) } }); await this.db.catalogTelemetryOccurrence.update({ where: { id: o.id }, data: { context: j(ctx), latestEvidence: o.latestEvidence + 1 } }); await this.invalidate([o.id], 'REPRESENTATIVE_SOURCE_CHANGED'); return result({ id: o.id, generation: o.latestEvidence + 1 }, true, undefined, o.context); }
    async command(operation: string, payload: Record<string, unknown>, actor: CatalogResolvedActor): Promise<any> { switch (operation) {
        case 'GPS_PRIMARY': return this.primary(payload, actor);
        case 'GPS_REBUILD': return this.rebuildCommand(payload, actor);
        case 'GPS_RULE_APPLY': return this.ruleApply(payload, actor);
        case 'GPS_RULE_SAVE': return this.rule(payload);
        case 'GPS_SAMPLE_PLACE': return this.sample(payload, actor);
        case 'GPS_POLICY_APPLY': return this.policyApply(payload, actor);
        case 'GPS_IMPORT': return this.import(payload, actor);
        case 'GPS_POLICY_SAVE': return this.savePolicy(payload, actor);
        case 'GPS_POLICY_APPROVE': return this.savePolicy(payload, actor, true);
        case 'GPS_APPLY': return this.apply(payload, actor);
        case 'GPS_DECIDE': return this.decide(payload, actor);
        case 'GPS_SEGMENT_EDIT': return this.segmentEdit(payload, actor);
        case 'GPS_STOPS_SAVE': return this.segmentEdit(payload, actor, true);
        case 'GPS_ROUTE_REPRESENTATIVE': return this.saveRouteRepresentative(payload, actor);
        case 'GPS_ROUTE_PROFILE': return this.routeProfile(payload);
        case 'GPS_ROUTE_BIND': return this.bindRoute(payload, actor);
        case 'GPS_MERGE': return this.merge(payload, actor);
        case 'GPS_FOLLOWUP': return this.followup(payload);
        default: fail('VALIDATION_FAILED', '지원하지 않는 GPS 명령입니다.');
    } }
}
