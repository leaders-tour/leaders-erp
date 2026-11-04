import {z} from 'zod';
import type {Prisma} from '@prisma/client';
import {phraseRulesSchema,catalogDisplaySchema} from '@tour/validation';
import {DomainError,createValidationError} from '../../lib/errors';
import {CatalogVersionService} from './catalog-version.service';
import {CatalogPlacementService} from './catalog-placement.service';
import {pinnedPlacementInput} from './catalog-pinned.service';
const schema=z.object({kind:z.enum(['ELEMENT','BLOCK','JOURNEY']),entityId:z.string().min(1).max(191),expectedVersionNumber:z.number().int().positive(),rules:phraseRulesSchema,defaultText:z.string().max(500).nullable(),reason:z.string().trim().min(1).max(500)}).strict();
export async function savePhraseRules(tx:Prisma.TransactionClient,raw:unknown){
 const parsed=schema.safeParse(raw);if(!parsed.success)throw createValidationError('문구 조건과 변수 구조를 확인해주세요.',parsed.error);
 const input=parsed.data,source=await new CatalogVersionService(tx).getSource(input.kind,input.entityId);
 if(!source?.currentVersion||source.currentVersionNumber!==input.expectedVersionNumber)throw new DomainError('CONFLICT','기준 버전이 바뀌었습니다. 조건 초안을 보존하고 최신 버전과 비교해주세요.');
 const content=source.currentVersion.content as Record<string,unknown>;
 if(content.phraseRules!==undefined&&!phraseRulesSchema.safeParse(content.phraseRules).success)throw new DomainError('REVIEW_REQUIRED','기존 문구 규칙 형식을 먼저 확인해주세요.');
 const display=catalogDisplaySchema.safeParse(content.customerDisplay);
 for(const rule of input.rules.rules)if(rule.scope!==null&&(!display.success||!display.data.groups.some(g=>g.id===rule.scope)))throw new DomainError('VALIDATION_FAILED','현재 소유 대상에 없는 표시 묶음 범위입니다.');
 const rows=await tx.catalogVersionPlacement.findMany({where:{ownerKind:input.kind,ownerEntityId:input.entityId,parentVersionNumber:input.expectedVersionNumber},include:{fields:{orderBy:{fieldKey:'asc'}}},orderBy:{orderIndex:'asc'}});
 return new CatalogPlacementService(tx).write({...input,placements:pinnedPlacementInput(rows)},{phraseRules:input.rules,customerText:input.defaultText},'PHRASE_RULES_SAVED');
}
