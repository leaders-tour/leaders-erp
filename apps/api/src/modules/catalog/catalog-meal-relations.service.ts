import {z} from 'zod';
import type {Prisma} from '@prisma/client';
import {mealRelationsSchema,mealRelationProblem} from '@tour/validation';
import {DomainError,createValidationError} from '../../lib/errors';
import {CatalogVersionService} from './catalog-version.service';
import {CatalogPlacementService} from './catalog-placement.service';
import {CatalogPinnedService,pinnedPlacementInput} from './catalog-pinned.service';
const schema=z.object({kind:z.enum(['ELEMENT','BLOCK','JOURNEY']),entityId:z.string().min(1).max(191),expectedVersionNumber:z.number().int().positive(),relations:mealRelationsSchema,reason:z.string().trim().min(1).max(500)}).strict();
export async function saveMealRelations(tx:Prisma.TransactionClient,raw:unknown){
 const p=schema.safeParse(raw);if(!p.success)throw createValidationError('이동·식사 관계 형식을 확인해주세요.',p.error);
 const input=p.data,source=await new CatalogVersionService(tx).getSource(input.kind,input.entityId);
 if(!source?.currentVersion||source.currentVersionNumber!==input.expectedVersionNumber)throw new DomainError('CONFLICT','고정 구성 버전이 바뀌었습니다. 관계 초안을 유지하고 다시 확인해주세요.');
 const content=source.currentVersion.content as Record<string,unknown>;
 if(content.mealRelations!==undefined&&!mealRelationsSchema.safeParse(content.mealRelations).success)throw new DomainError('REVIEW_REQUIRED','기존 관계 형식을 먼저 확인해주세요.');
 const tree=await new CatalogPinnedService(tx).resolve(input.kind,input.entityId,input.expectedVersionNumber),nodes=tree.nodes.map(n=>({path:n.placementPath,content:n.content,fields:n.fields}));
 for(const link of input.relations.links){const problem=mealRelationProblem(link,nodes);if(problem)throw new DomainError('VALIDATION_FAILED',problem);}
 const rows=await tx.catalogVersionPlacement.findMany({where:{ownerKind:input.kind,ownerEntityId:input.entityId,parentVersionNumber:input.expectedVersionNumber},include:{fields:{orderBy:{fieldKey:'asc'}}},orderBy:{orderIndex:'asc'}});
 return new CatalogPlacementService(tx).write({...input,placements:pinnedPlacementInput(rows)},{mealRelations:input.relations},'MEAL_RELATIONS_SAVED');
}
