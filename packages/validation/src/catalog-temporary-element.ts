import {z} from 'zod';
import {catalogElementSaveSchema,type CatalogElementDefinition} from './catalog-element-definition';
import {ELEMENT_FIELDS} from './catalog-element-fields';
export const TEMPORARY_STATES={DRAFT:'임시 저장',PENDING:'승인 대기',NEEDS_CHANGES:'보완 요청',APPROVED:'승인 완료'} as const;
export const temporaryDefaultsSchema=catalogElementSaveSchema.shape.values.superRefine((v,ctx)=>{
 const keys=new Set(ELEMENT_FIELDS.map(f=>f.key));
 for(const k of Object.keys(v.definition.fields??{}))if(!keys.has(k))ctx.addIssue({code:'custom',path:['definition','fields',k],message:'배치 전용값·시험값은 공통 기본값으로 복사할 수 없습니다.'});
});
export const temporaryRequestSchema=z.object({entityId:z.string().min(1).max(191),expectedRevision:z.number().int().positive(),expectedVersion:z.number().int().positive(),creationReason:z.string().trim().min(1).max(500)}).strict();
export const temporaryReviewSchema=z.object({entityId:z.string().min(1).max(191),expectedRevision:z.number().int().positive(),expectedVersion:z.number().int().positive(),submittedHash:z.string().length(64),action:z.enum(['APPROVE','REQUEST_CHANGES']),note:z.string().trim().max(1000).default('')}).strict().superRefine((v,ctx)=>{if(v.action==='REQUEST_CHANGES'&&!v.note)ctx.addIssue({code:'custom',path:['note'],message:'보완할 항목과 이유를 입력해주세요.'});});
/** Keep reusable rules, never resolved execution dates/people or the rendered customer sentence. */
export function portableElementDefinition(definition:CatalogElementDefinition){const keys=new Set(ELEMENT_FIELDS.map(f=>f.key)),excluded=Object.keys(definition.fields??{}).filter(k=>!keys.has(k));return {definition:{...structuredClone(definition),participation:'INHERIT' as const,fields:Object.fromEntries(Object.entries(definition.fields??{}).filter(([k])=>keys.has(k)).map(([k,v])=>[k,structuredClone(v)]))},excluded};}
