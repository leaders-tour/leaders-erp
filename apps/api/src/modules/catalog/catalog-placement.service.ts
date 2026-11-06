import {adoptionReferenceEditsSchema} from '@tour/validation';
import {journeyTimeSchema,projectJourneyTime,blockSourceClockLocked,journeyBlockEditsSchema,journeyAnalysisSchema} from '@tour/validation';
import {formulaVersionIssues} from '@tour/validation';
import {assertBlockMovements} from './catalog-block-movement.service';
import {assertBlockGroupPlaces,assertBlockResourceRoutes} from './catalog-block-groups.service';
import {blockTimeSchema,resolveBlockTime} from '@tour/validation';
import { retainedCatalogReferences,blockMovementReferences, type CatalogReferenceInput } from './catalog-reference';
import { catalogPolicy } from './catalog-policy';
import { randomUUID } from 'node:crypto';
import { Prisma, type PrismaClient, type CatalogSourceKind } from '@prisma/client';
import { z } from 'zod';
import { DomainError, createValidationError } from '../../lib/errors';
import { canonical, hash, CatalogVersionService } from './catalog-version.service';

const kind = z.enum(['REGION', 'PLACE', 'ROUTE', 'ELEMENT', 'BLOCK', 'JOURNEY']);
const id = z.string().min(1).max(191);
const fieldSchema = z.object({
  fieldKey: z.enum(['NAME', 'CUSTOMER_TEXT', 'DURATION', 'COST', 'START_TIME', 'PARTICIPANTS', 'RESOURCES']),
  adoptedVersionNumber: z.number().int().positive().nullable().default(null),
  sourceFieldPath: z.string().regex(/^[A-Za-z][A-Za-z0-9]*(\.[A-Za-z][A-Za-z0-9]*)*$/).max(100).nullable().default(null),
  hasOverride: z.boolean(),
  overrideValue: z.unknown().optional(),
}).strict().superRefine((value, ctx) => {
  if ((value.adoptedVersionNumber === null) !== (value.sourceFieldPath === null)) ctx.addIssue({ code: 'custom', message: '참조 버전과 필드 경로를 함께 지정해주세요.' });
  if (value.hasOverride !== Object.prototype.hasOwnProperty.call(value, 'overrideValue') || value.overrideValue === undefined && value.hasOverride) {
    ctx.addIssue({ code: 'custom', message: '개별값 지정 여부와 값이 일치하지 않습니다. 명시 null은 비움입니다.' });
  }
});
export const catalogPlacementInputSchema = z.object({
  clientKey: z.string().min(1).max(64),
  placementId: id.nullable().default(null),
  role: z.enum(['SET_MEMBER', 'BLOCK_ELEMENT', 'JOURNEY_BLOCK', 'CONNECTION_ROUTE']),
  childKind: kind,
  childEntityId: id,
  childVersionNumber: z.number().int().positive(),
  dayOffset: z.number().int().nonnegative(),
  fromKey: z.string().min(1).max(64).nullable().default(null),
  toKey: z.string().min(1).max(64).nullable().default(null),
  fields: z.array(fieldSchema).max(7),
}).strict();
const saveSchema = z.object({
  kind: z.enum(['ELEMENT', 'BLOCK', 'JOURNEY']), entityId: id,
  expectedVersionNumber: z.number().int().positive(), reason: z.string().trim().min(1).max(500),
  placements: z.array(catalogPlacementInputSchema).max(200),
}).strict();
export type SaveCatalogPlacementsInput = z.infer<typeof saveSchema>;
type Field = z.infer<typeof fieldSchema>;
type Placement = z.infer<typeof catalogPlacementInputSchema>;

