import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { DomainError } from '../../lib/errors';
import { CatalogService } from './catalog.service';
import { CatalogVersionService, canonical } from './catalog-version.service';
import { CatalogPlacementService } from './catalog-placement.service';
import { catalogReferenceDescriptors, type CatalogReferenceInput } from './catalog-reference';
const identifier = z.string().min(1).max(191);
const optionalId = identifier.nullable();
const origins = z.enum(['UNKNOWN', 'MAP', 'MANUAL', 'PASTE', 'IMPORT', 'SAMPLE', 'VISIT', 'CATALOG']);
const provenance = z.object({ origin: origins, sourceId: z.string().max(191).nullable(), note: z.string().max(500).nullable() }).strict();
const classification = z.object({ mode: z.enum(['UNKNOWN','DIRECT', 'PARENT', 'EXCEPTION', 'CLEARED']), parentId: optionalId, parentVersion: z.number().int().positive().nullable() }).strict();
const placeValues = z.object({ name: z.string().trim().min(1).max(120), placeType: z.enum(['LODGING', 'RESTAURANT', 'EXPERIENCE', 'MEETING', 'GATE', 'MART', 'HOSPITAL', 'AIRPORT', 'OTHER', 'AREA']), otherTypeLabel: z.string().max(40).nullable(), country: z.string().trim().min(1).max(60), parentPlaceId: optionalId, regionIds: z.array(identifier).max(20), accommodationId: optionalId, lodgingRole: z.enum(['REPRESENTATIVE', 'ENTRANCE', 'PICKUP', 'MEETING', 'RESTAURANT', 'OTHER']).nullable(), latitude: z.number().min(-90).max(90).nullable(), longitude: z.number().min(-180).max(180).nullable(), displayName: z.string().max(120).nullable(), internalNote: z.string().max(2000).nullable(), coordinateProvenance: provenance, classification: classification, countryOrigin: z.enum(['UNKNOWN','DIRECT', 'PARENT', 'CLEARED']), countryParent: z.object({ id: identifier, version: z.number().int().positive() }).strict().nullable().default(null), accommodationParent: z.object({ id: identifier, version: z.number().int().positive() }).strict().nullable().default(null) }).strict();
const regionValues = z.object({ name: z.string().trim().min(1).max(120), country: z.string().trim().min(1).max(60), description: z.string().max(2000).nullable(), aliases: z.array(z.string().trim().min(1).max(120)).max(30), parentRegionId: optionalId, fieldRegionKeys: z.array(z.enum(['GOBI', 'CENTRAL', 'KHUVSGUL', 'TERELJ', 'ULAANBAATAR', 'OTHER'])).max(6) }).strict();
const parentChoice = z.object({ expectedParentVersion: z.number().int().positive(), apply: z.array(z.enum(['country', 'regionIds', 'accommodationId'])).max(3) }).strict();
const envelope = z.object({ kind: z.enum(['PLACE', 'REGION']), entityId: optionalId, expectedVersionNumber: z.number().int().positive().nullable(), values: z.record(z.unknown()), reason: z.string().trim().min(1).max(500), parentChoice: parentChoice.optional() }).strict();
const emptyProvenance = { origin: 'UNKNOWN', sourceId: null, note: null };
export function currentPlaceValues(content:unknown){
 const c=(content??{}) as Record<string,unknown>;
 const fields=Object.fromEntries(placeValues.keyof().options.filter(k=>Object.hasOwn(c,k)).map(k=>[k,c[k]]));
 return {otherTypeLabel:null,parentPlaceId:null,accommodationId:null,lodgingRole:null,displayName:null,internalNote:null,classification:{mode:'UNKNOWN',parentId:null,parentVersion:null},countryOrigin:'UNKNOWN',countryParent:null,accommodationParent:null,...fields,regionIds:Array.isArray(c.placeRegions)?c.placeRegions.map(r=>(r as {regionId:string}).regionId):[]};
}
export class CatalogPlaceService {
    constructor(private readonly tx: Prisma.TransactionClient) { }
    async index(kind: 'PLACE' | 'REGION') {
        const sources = await this.tx.catalogContentSource.findMany({ where: { kind, currentVersionNumber: { not: null } }, include: { currentVersion: true }, orderBy: { entityId: 'asc' } });
        return sources.map(row => ({ ...row, id: row.entityId, version: row.currentVersionNumber, content: row.currentVersion!.content }));
    }
    private async head(kind: 'PLACE' | 'REGION', id: string) { const source = await new CatalogVersionService(this.tx).getSource(kind, id); if (!source?.currentVersion)
        throw new DomainError('NOT_FOUND', '고정 기준 버전이 없는 자료입니다. 먼저 이관해주세요.'); return source; }
    async parentPreview(parentId: string, current: Record<string, unknown> = {}) {
        const parent = await this.head('PLACE', parentId), content = parent.currentVersion!.content as Record<string, any>;
        return { parentId, parentVersion: parent.currentVersionNumber, candidates: { country: { before: current.country ?? null, after: content.country }, regionIds: { before: current.regionIds ?? [], after: (content.placeRegions ?? []).map((r: any) => r.regionId) }, accommodationId: { before: current.accommodationId ?? null, after: content.accommodationId ?? null } }, coordinates: 'INDEPENDENT', automaticMerge: false };
    }
    async save(operation: string, payload: Record<string, unknown>, options:{validateOnly?:boolean}={}) {
        const input = envelope.safeParse(payload);
        if (!input.success)
            throw new DomainError('VALIDATION_FAILED', '장소·지역 저장 입력이 올바르지 않습니다.');
        const data = input.data, kind = operation === 'PLACE_SAVE' ? 'PLACE' : 'REGION';
        if (data.kind !== kind)
            throw new DomainError('VALIDATION_FAILED', '명령과 대상 종류가 다릅니다.');
        let current = data.entityId ? await this.head(kind, data.entityId) : null;
        if ((current?.currentVersionNumber ?? null) !== data.expectedVersionNumber)
            throw new DomainError('CONFLICT', '기준 버전이 변경되었습니다. 초안을 유지하고 다시 비교해주세요.');
        let values: Record<string, any>;
        if (kind === 'PLACE') {
            const result = placeValues.safeParse(data.values);
            if (!result.success)
                throw new DomainError('VALIDATION_FAILED', '장소의 분류·좌표·숙소 연결·입력 출처를 확인해주세요.');
            values = result.data;
            if ((values.latitude === null) !== (values.longitude === null))
                throw new DomainError('VALIDATION_FAILED', '위도와 경도는 함께 지정하거나 함께 해제해주세요.');
            if (['IMPORT', 'SAMPLE', 'VISIT', 'CATALOG'].includes(values.coordinateProvenance.origin) && !values.coordinateProvenance.sourceId)
                throw new DomainError('VALIDATION_FAILED', '가져오기·표본·방문·기존 장소 출처에는 원천 ID가 필요합니다.');
            if (values.placeType === 'OTHER' && !values.otherTypeLabel?.trim())
                throw new DomainError('VALIDATION_FAILED', '기타 유형의 이름이 필요합니다.');
            if (new Set(values.regionIds).size !== values.regionIds.length)
                throw new DomainError('VALIDATION_FAILED', '지역 ID가 중복되었습니다.');
            if (values.classification.mode === 'CLEARED' && values.regionIds.length)
                throw new DomainError('VALIDATION_FAILED', '분류 해제는 비어 있는 지역 목록으로 저장해주세요.');
            if (values.parentPlaceId === data.entityId && data.entityId)
                throw new DomainError('VALIDATION_FAILED', '자신을 부모로 지정할 수 없습니다.');
            if (values.parentPlaceId) {
                const parent = await this.head('PLACE', values.parentPlaceId);
                await this.noCycle('PLACE', values.parentPlaceId, data.entityId, 'parentPlaceId');
                if (data.parentChoice) {
                    if (parent.currentVersionNumber !== data.parentChoice.expectedParentVersion)
                        throw new DomainError('CONFLICT', '부모가 변경되었습니다. 후보를 다시 비교해주세요.');
                    const candidate = (await this.parentPreview(values.parentPlaceId)).candidates;
                    for (const key of data.parentChoice.apply)
                        values[key] = candidate[key].after;
                    if (data.parentChoice.apply.includes('regionIds'))
                        values.classification = { mode: 'PARENT', parentId: values.parentPlaceId, parentVersion: parent.currentVersionNumber };
                    if (data.parentChoice.apply.includes('country')) {
                        values.countryOrigin = 'PARENT';
                        values.countryParent = { id: values.parentPlaceId, version: parent.currentVersionNumber };
                    }
                    if(data.parentChoice.apply.includes('accommodationId')&&!values.accommodationId)values.lodgingRole=null;
                    if (data.parentChoice.apply.includes('accommodationId'))
                        values.accommodationParent = values.accommodationId ? { id: values.parentPlaceId, version: parent.currentVersionNumber } : null;
                }
                const priorClassification=(current?.currentVersion?.content as Record<string,any>|undefined)?.classification;
                const retainsAdoption=priorClassification?.mode==='PARENT'&&priorClassification.parentId===values.classification.parentId&&priorClassification.parentVersion===values.classification.parentVersion;
                if (values.classification.mode === 'PARENT' && (values.classification.parentId !== values.parentPlaceId || values.classification.parentVersion == null)&&!retainsAdoption)
                    throw new DomainError('VALIDATION_FAILED', '부모 분류의 채택 근거가 필요합니다.');
            }
            else if (data.parentChoice || values.classification.mode === 'PARENT' || values.countryOrigin === 'PARENT')
                throw new DomainError('VALIDATION_FAILED', '부모가 없는 상속은 저장할 수 없습니다.');
            for (const [field, proof] of [['country', values.countryParent], ['accommodationId', values.accommodationParent]] as const) {
                if (proof) {
                    const adopted = await this.tx.catalogContentVersion.findUnique({ where: { sourceKind_sourceEntityId_number: { sourceKind: 'PLACE', sourceEntityId: proof.id, number: proof.version } } });
                    if (!adopted || (field==='country'?String((adopted.content as Record<string,any>)[field]).trim():(adopted.content as Record<string,any>)[field]) !== (field==='country'?values[field].trim():values[field]))
                        throw new DomainError('VALIDATION_FAILED', '부모에서 채택한 값과 근거 버전이 일치하지 않습니다.');
                }
            }
            if (values.countryOrigin === 'PARENT' && !values.countryParent)
                throw new DomainError('VALIDATION_FAILED', '국가 상속의 근거 버전이 필요합니다.');
            if (values.countryOrigin !== 'PARENT' && values.countryParent)
                throw new DomainError('VALIDATION_FAILED', '직접 지정 국가에는 상속 근거를 해제해주세요.');
            if (values.classification.mode === 'PARENT') {
                const adopted = await this.tx.catalogContentVersion.findUnique({ where: { sourceKind_sourceEntityId_number: { sourceKind: 'PLACE', sourceEntityId: values.classification.parentId, number: values.classification.parentVersion } } });
                const ids = ((adopted?.content as Record<string, any>)?.placeRegions ?? []).map((r: any) => r.regionId).sort();
                if (!adopted || JSON.stringify([...values.regionIds].sort()) !== JSON.stringify(ids))
                    throw new DomainError('VALIDATION_FAILED', '상속 분류와 채택한 부모 버전의 값이 다릅니다. 직접 지정 또는 예외로 저장해주세요.');
            }
            if (values.accommodationId) {
                if (!values.lodgingRole)
                    throw new DomainError('VALIDATION_FAILED', '숙소 연결 용도를 선택해주세요.');
                if (!await this.tx.accommodation.findUnique({ where: { id: values.accommodationId } }))
                    throw new DomainError('NOT_FOUND', '연결할 실제 숙소가 없습니다.');
            }
            else if (values.lodgingRole)
                throw new DomainError('VALIDATION_FAILED', '숙소 없이 연결 용도를 지정할 수 없습니다.');
            const final=placeValues.safeParse(values);if(!final.success)throw new DomainError('REVIEW_REQUIRED','선택한 부모 후보에 유효하지 않은 값이 있습니다. 부모 원본을 먼저 검토해주세요.');values=final.data;
            values.regionIds.sort();
            values = { ...values, regionId: values.regionIds[0] ?? null, placeRegions: values.regionIds.map((regionId: string) => ({ regionId })), p03SchemaVersion: 1 };
            delete values.regionIds;
        }
        else {
            const result = regionValues.safeParse(data.values);
            if (!result.success)
                throw new DomainError('VALIDATION_FAILED', '지역 이름·별칭·상위 지역·현장 권역 키를 확인해주세요.');
            values = result.data;
            if (new Set(values.aliases.map((v: string) => v.toLowerCase())).size !== values.aliases.length || new Set(values.fieldRegionKeys).size !== values.fieldRegionKeys.length)
                throw new DomainError('VALIDATION_FAILED', '별칭 또는 현장 권역 키가 중복되었습니다.');
            if (values.parentRegionId)
                await this.noCycle('REGION', values.parentRegionId, data.entityId, 'parentRegionId');
            values.aliases.sort((a: string, b: string) => a.localeCompare(b));
            values.fieldRegionKeys.sort();
            values = { ...values, p03SchemaVersion: 1 };
        }
        if(options.validateOnly)return values;
        if (!current) {
            const native = new CatalogService(this.tx);
            const row = kind === 'REGION' ? await native.createRegion({ name: values.name, country: values.country, description: values.description }) : await native.createPlace({ name: values.name, country: values.country, placeType: values.placeType, otherTypeLabel: values.otherTypeLabel, latitude: values.latitude, longitude: values.longitude });
            current = await new CatalogVersionService(this.tx).capture({ kind, entityId: row.id, expectedVersionNumber: null, reason: data.reason });
        }
        const refs: CatalogReferenceInput[] = [];
        for (const descriptor of catalogReferenceDescriptors(values)) {
            const target = await this.head(descriptor.kind as 'PLACE' | 'REGION', descriptor.id);
            refs.push({ fieldPath: descriptor.fieldPath, referenceKind: descriptor.kind, referenceEntityId: descriptor.id, referenceVersionNumber: target.currentVersionNumber! });
        }
        // Reuse unchanged reference versions, so unrelated edits never silently adopt newer parents/regions.
        const oldRefs = await this.tx.catalogVersionReference.findMany({ where: { ownerKind: kind, ownerEntityId: current!.entityId, ownerVersionNumber: current!.currentVersionNumber! } });
        for (const ref of refs) {
            const old = oldRefs.find(row => row.fieldPath === ref.fieldPath && row.referenceKind === ref.referenceKind && row.referenceEntityId === ref.referenceEntityId);
            if (old && !(data.parentChoice?.apply.length && (ref.fieldPath === 'parentPlaceId' || data.parentChoice.apply.includes('regionIds') && (ref.fieldPath === 'regionId' || ref.fieldPath.startsWith('placeRegions.')))))
                ref.referenceVersionNumber = old.referenceVersionNumber;
        }
        return new CatalogPlacementService(this.tx).write({ kind, entityId: current!.entityId, expectedVersionNumber: current!.currentVersionNumber!, reason: data.reason, placements: [] }, canonical(values) as Record<string, unknown>, 'PLACE_REGION_SAVED', refs);
    }
    private async noCycle(kind: 'PLACE' | 'REGION', start: string, owner: string | null, field: string) { let id: string | null = start; const seen = new Set<string>(); while (id) {
        if (id === owner || seen.has(id))
            throw new DomainError('VALIDATION_FAILED', '부모 관계에 순환이 있습니다.');
        seen.add(id);
        if (seen.size > 32)
            throw new DomainError('LIMIT_EXCEEDED', '부모 관계가 너무 깊습니다.');
        const source = await this.head(kind, id);
        id = (source.currentVersion!.content as Record<string, any>)[field] ?? null;
    } }
    async accommodation(id: string, filters: {
        date?: string;
        season?: string;
        roomId?: string;
        currency?: string;
        level?: string;
        rateKind?: string;
    }) {
        const valid = z.object({ date: z.string().max(10).optional(), season: z.enum(['', 'OFF', 'PEAK']).optional(), roomId: z.string().max(191).optional(), currency: z.enum(['', 'USD', 'MNT']).optional(), level: z.enum(['', 'LV2', 'LV3', 'LV4', 'LV5']).optional(), rateKind: z.enum(['', 'PURCHASE', 'SALE']).optional() }).strict().safeParse(filters);
        if (!valid.success)
            throw new DomainError('VALIDATION_FAILED', '숙소 조회 조건을 확인해주세요.');
        filters = valid.data;
        const source = await this.tx.accommodation.findUnique({ where: { id }, include: { options: { orderBy: [{ level: 'asc' }, { roomType: 'asc' }, { id: 'asc' }] } } });
        if (!source)
            throw new DomainError('NOT_FOUND', '숙소 원본을 찾을 수 없습니다.');
        if (filters.date && (!/^\d{4}-\d{2}-\d{2}$/.test(filters.date) || !Number.isFinite(+new Date(filters.date + 'T00:00:00Z')) || new Date(filters.date + 'T00:00:00Z').toISOString().slice(0, 10) !== filters.date))
            throw new DomainError('VALIDATION_FAILED', '조회 날짜 형식을 확인해주세요.');
        const unsupported = [];
        if (filters.rateKind)
            unsupported.push('요금 종류: 원본에 매입/판매 구분 필드 없음');
        if (filters.date)
            unsupported.push('날짜별 시즌/적용기간 매핑: 원본에 없음');
        const rows = source.options.filter(row => (!filters.roomId || row.id === filters.roomId) && (!filters.currency || row.priceCurrencyCode === filters.currency) && (!filters.level || row.level === filters.level));
        const usageWhere: Prisma.ConfirmedTripLodgingWhereInput={accommodationId:id,...(filters.date?{checkInDate:{lt:new Date(filters.date+'T23:59:59.999Z')},checkOutDate:{gt:new Date(filters.date+'T00:00:00Z')}}:{}),...(filters.roomId?{optionAssignments:{some:{accommodationOptionId:filters.roomId}}}:{})};
        const usageRows=await this.tx.confirmedTripLodging.findMany({where:usageWhere,select:{id:true,confirmedTripId:true,checkInDate:true,checkOutDate:true,nights:true,lodgingNameSnapshot:true,pricePerNightKrw:true,totalPriceKrw:true,roomCount:true,updatedAt:true,optionAssignments:{select:{accommodationOptionId:true,roomCount:true}}},orderBy:[{checkInDate:'desc'},{id:'asc'}],take:100});
        const usageTotal=await this.tx.confirmedTripLodging.count({where:{accommodationId:id}}),usageMatches=await this.tx.confirmedTripLodging.count({where:usageWhere});
        const usage={state:usageRows.length?'READY':usageTotal?'FILTER_EMPTY':'EMPTY',rows:usageRows,currency:'KRW',total:usageMatches,hasMore:usageMatches>usageRows.length,message:'확정 여행 숙소의 당시 이름·KRW 저장 금액입니다. 현재 객실 요금으로 다시 계산하지 않습니다. 날짜는 저장된 UTC 체크인/아웃 기준이며 객실/날짜 외 요금 조건은 적용하지 않습니다.'};
        return { source, filters, unsupported, rows: rows.map(row => ({ id: row.id, roomType: row.roomType, level: row.level, currency: row.priceCurrencyCode, unit: row.paymentMethod, capacity: row.capacity, price: unsupported.length || !['OFF', 'PEAK'].includes(filters.season ?? '') ? null : filters.season === 'PEAK' ? row.pricePeakSeason : row.priceOffSeason, offSeason: row.priceOffSeason, peakSeason: row.pricePeakSeason, priceState:unsupported.length?'UNSUPPORTED_FILTER':!['OFF','PEAK'].includes(filters.season??'')?'SEASON_NOT_SELECTED':(filters.season==='PEAK'?row.pricePeakSeason:row.priceOffSeason)==null?'VALUE_MISSING':'VALUE_PRESENT',sourceVersion: row.updatedAt.toISOString(), effectivePeriod: null })), usage, reviews: { state: 'UNINTEGRATED', message: '리뷰 원천이 연결되지 않았습니다.' } };
    }
}
export const defaultPlaceProvenance = emptyProvenance;
