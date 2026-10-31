import type {Prisma,PrismaClient} from '@prisma/client';
import {z} from 'zod';
import {previewOperations,catalogElementDefinitionSchema,type CatalogValueResult} from '@tour/validation';
import {elementValueAnalysis} from './catalog-element-values';
import {DomainError} from '../../lib/errors';
const schema=z.object({entityId:z.string().min(1).max(191).nullable(),expectedVersionNumber:z.number().int().positive().nullable(),definition:z.unknown(),trial:z.unknown()}).strict();
/** A preview query only: no reservation, resource assignment, telemetry result or source write. */
export async function catalogOperationPreview(tx:Prisma.TransactionClient|PrismaClient,input:unknown){
 const parsed=schema.safeParse(input);if(!parsed.success)throw new DomainError('VALIDATION_FAILED','운영조건 검사 대상·기준 버전을 확인해주세요.');
 const {trial,...base}=parsed.data;if(!catalogElementDefinitionSchema.safeParse(base.definition).success)throw new DomainError('VALIDATION_FAILED','원본의 유형·정형 조건·단위 오류를 먼저 보완해주세요. 시험값은 유지됩니다.');const analysis=await elementValueAnalysis(tx,base);
 const fields=(base.definition as {fields?:Record<string,unknown>}|null)?.fields??{};
 const values=Object.fromEntries(analysis.rows.map(row=>[row.key,row as CatalogValueResult]));
 return previewOperations(fields,trial,{values,external:{state:'UNINTEGRATED',message:'장소·업체·숙소 원본에 식별 가능한 운영시간 필드가 아직 연결되지 않았습니다. 개별 규칙으로 이 제한을 덮어쓰지 않습니다.'}});
}