function fail(message: string): never { throw new DomainError('VALIDATION_FAILED', message); }
function json(value: unknown, depth = 0): unknown {
  if (depth > 12) fail('적용값의 중첩 깊이가 너무 큽니다.');
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (Array.isArray(value)) return value.map(item => json(item, depth + 1));
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, json(item, depth + 1)]));
  }
  return fail('적용값은 유한한 JSON 값이어야 합니다.');
}
// Template-owned fields store relative time and parameter definitions only.
// Actual dates, traveler IDs and allocated resources belong to the P02.10 root use.
function templateValue(fieldKey: Field['fieldKey'], value: unknown) {
  if (value === null) return;
  const parameterKey = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/);
  const schema = fieldKey === 'START_TIME' ? z.number().int().min(0).max(1439)
    : fieldKey === 'PARTICIPANTS' ? z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('ALL') }).strict(),
      z.object({ kind: z.literal('COUNT'), count: z.number().int().nonnegative() }).strict(),
      z.object({ kind: z.literal('PARAMETER'), key: parameterKey }).strict(),
    ]) : fieldKey === 'RESOURCES' ? z.array(z.object({ key: parameterKey, quantity: z.number().int().nonnegative() }).strict()).max(20) : null;
  if (schema && !schema.safeParse(value).success) fail('원본의 시간·참여자·자원은 상대 시각 또는 매개변수 정의여야 합니다. 실제 날짜·여행자·자원 배정은 사용본에 저장해주세요.');
}
function inputJson(value: unknown): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  return value === null ? Prisma.JsonNull : canonical(value);
}
function lifecycle(source: { currentVersionNumber: number | null; usageStatus: string; draftCompleteness: string; temporaryApproval: string; revision: number }) {
  return { currentVersionNumber: source.currentVersionNumber, usageStatus: source.usageStatus,
    draftCompleteness: source.draftCompleteness, temporaryApproval: source.temporaryApproval, revision: source.revision };
}

export class CatalogPlacementService {
  constructor(private readonly prisma: PrismaClient | Prisma.TransactionClient) {}

  /** Resolve draft field adoptions with the save rules, without changing a placement. */
  async previewFields(raw: unknown) {
    const item = catalogPlacementInputSchema.parse(raw);
    if (new Set(item.fields.map(f => f.fieldKey)).size !== item.fields.length) fail('배치 적용값 항목이 중복됐습니다.');
    return Promise.all(item.fields.map(value => this.field(item, value)));
  }
  private async atomic<T>(operation: (service: CatalogPlacementService) => Promise<T>): Promise<T> {
    const run = async (tx: Prisma.TransactionClient) => {
      await tx.catalogWriteState.update({ where: { key: 'catalog' }, data: { value: { increment: 0 } } });
      return operation(new CatalogPlacementService(tx));
    };
    return '$transaction' in this.prisma
      ? this.prisma.$transaction(run, { isolationLevel: 'ReadCommitted', maxWait: 10000, timeout: 15000 }) : run(this.prisma);
  }

  async list(kindValue: CatalogSourceKind, entityId: string, number: number) {
    const parsed = z.object({ kind: kind, entityId: id, number: z.number().int().positive() }).safeParse({ kind: kindValue, entityId, number });
    if (!parsed.success) throw createValidationError('배치 조회 입력이 올바르지 않습니다.', parsed.error);
    return this.prisma.catalogVersionPlacement.findMany({
      where: { ownerKind: kindValue, ownerEntityId: entityId, parentVersionNumber: number },
      orderBy: { orderIndex: 'asc' }, include: { fields: { orderBy: { fieldKey: 'asc' } }, childVersion: true },
    });
  }

