import type { Prisma } from '@prisma/client';
import { catalogElementSaveSchema, catalogElementDefinitionSchema, legacyElementTypeSuggestion } from '@tour/validation';
import { DomainError, createValidationError } from '../../lib/errors';
import { CatalogVersionService } from './catalog-version.service';
import { CatalogService } from './catalog.service';
import { CatalogPlacementService } from './catalog-placement.service';
import { pinnedPlacementInput } from './catalog-pinned.service';
import { retainedCatalogReferences, type CatalogReferenceInput } from './catalog-reference';

export class CatalogElementService {
  constructor(private readonly tx: Prisma.TransactionClient) { }
  async index() {
    const native = await this.tx.catalogElement.findMany({ orderBy: { id: 'asc' }, include: { contentSource: { include: { currentVersion: true } } } });
    return native.map(row => {
      const source = row.contentSource, content = (source?.currentVersion?.content ?? row) as Record<string, unknown>;
      const parsed = catalogElementDefinitionSchema.safeParse(content.elementDefinition);
      return {
id: row.id, code: row.code, composition: content.composition, name: content.name,
        content: source?.currentVersion?.content ?? { name: row.name, kind: row.kind, customerText: row.customerText, defaultPlaceId: row.defaultPlaceId },
        currentVersionNumber: source?.currentVersionNumber ?? null, revision: source?.revision ?? null,
        usageStatus: source?.usageStatus ?? row.status, draftCompleteness: source?.draftCompleteness ?? 'INCOMPLETE',
        classification: parsed.success ? 'CONFIRMED' : 'REVIEW_REQUIRED', suggestedType: parsed.success ? null : legacyElementTypeSuggestion(String(content.kind)),
        editable: Boolean(source?.currentVersion) && !(source?.currentVersion?.schemaVersion === 1 && Array.isArray(content.setItems) && content.setItems.length),
      };
    });
  }
  async save(payload: Record<string, unknown>) {
    const parsed = catalogElementSaveSchema.safeParse(payload);
    if (!parsed.success) throw createValidationError('일정요소의 이름·유형·세부 행동을 확인해주세요.', parsed.error);
    const { values, ...input } = parsed.data;
    let source = input.entityId ? await new CatalogVersionService(this.tx).getSource('ELEMENT', input.entityId) : null;
    if (input.entityId && !source?.currentVersion) throw new DomainError('REVIEW_REQUIRED', '기존 자료의 기준 버전을 먼저 검토·이관해주세요.');
    if ((source?.currentVersionNumber ?? null) !== input.expectedVersionNumber) throw new DomainError('CONFLICT', '원본 버전이 바뀌었습니다. 입력을 유지하고 다시 비교해주세요.');
    const content = (source?.currentVersion?.content ?? {}) as Record<string, unknown>;
    if (content.composition === 'SET') throw new DomainError('VALIDATION_FAILED', '세트는 행동 유형과 별도로 편집해주세요.');
    if (source?.currentVersion?.schemaVersion === 1 && Array.isArray(content.setItems) && content.setItems.length) throw new DomainError('REVIEW_REQUIRED', '이전 구성을 먼저 버전 참조로 이관해주세요.');
    const refs: CatalogReferenceInput[] = source ? await retainedCatalogReferences(this.tx, 'ELEMENT', source.entityId, source.currentVersionNumber!) : [];
    const retained = refs.filter(ref => ref.fieldPath !== 'defaultPlaceId');
    if (values.defaultPlaceId) {
      const previous = refs.find(ref => ref.fieldPath === 'defaultPlaceId' && ref.referenceEntityId === values.defaultPlaceId);
      if (previous) retained.push(previous);
      else {
        const place = await this.tx.catalogContentSource.findUnique({ where: { kind_entityId: { kind: 'PLACE', entityId: values.defaultPlaceId } }, include: { currentVersion: true } });
        if (!place?.currentVersion || place.usageStatus !== 'ACTIVE') throw new DomainError('VALIDATION_FAILED', '새로 연결할 장소는 기준 버전이 있는 사용 중인 장소를 선택해주세요.');
        retained.push({ fieldPath: 'defaultPlaceId', referenceKind: 'PLACE', referenceEntityId: place.entityId, referenceVersionNumber: place.currentVersion.number });
      }
    }
    if (!source) {
      // Compatibility header only; the versioned definition is the authoritative action type.
      const row = await new CatalogService(this.tx).createElement({ name: values.name, kind: 'MIXED', composition: 'SINGLE', customerText: values.customerText });
      source = await new CatalogVersionService(this.tx).capture({ kind: 'ELEMENT', entityId: row.id, expectedVersionNumber: null, reason: input.reason });
    }
    const rows = await this.tx.catalogVersionPlacement.findMany({ where: { ownerKind: 'ELEMENT', ownerEntityId: source!.entityId, parentVersionNumber: source!.currentVersionNumber! }, orderBy: { orderIndex: 'asc' }, include: { fields: { orderBy: { fieldKey: 'asc' } } } });
    return new CatalogPlacementService(this.tx).write({ kind: 'ELEMENT', entityId: source!.entityId, expectedVersionNumber: source!.currentVersionNumber!, reason: input.reason, placements: pinnedPlacementInput(rows) },
      { name: values.name, customerText: values.customerText, defaultPlaceId: values.defaultPlaceId, elementDefinition: values.definition }, 'ELEMENT_DEFINITION_SAVED', retained);
  }
}
