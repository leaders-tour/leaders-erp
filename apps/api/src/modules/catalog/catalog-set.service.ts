import type {Prisma} from '@prisma/client';
import {z} from 'zod';
import {catalogSetDefinitionSchema} from '@tour/validation';
import {DomainError,createValidationError} from '../../lib/errors';
import {CatalogService} from './catalog.service';
import {CatalogVersionService,canonical,hash} from './catalog-version.service';
import {CatalogPlacementService,catalogPlacementInputSchema} from './catalog-placement.service';
import {CatalogPinnedService,pinnedPlacementInput} from './catalog-pinned.service';
import {retainedCatalogReferences} from './catalog-reference';
const schema=z.object({kind:z.literal('ELEMENT'),entityId:z.string().min(1).max(191).nullable(),expectedVersionNumber:z.number().int().positive().nullable(),name:z.string().trim().min(1).max(120),customerText:z.string().max(2000).nullable(),definition:catalogSetDefinitionSchema,placements:z.array(catalogPlacementInputSchema).max(200),reason:z.string().trim().min(1).max(500)}).strict();
export async function saveElementSet(tx:Prisma.TransactionClient,payload:unknown){
 const parsed=schema.safeParse(payload);if(!parsed.success)throw createValidationError('세트의 이름·권역·구성·기준 버전을 확인해주세요.',parsed.error);
 const input=parsed.data;
 if(input.placements.some(p=>p.role!=='SET_MEMBER'||p.childKind!=='ELEMENT'||p.dayOffset!==0||p.fromKey!==null||p.toKey!==null))throw new DomainError('VALIDATION_FAILED','일정요소 세트에는 같은 레이어의 요소·세트만 넣을 수 있습니다.');
 let source=input.entityId?await new CatalogVersionService(tx).getSource('ELEMENT',input.entityId):null;
 if(input.entityId&&(!source?.currentVersion||source.currentVersionNumber!==input.expectedVersionNumber)||!input.entityId&&input.expectedVersionNumber!==null)throw new DomainError('CONFLICT','세트 기준 버전이 바뀌었습니다. 초안을 유지하고 다시 비교해주세요.');
 const content=(source?.currentVersion?.content??{}) as Record<string,unknown>;
 if(content.setDefinition!==undefined&&!catalogSetDefinitionSchema.safeParse(content.setDefinition).success)throw new DomainError('REVIEW_REQUIRED','기존 세트 기본정보의 형식을 먼저 확인해주세요. 지원하지 않는 항목을 새 양식으로 덮어쓰지 않습니다.');
 if(source&&content.composition!=='SET')throw new DomainError('VALIDATION_FAILED','단일 요소를 구성 추가로 세트로 바꿀 수 없습니다. 새 세트를 명시적으로 등록해주세요.');
 if(source?.currentVersion?.schemaVersion===1&&Array.isArray(content.setItems)&&content.setItems.length)throw new DomainError('REVIEW_REQUIRED','기존 세트의 기준 구성을 먼저 검토·이관해주세요.');
 if(source)await new CatalogPinnedService(tx).resolve('ELEMENT',source.entityId,source.currentVersionNumber!);
 const old=source?await tx.catalogVersionPlacement.findMany({where:{ownerKind:'ELEMENT',ownerEntityId:source.entityId,parentVersionNumber:source.currentVersionNumber!},include:{fields:{orderBy:{fieldKey:'asc'}}},orderBy:{orderIndex:'asc'}}):[];
 const inputs=pinnedPlacementInput(old);
 for(const item of input.placements){
  const prior=inputs.find(p=>p.placementId===item.placementId&&item.placementId!==null);
  if(item.placementId&&!prior)throw new DomainError('VALIDATION_FAILED','현재 세트에 없는 배치 ID입니다. 새 구성은 새 배치로 추가해주세요.');
  if(prior&&(prior.childEntityId!==item.childEntityId||prior.childVersionNumber!==item.childVersionNumber))throw new DomainError('VALIDATION_FAILED','교체는 새 배치로 추가하고 이전 배치를 제외해야 합니다. 고정 버전을 조용히 바꾸지 않습니다.');
  if(hash(canonical(item.fields))!==hash(canonical(prior?.fields??[])))throw new DomainError('VALIDATION_FAILED','구성 편집에서 기존 개별값을 변경할 수 없습니다. 배치별 값 편집에서 별도로 확인해주세요.');
 }
 const refs=source?await retainedCatalogReferences(tx,'ELEMENT',source.entityId,source.currentVersionNumber!):[];
 const regionPath='setDefinition.regionId',retained=refs.filter(r=>r.fieldPath!==regionPath);
 if(input.definition.regionId){
  const prior=refs.find(r=>r.fieldPath===regionPath&&r.referenceKind==='REGION'&&r.referenceEntityId===input.definition.regionId);
  if(prior)retained.push(prior);else{
   const region=await tx.catalogContentSource.findUnique({where:{kind_entityId:{kind:'REGION',entityId:input.definition.regionId}},include:{currentVersion:true}});
   if(region?.usageStatus!=='ACTIVE'||!region.currentVersion)throw new DomainError('VALIDATION_FAILED','기준 버전이 있는 사용 중 권역을 선택해주세요.');
   retained.push({fieldPath:regionPath,referenceKind:'REGION',referenceEntityId:region.entityId,referenceVersionNumber:region.currentVersion.number});
  }
 }
 if(!source){
  const row=await new CatalogService(tx).createElement({name:input.name,kind:'MIXED',composition:'SET',status:'INACTIVE',customerText:input.customerText});
  source=await new CatalogVersionService(tx).capture({kind:'ELEMENT',entityId:row.id,expectedVersionNumber:null,reason:input.reason});
 }
 return new CatalogPlacementService(tx).write({kind:'ELEMENT',entityId:source!.entityId,expectedVersionNumber:source!.currentVersionNumber!,reason:input.reason,placements:input.placements},{name:input.name,customerText:input.customerText,setDefinition:input.definition},'ELEMENT_SET_SAVED',retained);
}
export async function assertElementSetReady(tx:Prisma.TransactionClient,entityId:string,number:number,content:Record<string,unknown>){
 if(!catalogSetDefinitionSchema.safeParse(content.setDefinition).success)throw new DomainError('VALIDATION_FAILED','세트의 기본정보를 먼저 확인·저장해주세요.');
 const tree=await new CatalogPinnedService(tx).resolve('ELEMENT',entityId,number);
 if(tree.nodes.length<2||!tree.complete)throw new DomainError('VALIDATION_FAILED','구성을 1개 이상 추가하고 고정 참조·미정 적용값을 확인해주세요.');
}