  private async identity(ownerKind: CatalogSourceKind, ownerId: string, item: Placement) {
    if (item.placementId) {
      const existing = await this.prisma.catalogPlacementIdentity.findUnique({ where: { id: item.placementId } });
      if (existing) {
        if (existing.ownerKind !== ownerKind || existing.ownerEntityId !== ownerId || existing.role !== item.role) fail('다른 원본이나 용도의 배치 ID를 재사용할 수 없습니다. 복제 배치는 새 ID로 생성해주세요.');
        return existing.id;
      }
      // Preserve real legacy placement IDs during explicit registration only.
      const native = item.role === 'BLOCK_ELEMENT' ? await this.prisma.catalogBlockPlacement.findUnique({ where: { id: item.placementId } })
        : item.role === 'JOURNEY_BLOCK' ? await this.prisma.catalogJourneyPlacement.findUnique({ where: { id: item.placementId } })
          : item.role === 'SET_MEMBER' && ownerKind === 'ELEMENT' ? await this.prisma.catalogElementItem.findUnique({ where: { id: item.placementId } })
            : item.role === 'SET_MEMBER' && ownerKind === 'BLOCK' ? await this.prisma.catalogBlockItem.findUnique({ where: { id: item.placementId } }) : null;
      const values = native as unknown as Record<string, unknown> | null;
      const ownerField = item.role === 'BLOCK_ELEMENT' ? 'blockId' : item.role === 'JOURNEY_BLOCK' ? 'journeyId' : ownerKind === 'ELEMENT' ? 'setElementId' : 'setBlockId';
      const childField = item.role === 'BLOCK_ELEMENT' ? 'elementId' : item.role === 'JOURNEY_BLOCK' ? 'blockId' : ownerKind === 'ELEMENT' ? 'memberElementId' : 'memberBlockId';
      if (!values || values[ownerField] !== ownerId || values[childField] !== item.childEntityId) fail('등록되지 않은 배치 ID입니다. 새 배치는 ID를 비워 생성해주세요.');
    }
    return (await this.prisma.catalogPlacementIdentity.create({ data: { id: item.placementId ?? randomUUID(), ownerKind, ownerEntityId: ownerId, role: item.role } })).id;
  }

  private async childVersion(ownerKind: CatalogSourceKind, ownerId: string, item: Placement) {
    const allowed = item.role === 'SET_MEMBER' ? ownerKind === item.childKind && ['ELEMENT', 'BLOCK'].includes(ownerKind)
      : item.role === 'BLOCK_ELEMENT' ? ownerKind === 'BLOCK' && item.childKind === 'ELEMENT'
        : item.role === 'JOURNEY_BLOCK' ? ownerKind === 'JOURNEY' && item.childKind === 'BLOCK'
          : ['BLOCK', 'JOURNEY'].includes(ownerKind) && item.childKind === 'ROUTE';
    if (!allowed) fail('부모·하위 원본 종류와 배치 용도가 일치하지 않습니다.');
    const version = await this.prisma.catalogContentVersion.findUnique({ where: { sourceKind_sourceEntityId_number: {
      sourceKind: item.childKind, sourceEntityId: item.childEntityId, number: item.childVersionNumber,
    } } });
    if (!version) fail('고정할 하위 원본 버전이 없습니다.');
    const content = version.content as Record<string, unknown>;
    if (version.schemaVersion === 1 && (['setItems', 'placements'].some(key => Array.isArray(content[key]) && (content[key] as unknown[]).length > 0))) {
      fail('하위 원본의 구성을 먼저 버전 배치로 고정해주세요.');
    }
    // Check the pinned graph, not the child's mutable latest row.
    const queue = [{ kind: item.childKind, id: item.childEntityId, number: item.childVersionNumber }];
    const seen = new Set<string>();
    while (queue.length) {
      const next = queue.pop()!;
      if (next.kind === ownerKind && next.id === ownerId) fail('원본 자신을 포함하는 순환 배치를 저장할 수 없습니다.');
      const key = JSON.stringify(next);
      if (seen.has(key)) continue;
      seen.add(key);
      if (seen.size > 1000) fail('중첩 배치 검증 범위를 초과했습니다.');
      const children = await this.prisma.catalogVersionPlacement.findMany({ where: { ownerKind: next.kind, ownerEntityId: next.id, parentVersionNumber: next.number } });
      queue.push(...children.map(row => ({ kind: row.childKind, id: row.childEntityId, number: row.childVersionNumber })));
    }
    return version;
  }

