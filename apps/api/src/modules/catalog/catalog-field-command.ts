import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { DomainError } from '../../lib/errors';
import { CatalogPlacementService } from './catalog-placement.service';
import { pinnedPlacementInput } from './catalog-pinned.service';
const fieldKey=z.enum(['NAME','CUSTOMER_TEXT','DURATION','COST','START_TIME','PARTICIPANTS','RESOURCES']);
const schema=z.object({kind:z.enum(['ELEMENT','BLOCK','JOURNEY']),entityId:z.string().min(1),expectedVersionNumber:z.number().int().positive(),reason:z.string().trim().min(1).max(500),
 targets:z.array(z.object({placementId:z.string().min(1),fields:z.array(z.object({fieldKey,referenceVersionNumber:z.number().int().positive().optional(),sourceFieldPath:z.string().min(1).max(100).optional()}).strict()).min(1).max(7)}).strict()).min(1).max(200)}).strict();
export async function catalogFieldCommand(tx:Prisma.TransactionClient,operation:'ADOPT_FIELDS'|'RESET_FIELDS',payload:Record<string,unknown>){
 const parsed=schema.safeParse(payload);if(!parsed.success)throw new DomainError('VALIDATION_FAILED','선택 필드 입력이 올바르지 않습니다.');
 const data=parsed.data;const rows=await tx.catalogVersionPlacement.findMany({where:{ownerKind:data.kind,ownerEntityId:data.entityId,parentVersionNumber:data.expectedVersionNumber},orderBy:{orderIndex:'asc'},include:{fields:{orderBy:{fieldKey:'asc'}}}});
 const inputs=pinnedPlacementInput(rows);const seen=new Set<string>();
 for(const target of data.targets){
  const index=rows.findIndex(row=>row.placementId===target.placementId);if(index<0)throw new DomainError('NOT_FOUND','선택한 배치가 현재 부모 버전에 없습니다.');
  const input=inputs[index]!;
  for(const field of target.fields){
   const key=JSON.stringify([target.placementId,field.fieldKey]);if(seen.has(key))throw new DomainError('VALIDATION_FAILED','선택 필드가 중복되었습니다.');seen.add(key);
   const existing=input.fields.find(value=>value.fieldKey===field.fieldKey);
   if(operation==='RESET_FIELDS'){
    if(field.referenceVersionNumber!==undefined||field.sourceFieldPath!==undefined)throw new DomainError('VALIDATION_FAILED','원본값 복귀는 참조 버전을 바꾸지 않습니다.');
    if(existing){existing.hasOverride=false;delete existing.overrideValue;}
   }else{
    if(!field.referenceVersionNumber||!field.sourceFieldPath)throw new DomainError('VALIDATION_FAILED','채택 근거 버전과 필드 경로가 필요합니다.');
    if(existing){existing.adoptedVersionNumber=field.referenceVersionNumber;existing.sourceFieldPath=field.sourceFieldPath;}
    else input.fields.push({fieldKey:field.fieldKey,adoptedVersionNumber:field.referenceVersionNumber,sourceFieldPath:field.sourceFieldPath,hasOverride:false});
   }
  }
 }
 return new CatalogPlacementService(tx).write({...data,placements:inputs},{},operation==='ADOPT_FIELDS'?'FIELDS_ADOPTED':'OVERRIDES_CLEARED');
}
