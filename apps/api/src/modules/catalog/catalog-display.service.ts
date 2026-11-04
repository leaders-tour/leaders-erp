import {z} from 'zod';
import type {Prisma} from '@prisma/client';
import {catalogDisplaySchema,displayLeaves,displayGroupProblem,setPathKey} from '@tour/validation';
import {DomainError,createValidationError} from '../../lib/errors';
import {CatalogVersionService} from './catalog-version.service';
import {CatalogPinnedService,pinnedPlacementInput} from './catalog-pinned.service';
import {CatalogPlacementService} from './catalog-placement.service';
const schema=z.object({kind:z.enum(['ELEMENT','BLOCK','JOURNEY']),entityId:z.string().min(1).max(191),expectedVersionNumber:z.number().int().positive(),display:catalogDisplaySchema,reason:z.string().trim().min(1).max(500)}).strict();
export async function saveCustomerDisplay(tx:Prisma.TransactionClient,payload:unknown){
 const parsed=schema.safeParse(payload);if(!parsed.success)throw createValidationError('표시 묶음·배치 경로·문구의 형식을 확인해주세요.',parsed.error);
 const input=parsed.data,source=await new CatalogVersionService(tx).getSource(input.kind,input.entityId);
 if(!source?.currentVersion||source.currentVersionNumber!==input.expectedVersionNumber)throw new DomainError('CONFLICT','현재 구성 버전이 바뀌었습니다. 표시 초안을 유지하고 다시 비교해주세요.');
 const content=source.currentVersion.content as Record<string,unknown>;
 if(input.kind==='ELEMENT'&&content.composition!=='SET')throw new DomainError('VALIDATION_FAILED','현재 세트의 표시 편집에서 저장해주세요.');
 const previous=content.customerDisplay===undefined?null:catalogDisplaySchema.safeParse(content.customerDisplay);
 if(previous&&!previous.success)throw new DomainError('REVIEW_REQUIRED','기존 표시 형식을 먼저 확인해주세요. 지원하지 않는 문구를 덮어쓰지 않습니다.');
 for(const number of new Set(input.display.groups.flatMap(g=>g.basisVersion===null?[]:[g.basisVersion]))){if(number>input.expectedVersionNumber||!await tx.catalogContentVersion.findUnique({where:{sourceKind_sourceEntityId_number:{sourceKind:input.kind,sourceEntityId:input.entityId,number}}}))throw new DomainError('VALIDATION_FAILED','문구 생성 기준의 고정 구성 버전이 없습니다.');}
 const tree=await new CatalogPinnedService(tx).resolve(input.kind,input.entityId,input.expectedVersionNumber);
 if(tree.issues.some(i=>i.code==='UNPINNED_COMPOSITION'))throw new DomainError('REVIEW_REQUIRED','기존 구성을 먼저 고정 배치 버전으로 이관해주세요.');
 const leaves=displayLeaves(tree.nodes.map(n=>({path:n.placementPath,content:n.content,fields:n.fields,entityId:n.entityId,version:n.versionNumber})));
 const valid=new Set(leaves.map(l=>setPathKey(l.path)));
 const oldPaths=new Set(previous?.success?previous.data.groups.flatMap(g=>g.items.map(i=>setPathKey(i.path))):[]);
 const oldVisibility=new Set(previous?.success?previous.data.visibility.map(v=>setPathKey(v.path)):[]);
 for(const g of input.display.groups)for(const item of g.items)if(!valid.has(setPathKey(item.path))&&!oldPaths.has(setPathKey(item.path)))throw new DomainError('VALIDATION_FAILED','현재 부모의 단일 요소 배치에 없는 표시 연결입니다.');
 for(const v of input.display.visibility)if(!valid.has(setPathKey(v.path))&&!oldVisibility.has(setPathKey(v.path)))throw new DomainError('VALIDATION_FAILED','현재 부모에 없는 표시 생략 경로입니다.');
 const display={...input.display,groups:input.display.groups.map(g=>{const problem=displayGroupProblem({...g,needsReview:false},leaves);if(!problem)return g;const old=previous?.success?previous.data.groups.find(old=>old.id===g.id&&old.items.length===g.items.length&&old.items.every(i=>g.items.some(item=>setPathKey(item.path)===setPathKey(i.path)))):null;if(!old&&!g.needsReview)throw new DomainError('REVIEW_REQUIRED',problem+' 표시 검토 상태로 보존하거나 연결을 정리해주세요.');return {...g,needsReview:true};})};
 const rows=await tx.catalogVersionPlacement.findMany({where:{ownerKind:input.kind,ownerEntityId:input.entityId,parentVersionNumber:input.expectedVersionNumber},include:{fields:{orderBy:{fieldKey:'asc'}}},orderBy:{orderIndex:'asc'}});
 return new CatalogPlacementService(tx).write({...input,placements:pinnedPlacementInput(rows)},{customerDisplay:display},'CUSTOMER_DISPLAY_SAVED');
}