  private async field(item: Placement, value: Field) {
    let adoptedValue: unknown = null;
    if (value.adoptedVersionNumber !== null) {
      const source = await this.prisma.catalogContentVersion.findUnique({ where: { sourceKind_sourceEntityId_number: {
        sourceKind: item.childKind, sourceEntityId: item.childEntityId, number: value.adoptedVersionNumber,
      } } });
      if (!source) fail('필드 채택 근거 버전을 찾을 수 없습니다.');
      let current: unknown = source.content;
      for (const key of value.sourceFieldPath!.split('.')) {
        if (!current || typeof current !== 'object' || !Object.prototype.hasOwnProperty.call(current, key)) fail('채택할 필드가 없습니다. 미정 참조로 지정해주세요.');
        current = (current as Record<string, unknown>)[key];
      }
      adoptedValue = json(current);
    }
    const overrideValue = value.hasOverride ? json(value.overrideValue) : null;
    if (value.adoptedVersionNumber !== null) templateValue(value.fieldKey, adoptedValue);
    if (value.hasOverride) templateValue(value.fieldKey, overrideValue);
    if (JSON.stringify([adoptedValue, overrideValue]).length > 16000) fail('필드 적용값이 너무 큽니다.');
    return { fieldKey: value.fieldKey, adoptionState: value.adoptedVersionNumber === null ? 'UNRESOLVED' as const : 'ADOPTED' as const,
      adoptedVersionNumber: value.adoptedVersionNumber, sourceFieldPath: value.sourceFieldPath, adoptedValue,
      hasOverride: value.hasOverride, overrideValue };
  }

  async save(input: SaveCatalogPlacementsInput) {
    const parsed = saveSchema.safeParse(input);
    if (!parsed.success) throw createValidationError('배치 저장 입력이 올바르지 않습니다.', parsed.error);
    return this.write(parsed.data);
  }

