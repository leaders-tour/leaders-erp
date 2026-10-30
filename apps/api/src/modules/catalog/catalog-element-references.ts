import type { Prisma } from '@prisma/client';
import { elementReferenceSelections, type ElementFields } from '@tour/validation';
import { DomainError } from '../../lib/errors';
import type { CatalogReferenceInput } from './catalog-reference';
export async function elementReferenceBasis(tx: Prisma.TransactionClient, fields: ElementFields) {
  const refs = elementReferenceSelections(fields);
  const heads = []; for (const ref of refs) {
    if (['PLACE', 'REGION', 'ROUTE'].includes(ref.kind)) heads.push({ path: ref.fieldPath, source: await tx.catalogContentSource.findUnique({ where: { kind_entityId: { kind: ref.kind as 'PLACE' | 'REGION' | 'ROUTE', entityId: ref.id } }, select: { currentVersionNumber: true, revision: true, usageStatus: true } }) });
    else if (ref.kind === 'ACCOMMODATION') heads.push({ path: ref.fieldPath, source: await tx.accommodation.findUnique({ where: { id: ref.id }, select: { id: true, updatedAt: true } }) });
    else heads.push({ path: ref.fieldPath, source: await tx.accommodationOption.findUnique({ where: { id: ref.id }, select: { id: true, accommodationId: true, updatedAt: true } }) });
  } return heads;
}
export async function resolveElementReferences(tx: Prisma.TransactionClient, fields: ElementFields, previous: CatalogReferenceInput[], oldEvidence: Record<string, unknown> = {}) {
  const refs: CatalogReferenceInput[] = [], evidence: Record<string, unknown> = {};
  for (const ref of elementReferenceSelections(fields)) {
    if (['PLACE', 'REGION', 'ROUTE'].includes(ref.kind)) {
      const retained = previous.find(row => row.fieldPath === ref.fieldPath && row.referenceKind === ref.kind && row.referenceEntityId === ref.id);
      if (retained) { refs.push(retained); continue; }
      const head = await tx.catalogContentSource.findUnique({ where: { kind_entityId: { kind: ref.kind as 'PLACE' | 'REGION' | 'ROUTE', entityId: ref.id } }, include: { currentVersion: true } });
      if (!head?.currentVersion || head.usageStatus !== 'ACTIVE') throw new DomainError('VALIDATION_FAILED', '새로 연결할 장소·권역·경로는 기준 버전이 있는 사용 중 원본이어야 합니다.');
      refs.push({ fieldPath: ref.fieldPath, referenceKind: ref.kind as 'PLACE' | 'REGION' | 'ROUTE', referenceEntityId: ref.id, referenceVersionNumber: head.currentVersion.number });
    } else {
      const row = ref.kind === 'ACCOMMODATION' ? await tx.accommodation.findUnique({ where: { id: ref.id }, select: { id: true, name: true, region: true, destination: true, updatedAt: true } }) : await tx.accommodationOption.findUnique({ where: { id: ref.id }, select: { id: true, accommodationId: true, roomType: true, level: true, capacity: true, paymentMethod: true, updatedAt: true } });
      if (!row) throw new DomainError('NOT_FOUND', '연결할 실제 숙소·객실이 없습니다.');
      if ('accommodationId' in row && row.accommodationId !== fields.accommodationId) throw new DomainError('VALIDATION_FAILED', '객실이 선택한 숙소에 속하지 않습니다.');
      const old = oldEvidence[ref.fieldPath] as { id?: string } | undefined;
      evidence[ref.fieldPath] = old?.id === ref.id ? old : { ...row, updatedAt: row.updatedAt.toISOString() };
    }
  }
  return { refs, evidence };
}
