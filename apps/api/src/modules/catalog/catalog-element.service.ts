import type {CatalogResolvedActor} from './catalog-command.types';
import type { Prisma } from '@prisma/client';
import { catalogSetDefinitionSchema, catalogElementSaveSchema, catalogElementDefinitionSchema, legacyElementTypeSuggestion,formulaVersionIssues } from '@tour/validation';
import {resolveElementReferences} from './catalog-element-references';
import { DomainError, createValidationError } from '../../lib/errors';
import { CatalogVersionService } from './catalog-version.service';
import { CatalogService } from './catalog.service';
import { CatalogPlacementService } from './catalog-placement.service';
import { pinnedPlacementInput } from './catalog-pinned.service';
import { retainedCatalogReferences, type CatalogReferenceInput } from './catalog-reference';

export class CatalogElementService {
  constructor(private readonly tx: Prisma.TransactionClient) { }
  async duplicate(payload:Record<string,unknown>){
    const {entityId,expectedVersionNumber,reason,name}=payload;
    if(payload.kind!=='ELEMENT'||typeof entityId!=='string'||!Number.isInteger(expectedVersionNumber)||typeof name!=='string'||!name.trim()||name.length>120||typeof reason!=='string'||!reason.trim())throw new DomainError('VALIDATION_FAILED','복제할 원본·기준 버전·새 이름·사유를 확인해주세요.');
    const source=await new CatalogVersionService(this.tx).getSource('ELEMENT',entityId);
    if(!source?.currentVersion||source.currentVersionNumber!==expectedVersionNumber)throw new DomainError('CONFLICT','복제 기준 버전이 바뀌었습니다. 다시 조회해주세요.');
    const content=source.currentVersion.content as Record<string,unknown>;
    if(content.composition==='SET'||!catalogElementDefinitionSchema.safeParse(content.elementDefinition).success)throw new DomainError('REVIEW_REQUIRED','정형 분류가 있는 단일 요소만 복제할 수 있습니다. 세트 구성 복제는 세트 편집에서 진행해주세요.');
    const row=await new CatalogService(this.tx).createElement({name:name.trim(),kind:'MIXED',composition:'SINGLE',status:'INACTIVE',customerText:typeof content.customerText==='string'?content.customerText:null});
    const created=await new CatalogVersionService(this.tx).capture({kind:'ELEMENT',entityId:row.id,expectedVersionNumber:null,reason});
    const refs=await retainedCatalogReferences(this.tx,'ELEMENT',entityId,source.currentVersionNumber!);
    return new CatalogPlacementService(this.tx).write({kind:'ELEMENT',entityId:row.id,expectedVersionNumber:created!.currentVersionNumber!,reason,placements:[]},{name:name.trim(),customerText:content.customerText??null,defaultPlaceId:content.defaultPlaceId??null,elementDefinition:content.elementDefinition,elementReferenceEvidence:content.elementReferenceEvidence??{},copiedFrom:{entityId,version:expectedVersionNumber}},'ELEMENT_DUPLICATED',refs);
  }
  async index(actor?:CatalogResolvedActor) {
    const native = await this.tx.catalogElement.findMany({ orderBy: { id: 'asc' }, include: { temporaryRequest:{select:{status:true,requesterEmployeeId:true}},contentSource: { include: { currentVersion: true } } } });
    return Promise.all(native.filter(r=>!actor||!r.temporaryRequest||r.temporaryRequest.status==='APPROVED'||actor.role==='ADMIN'||r.temporaryRequest.requesterEmployeeId===actor.employeeId).map(async row => {
      const source = row.contentSource;let content=(source?.currentVersion?.content??row) as Record<string,unknown>;if((content.usageFieldEdits||content.usageReferenceEdits)&&source?.currentVersionNumber){const {CatalogPinnedService}=await import('./catalog-pinned.service');content=(await new CatalogPinnedService(this.tx).resolve('ELEMENT',row.id,source.currentVersionNumber)).nodes[0]!.content;}
      const parsed = catalogElementDefinitionSchema.safeParse(content.elementDefinition),setValid=content.composition==='SET'&&catalogSetDefinitionSchema.safeParse(content.setDefinition).success;
      return {
temporary:row.temporaryRequest,id: row.id, code: row.code, composition: content.composition, name: content.name,
        content,
        currentVersionNumber: source?.currentVersionNumber ?? null, revision: source?.revision ?? null,
        usageStatus: source?.usageStatus ?? row.status, draftCompleteness: source?.draftCompleteness ?? 'INCOMPLETE',
        classification: parsed.success||setValid ? 'CONFIRMED' : 'REVIEW_REQUIRED', suggestedType: parsed.success||content.composition==='SET' ? null : legacyElementTypeSuggestion(String(content.kind)),
        editable: Boolean(source?.currentVersion) && !(source?.currentVersion?.schemaVersion === 1 && Array.isArray(content.setItems) && content.setItems.length),
      };
    }));
  }
  async lookups(){return {routes:await this.tx.catalogContentSource.findMany({where:{kind:'ROUTE'},include:{currentVersion:true}}),accommodations:await this.tx.accommodation.findMany({select:{id:true,name:true,options:{select:{id:true,roomType:true,level:true,capacity:true}}}})};}
  async save(payload: Record<string, unknown>,actor?:CatalogResolvedActor,seed?:{seedReferences?:CatalogReferenceInput[];seedEvidence?:unknown}) {
    const parsed = catalogElementSaveSchema.safeParse(payload);
    if (!parsed.success) throw createValidationError('일정요소의 이름·유형·세부 행동을 확인해주세요.', parsed.error);
    const { values, ...input } = parsed.data;
    let source = input.entityId ? await new CatalogVersionService(this.tx).getSource('ELEMENT', input.entityId) : null;
    if (input.entityId && !source?.currentVersion) throw new DomainError('REVIEW_REQUIRED', '기존 자료의 기준 버전을 먼저 검토·이관해주세요.');
    if ((source?.currentVersionNumber ?? null) !== input.expectedVersionNumber) throw new DomainError('CONFLICT', '원본 버전이 바뀌었습니다. 입력을 유지하고 다시 비교해주세요.');
    const temporary=input.entityId?await this.tx.catalogTemporaryElement.findUnique({where:{elementId:input.entityId}}):null;if(temporary&&temporary.status!=='APPROVED'&&(!actor?.employeeId||temporary.requesterEmployeeId!==actor.employeeId))throw new DomainError('FORBIDDEN','요청자만 임시 요소의 기본값을 수정할 수 있습니다.');
    const content = (source?.currentVersion?.content ?? {}) as Record<string, unknown>;
    if (content.composition === 'SET') throw new DomainError('VALIDATION_FAILED', '세트는 행동 유형과 별도로 편집해주세요.');
    if (source?.currentVersion?.schemaVersion === 1 && Array.isArray(content.setItems) && content.setItems.length) throw new DomainError('REVIEW_REQUIRED', '이전 구성을 먼저 버전 참조로 이관해주세요.');
    const refs: CatalogReferenceInput[] = source ? await retainedCatalogReferences(this.tx, 'ELEMENT', source.entityId, source.currentVersionNumber!) : seed?.seedReferences??[];
    if('elementDefinition'in content){const old=content.elementDefinition as {fields?:unknown};if(old.fields!==undefined&&values.definition.fields===undefined)throw new DomainError('VALIDATION_FAILED','상세 입력을 생략하는 이전 편집기로 덮어쓸 수 없습니다. 새로 조회해주세요.');}
    const oldFields=(content.elementDefinition as {fields?:Record<string,unknown>}|undefined)?.fields??{},newFields=values.definition.fields??{};
    const nested=(fields:Record<string,unknown>)=>{const ops=fields.operations as {capacity?:unknown;minimum?:unknown;resources?:Array<{id:string;quantity:unknown}>;costs?:Array<{id:string;quantity:unknown}>}|undefined;return Object.fromEntries([['operationCapacity',ops?.capacity],['operationMinimum',ops?.minimum],...(ops?.resources??[]).map(row=>['resource:'+row.id,row.quantity]),...(ops?.costs??[]).map(row=>['cost:'+row.id,row.quantity])]);};
    const versionIssues=[...formulaVersionIssues(oldFields,newFields),...formulaVersionIssues(nested(oldFields),nested(newFields))];if(versionIssues.length)throw new DomainError('VALIDATION_FAILED',versionIssues.join(' · '));
    const fields=values.definition.fields??{},start=fields.startLocation as {mode?:string;id?:string}|undefined;
    if(start&&(start.mode==='FIXED'?values.defaultPlaceId!==start.id:values.defaultPlaceId!==null))throw new DomainError('VALIDATION_FAILED','기본 장소와 시작 위치 설정이 다릅니다.');
    const resolved=await resolveElementReferences(this.tx,fields,refs,(content.elementReferenceEvidence??seed?.seedEvidence??{}) as Record<string,unknown>);
    const retained = refs.filter(ref => ref.fieldPath !== 'defaultPlaceId'&&!ref.fieldPath.startsWith('elementDefinition.fields.'));retained.push(...resolved.refs);
    if (values.defaultPlaceId) {
      const previous = refs.find(ref => ref.fieldPath === 'defaultPlaceId' && ref.referenceEntityId === values.defaultPlaceId);
      if (previous) retained.push(previous);
      else {
        const place = await this.tx.catalogContentSource.findUnique({ where: { kind_entityId: { kind: 'PLACE', entityId: values.defaultPlaceId } }, include: { currentVersion: true } });
        if (!place?.currentVersion || place.usageStatus !== 'ACTIVE') throw new DomainError('VALIDATION_FAILED', '새로 연결할 장소는 기준 버전이 있는 사용 중인 장소를 선택해주세요.');
        retained.push({ fieldPath: 'defaultPlaceId', referenceKind: 'PLACE', referenceEntityId: place.entityId, referenceVersionNumber: place.currentVersion.number });
      }
    }
    if(fields.routeMode==='REGISTERED'&&typeof fields.routeId==='string'){
      const routeRef=resolved.refs.find(ref=>ref.fieldPath==='elementDefinition.fields.routeId');
      if(routeRef){const route=await this.tx.catalogContentVersion.findUniqueOrThrow({where:{sourceKind_sourceEntityId_number:{sourceKind:'ROUTE',sourceEntityId:routeRef.referenceEntityId,number:routeRef.referenceVersionNumber}}});const c=route.content as {fromPlaceId?:string;toPlaceId?:string};
        for(const [key,expected] of [['startLocation',c.fromPlaceId],['endLocation',c.toPlaceId]] as const){const position=fields[key] as {mode?:string;id?:string}|undefined;if(position?.mode==='FIXED'&&expected&&position.id!==expected)throw new DomainError('VALIDATION_FAILED','선택한 경로와 고정 출발·도착 장소가 다릅니다.');}
      }
    }
    if (!source) {
      // Compatibility header only; the versioned definition is the authoritative action type.
      const row = await new CatalogService(this.tx).createElement({ name: values.name, kind: 'MIXED', composition: 'SINGLE',status:'INACTIVE', customerText: values.customerText });
      source = await new CatalogVersionService(this.tx).capture({ kind: 'ELEMENT', entityId: row.id, expectedVersionNumber: null, reason: input.reason });
    }
    const rows = await this.tx.catalogVersionPlacement.findMany({ where: { ownerKind: 'ELEMENT', ownerEntityId: source!.entityId, parentVersionNumber: source!.currentVersionNumber! }, orderBy: { orderIndex: 'asc' }, include: { fields: { orderBy: { fieldKey: 'asc' } } } });
    const saved=await new CatalogPlacementService(this.tx).write({ kind: 'ELEMENT', entityId: source!.entityId, expectedVersionNumber: source!.currentVersionNumber!, reason: input.reason, placements: pinnedPlacementInput(rows) },
      { name: values.name, customerText: values.customerText, defaultPlaceId: values.defaultPlaceId, elementDefinition: values.definition,elementReferenceEvidence:resolved.evidence }, 'ELEMENT_DEFINITION_SAVED', retained);if(temporary&&actor&&saved?.currentVersionNumber!==source!.currentVersionNumber){const {temporaryAfterEdit}=await import('./catalog-temporary-element.service');await temporaryAfterEdit(this.tx,source!.entityId,actor,saved!.currentVersionNumber!);}return saved;
  }
}