  // Internal command boundary: callers validate own-content values and retain pinned rows.
  async write(data: Omit<SaveCatalogPlacementsInput, 'kind'> & { kind: CatalogSourceKind },
    ownValues: Record<string, unknown> = {}, action = 'PLACEMENTS_SAVED', references?: CatalogReferenceInput[], transferredSelections: Array<{childEntityId:string;childVersionNumber:number}> = []) {
    return this.atomic(async service => {
      if (data.placements.length > (await catalogPolicy(service.prisma)).maxPlacements) fail('배치 정책 한도를 초과했습니다.');
      const where = { kind_entityId: { kind: data.kind, entityId: data.entityId } };
      const source = await service.prisma.catalogContentSource.findUnique({ where, include: { currentVersion: true } });
      if (!source?.currentVersion) fail('부모 원본의 기준 버전을 먼저 기록해주세요.');
      if (source.currentVersionNumber !== data.expectedVersionNumber) throw new DomainError('CONFLICT', '부모 버전이 변경되었습니다. 다시 조회해주세요.');
      if (!(await new CatalogVersionService(service.prisma).getSource(data.kind, data.entityId))?.legacyBaseMatchesCurrent) {
        throw new DomainError('CONFLICT', '부모의 기존 내용이 기록된 기준과 다릅니다. 내용 전환 후 다시 저장해주세요.');
      }
      const keys = new Map(data.placements.map((item, index) => [item.clientKey, index]));
      if (keys.size !== data.placements.length) fail('배치 임시 키가 중복되었습니다.');
      const explicitIds = data.placements.flatMap(item => item.placementId ? [item.placementId] : []);
      if (new Set(explicitIds).size !== explicitIds.length) fail('같은 배치 ID를 두 번 사용할 수 없습니다. 반복 배치는 새 ID로 생성해주세요.');
      if(!['USAGE_FIELDS_APPLIED','CONTENT_RESTORED'].includes(action)&&(source.currentVersion.content as Record<string,unknown>).usageFieldEdits){const {reconcileUsageEdits}=await import('./catalog-adoption-tree');const {CatalogPinnedService}=await import('./catalog-pinned.service');const effective=await new CatalogPinnedService(service.prisma).resolve(data.kind,data.entityId,source.currentVersion.number);const liveIds=new Set(data.placements.flatMap(p=>p.placementId?[p.placementId]:[]));ownValues={...ownValues,usageFieldEdits:reconcileUsageEdits(effective,(source.currentVersion.content as Record<string,unknown>).usageFieldEdits,ownValues).filter(e=>!e.placementPath.length||liveIds.has(e.placementPath[0]!))};}
      if(!['USAGE_FIELDS_APPLIED','CONTENT_RESTORED'].includes(action)&&(source.currentVersion.content as Record<string,unknown>).usageReferenceEdits){const live=new Set(data.placements.flatMap(p=>p.placementId?[p.placementId]:[]));ownValues={...ownValues,usageReferenceEdits:adoptionReferenceEditsSchema.parse((source.currentVersion.content as Record<string,unknown>).usageReferenceEdits).filter(e=>live.has(e.placementPath[0]!))};}
      const content = { ...(source.currentVersion.content as Record<string, unknown>), ...ownValues };
      if (data.kind === 'ELEMENT' && content.composition !== 'SET' && data.placements.length > 0) fail('단일 요소에 하위 구성을 저장할 수 없습니다.');
      if (data.kind === 'BLOCK' && data.placements.some(item => item.role === 'SET_MEMBER' && content.shape !== 'SET'
        || item.role === 'BLOCK_ELEMENT' && content.shape !== 'DAY')) fail('블록 종류와 하위 구성 용도가 일치하지 않습니다.');
      const retainedRows=await service.prisma.catalogVersionPlacement.findMany({where:{ownerKind:data.kind,ownerEntityId:data.entityId,parentVersionNumber:source.currentVersionNumber!}});
      for(const item of data.placements){
        const retained=retainedRows.some(row=>row.placementId===item.placementId&&row.childKind===item.childKind&&row.childEntityId===item.childEntityId&&row.childVersionNumber===item.childVersionNumber);
        const legacy=source.currentVersion.schemaVersion===1?source.currentVersion.content as Record<string,unknown>:{};
        const legacyRows=Array.isArray(legacy[item.role==='SET_MEMBER'?'setItems':'placements'])?legacy[item.role==='SET_MEMBER'?'setItems':'placements'] as Array<Record<string,unknown>>:[];
        const childKey=item.role==='SET_MEMBER'?(data.kind==='ELEMENT'?'memberElementId':'memberBlockId'):item.role==='BLOCK_ELEMENT'?'elementId':item.role==='JOURNEY_BLOCK'?'blockId':null;
        const retainedLegacy=Boolean(item.placementId&&childKey&&legacyRows.some(row=>row.id===item.placementId&&row[childKey]===item.childEntityId));
        if(!retained&&!retainedLegacy&&!transferredSelections.some(s=>s.childEntityId===item.childEntityId&&s.childVersionNumber===item.childVersionNumber)){
          const child=await service.prisma.catalogContentSource.findUnique({where:{kind_entityId:{kind:item.childKind,entityId:item.childEntityId}}});
          if(!child||child.usageStatus!=='ACTIVE')fail('사용 중지된 원본은 새로 선택할 수 없습니다. 기존 고정 배치는 유지됩니다.');
          if(item.childKind==='ELEMENT'&&child.draftCompleteness!=='READY')fail('사용 준비를 마친 일정요소만 새로 선택할 수 있습니다.');
        }
      }
      const normalized: Array<Omit<Placement,'clientKey'|'placementId'|'fromKey'|'toKey'|'fields'> & {placementId:string;orderIndex:number;fromPlacementId:string|null;toPlacementId:string|null;fields:Awaited<ReturnType<typeof service.field>>[]}> = [];
      for (const [orderIndex, item] of data.placements.entries()) {
        const child = await service.childVersion(data.kind, data.entityId, item);
        const parentDays = data.kind === 'ELEMENT' ? 1 : data.kind==='JOURNEY'&&content.journeyTime?journeyTimeSchema.parse(content.journeyTime).totalDays:Number(content.dayCount);
        const localEdit=data.kind==='JOURNEY'&&content.journeyBlockEdits?journeyBlockEditsSchema.parse(content.journeyBlockEdits).find(e=>e.placementKey===item.clientKey||e.placementKey===item.placementId):null;
        const childDays = localEdit?.definition.dayCount??(item.childKind === 'BLOCK' ? Number((child.content as Record<string, unknown>).dayCount) : 1);
        if (!Number.isInteger(parentDays) || !Number.isInteger(childDays) || item.dayOffset + childDays > parentDays) fail('배치 일차가 부모 버전의 일수 범위를 벗어납니다.');
        if (new Set(item.fields.map(field => field.fieldKey)).size !== item.fields.length) fail('같은 배치 필드가 중복되었습니다.');
        const fields = [];
        for (const value of [...item.fields].sort((a, b) => a.fieldKey.localeCompare(b.fieldKey))) fields.push(await service.field(item, value));
        normalized.push({ placementId: await service.identity(data.kind, data.entityId, item), role: item.role,
          childKind: item.childKind, childEntityId: item.childEntityId, childVersionNumber: item.childVersionNumber,
          orderIndex, dayOffset: item.dayOffset, fromPlacementId: null as string | null, toPlacementId: null as string | null, fields });
      }
      for (const [index, item] of data.placements.entries()) {
        if (item.role !== 'CONNECTION_ROUTE') {
          if (item.fromKey !== null || item.toKey !== null) fail('연결 이동 이외의 배치에 출발·도착 배치를 지정할 수 없습니다.');
          continue;
        }
        const from = keys.get(item.fromKey ?? ''); const to = keys.get(item.toKey ?? '');
        const fromRow = from === undefined ? undefined : normalized[from];
        const toRow = to === undefined ? undefined : normalized[to];
        if (!fromRow || !toRow || from === undefined || to === undefined || from >= to || fromRow.role === 'CONNECTION_ROUTE' || toRow.role === 'CONNECTION_ROUTE') fail('연결 이동은 같은 부모의 서로 다른 선후 배치를 가리켜야 합니다.');
        normalized[index]!.fromPlacementId = fromRow.placementId;
        normalized[index]!.toPlacementId = toRow.placementId;
      }
      if(data.kind==='JOURNEY'&&content.journeyTime!==undefined){
        const time=journeyTimeSchema.parse(content.journeyTime),aliases=new Map<string,string>();
        data.placements.forEach((p,i)=>{aliases.set(p.clientKey,normalized[i]!.placementId);if(p.placementId)aliases.set(p.placementId,normalized[i]!.placementId);});
        time.entries=time.entries.map(e=>({...e,placementKey:aliases.get(e.placementKey)??e.placementKey,anchorKey:e.anchorKey?(aliases.get(e.anchorKey)??e.anchorKey):null}));
        if(content.journeyAnalysis){const a=journeyAnalysisSchema.parse(content.journeyAnalysis),path=(p:string[])=>[aliases.get(p[0]!)??p[0]!,...p.slice(1)];content.journeyAnalysis={...a,customer:a.customer.map(c=>({...c,path:path(c.path)})),commonCosts:a.commonCosts.map(c=>({...c,rows:c.rows.map(r=>({...r,path:path(r.path)}))}))};}
        if(content.journeyBlockEdits){const edits=journeyBlockEditsSchema.parse(content.journeyBlockEdits);content.journeyBlockEdits=edits.map(e=>({...e,placementKey:aliases.get(e.placementKey)??e.placementKey,connections:e.connections.map(l=>({...l,fromPath:[aliases.get(l.fromPath[0])??l.fromPath[0],l.fromPath[1]],toPath:[aliases.get(l.toPath[0])??l.toPath[0],l.toPath[1]]}))}));if((content.journeyBlockEdits as typeof edits).some(e=>!normalized.some(p=>p.placementId===e.placementKey&&p.childVersionNumber===e.baseVersionNumber&&p.childEntityId===e.baseEntityId)))fail('내부 편집과 블록 배치 기준을 함께 유지해주세요.');}
        const {CatalogPinnedService}=await import('./catalog-pinned.service');const blocks=[];
        for(const p of normalized.filter(p=>p.role==='JOURNEY_BLOCK')){const tree=await new CatalogPinnedService(service.prisma).resolve('BLOCK',p.childEntityId,p.childVersionNumber),root=tree.nodes.find(n=>!n.placementPath.length)!,edit=content.journeyBlockEdits?journeyBlockEditsSchema.parse(content.journeyBlockEdits).find(e=>e.placementKey===p.placementId):null,parsed=blockTimeSchema.safeParse(edit?.definition??root.content.blockTime);blocks.push({key:p.placementId,name:String(root.content.name),dayOffset:p.dayOffset,dayCount:edit?.definition.dayCount??Number(root.content.dayCount),definition:parsed.success?parsed.data:null,clockLocked:tree.nodes.some(n=>blockSourceClockLocked(n.content))});}
        const result=projectJourneyTime(time,blocks);if(result.errors.length)fail(result.errors.join(' · '));
        if(result.rows.some(r=>r.dayOffset!==normalized.find(p=>p.placementId===r.key)!.dayOffset))fail('상대 연결의 날짜 배치를 함께 재계산해주세요.');
        content.journeyTime=time;
      }
      if(data.kind==='BLOCK'&&content.blockTime!==undefined){
        const time=blockTimeSchema.safeParse(content.blockTime);if(!time.success||time.data.dayCount!==Number(content.dayCount))fail('블록 날짜·시간 설정의 형식을 검토해주세요.');
        await assertBlockGroupPlaces(service.prisma,time.data);await assertBlockResourceRoutes(service.prisma,time.data);
        const resolved=resolveBlockTime(time.data),eventKeys=new Set(time.data.events.map(e=>e.placementKey));
        if(eventKeys.size!==normalized.length||normalized.some(p=>p.role!=='BLOCK_ELEMENT'||!eventKeys.has(p.placementId)))fail('시간 설정과 고정 배치를 함께 변경해야 합니다.');
        if(resolved.some(r=>r.status==='INVALID'||r.status==='REVIEW_REQUIRED'||r.startDay!==null&&normalized.find(p=>p.placementId===r.placementKey)?.dayOffset!==r.startDay-1))fail('블록 시각·실행·배치 일차를 함께 검토해주세요.');
        const previousTime=blockTimeSchema.safeParse((source.currentVersion.content as Record<string,unknown>).blockTime);
        const formulaIssues=formulaVersionIssues({fatigue:{formula:previousTime.success?previousTime.data.analysis?.fatigue:undefined}},{fatigue:{formula:time.data.analysis?.fatigue}});if(formulaIssues.length)fail(formulaIssues.join(' · '));
        await assertBlockMovements(service.prisma,time.data,previousTime.success?previousTime.data:null,undefined,normalized.map(p=>({clientKey:p.placementId,childEntityId:p.childEntityId,childVersionNumber:p.childVersionNumber})));
        if(previousTime.success&&time.data.events.some(e=>{const prior=previousTime.data.events.find(p=>p.placementKey===e.placementKey);return prior&&prior.executionId!==e.executionId;}))fail('기존 배치의 실행 식별자는 시각 수정으로 바꾸지 않습니다.');
      }
      const editReferences=data.kind==='JOURNEY'&&content.journeyBlockEdits?journeyBlockEditsSchema.parse(content.journeyBlockEdits).flatMap(e=>e.placeFacts.map(f=>({fieldPath:`journeyBlockEdits.${e.placementKey}.place.${f.id}`,referenceKind:'PLACE' as const,referenceEntityId:f.id,referenceVersionNumber:f.version}))):[];
      const connectionReferences=data.kind==='JOURNEY'&&content.journeyBlockEdits?journeyBlockEditsSchema.parse(content.journeyBlockEdits).flatMap(e=>e.connections.map(l=>({fieldPath:`journeyBlockEdits.${e.placementKey}.move.${l.id}`,referenceKind:'ROUTE' as const,referenceEntityId:l.estimate.routeId,referenceVersionNumber:l.estimate.routeVersion}))):[];
      const branchReferences=adoptionReferenceEditsSchema.parse(content.usageReferenceEdits??[]).map((e,i)=>({fieldPath:`usageReferenceEdits.${i}`,referenceKind:e.kind,referenceEntityId:e.entityId,referenceVersionNumber:e.version}));
      const refs = [...branchReferences,...connectionReferences,...editReferences,...(references ?? await retainedCatalogReferences(service.prisma,data.kind,data.entityId,source.currentVersion.number)).filter(r=>!r.fieldPath.startsWith('usageReferenceEdits.')&&!r.fieldPath.startsWith('blockTime.movement.')&&!r.fieldPath.startsWith('journeyBlockEdits.')),...blockMovementReferences(content)].sort((a,b)=>a.fieldPath.localeCompare(b.fieldPath));
      if(new Set(refs.map(ref=>ref.fieldPath)).size!==refs.length)fail('참조 경로가 중복되었습니다.');
      for(const ref of refs){
        if(ref.referenceKind===data.kind&&ref.referenceEntityId===data.entityId)fail('자기 자신을 참조할 수 없습니다.');
        if(!await service.prisma.catalogContentVersion.findUnique({where:{sourceKind_sourceEntityId_number:{sourceKind:ref.referenceKind,sourceEntityId:ref.referenceEntityId,number:ref.referenceVersionNumber}}}))fail('고정 참조 버전이 없습니다.');
      }
      const nextContent = canonical({ ...content, ...(refs.length>0 || references!==undefined || 'referenceManifest' in content ? {referenceManifest:refs}:{}), placementManifest: { schemaVersion: 1, placements: normalized } });
      const contentHash = hash(nextContent);
      if (source.currentVersion.contentHash === contentHash) return new CatalogVersionService(service.prisma).getSource(data.kind, data.entityId);
      const number = source.currentVersion.number + 1;
      await service.prisma.catalogContentVersion.create({ data: { sourceKind: data.kind, sourceEntityId: data.entityId,
        number, schemaVersion: 2, content: nextContent, contentHash,
        nativeContentHash: source.currentVersion.nativeContentHash ?? source.currentVersion.contentHash,
        sourceUpdatedAt: source.currentVersion.sourceUpdatedAt, origin: 'EXPLICIT_CHECKPOINT', reason: data.reason } });
      // Create primary placements first so connection FKs refer to this exact parent version.
      const ordered = [...normalized.filter(row => row.role !== 'CONNECTION_ROUTE'), ...normalized.filter(row => row.role === 'CONNECTION_ROUTE')];
      for (const item of ordered) {
        const { fields, ...placement } = item;
        await service.prisma.catalogVersionPlacement.create({ data: { ...placement, ownerKind: data.kind, ownerEntityId: data.entityId, parentVersionNumber: number } });
        for (const field of fields) await service.prisma.catalogPlacementField.create({ data: {
          ...field, ownerKind: data.kind, ownerEntityId: data.entityId, parentVersionNumber: number, placementId: item.placementId,
          childKind: item.childKind, childEntityId: item.childEntityId,
          adoptedValue: field.adoptionState === 'UNRESOLVED' ? Prisma.DbNull : inputJson(field.adoptedValue),
          overrideValue: field.hasOverride ? inputJson(field.overrideValue) : Prisma.DbNull,
        } });
      }
      for(const ref of refs)await service.prisma.catalogVersionReference.create({data:{ownerKind:data.kind,ownerEntityId:data.entityId,ownerVersionNumber:number,...ref}});
      const updated = await service.prisma.catalogContentSource.update({ where, data: {
        currentVersionNumber: number, draftCompleteness: ['CUSTOMER_DISPLAY_SAVED','PHRASE_RULES_SAVED','MEAL_RELATIONS_SAVED','CONTENT_RESTORED'].includes(action)?source.draftCompleteness:'INCOMPLETE', temporaryApproval: ['CUSTOMER_DISPLAY_SAVED','PHRASE_RULES_SAVED','MEAL_RELATIONS_SAVED','CONTENT_RESTORED'].includes(action)?source.temporaryApproval:'UNREVIEWED', revision: { increment: 1 },
      } });
      if(content.usageFieldEdits||content.usageReferenceEdits){const {CatalogPinnedService}=await import('./catalog-pinned.service');await new CatalogPinnedService(service.prisma).resolve(data.kind,data.entityId,number);}
      await service.prisma.catalogSourceLifecycleEvent.create({ data: { sourceKind: data.kind, sourceEntityId: data.entityId,
        versionNumber: number, revision: updated.revision, action, beforeState: lifecycle(source),
        afterState: lifecycle(updated), reason: data.reason } });
      return new CatalogVersionService(service.prisma).getSource(data.kind, data.entityId);
    });
  }
}
