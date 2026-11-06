import {z} from 'zod';
import {adoptionInputSchema} from './catalog-adoption';
const id=z.string().min(1).max(191);
export const adoptionDependencySchema=z.object({parentKey:z.string().min(1).max(80),childKey:z.string().min(1).max(80),placementPath:z.array(id).min(1).max(32)}).strict();
export const adoptionJobInputSchema=z.object({reason:z.string().max(500).optional(),input:adoptionInputSchema,links:z.array(adoptionDependencySchema).max(100).default([]),planHash:z.string().length(64).optional()}).strict();
export type AdoptionDependency=z.infer<typeof adoptionDependencySchema>;
export type AdoptionJobInput=z.infer<typeof adoptionJobInputSchema>;
export const adoptionReferenceEditsSchema=z.array(z.object({placementPath:z.array(id).min(1).max(32),kind:z.enum(['REGION','PLACE','ROUTE','ELEMENT','BLOCK','JOURNEY']),entityId:id,baseVersion:z.number().int().positive(),version:z.number().int().positive(),contentHash:z.string().length(64)}).strict()).max(100);
export type AdoptionReferenceEdit=z.infer<typeof adoptionReferenceEditsSchema>[number];
export const adoptionOwnerKey=(scope:string,id:string)=>`${scope}:${id}`;
export function adoptionSaveOrder(keys:string[],links:AdoptionDependency[]):string[]{
 if(new Set(keys).size!==keys.length)throw Error('저장 대상이 중복됐습니다.');
 const pending=new Set(keys),done:string[]=[];
 for(const l of links)if(!pending.has(l.parentKey)||!pending.has(l.childKey)||l.parentKey===l.childKey)throw Error('선택하지 않은 하위 또는 자기 자신에 의존할 수 없습니다.');
 while(pending.size){const ready=[...pending].filter(k=>links.filter(l=>l.parentKey===k).every(l=>done.includes(l.childKey)));if(!ready.length)throw Error('저장 의존 관계가 순환합니다.');for(const k of ready){done.push(k);pending.delete(k);}}
 return done;
}
export const adoptionTerminal=(status:string)=>['SUCCEEDED','UNCHANGED','CONDITION_SKIPPED'].includes(status);
export function adoptionJobCounts(rows:Array<{status:string}>){return {total:rows.length,success:rows.filter(r=>adoptionTerminal(r.status)).length,failed:rows.filter(r=>r.status==='FAILED').length,blocked:rows.filter(r=>r.status==='DEPENDENCY_BLOCKED').length,unknown:rows.filter(r=>['RESULT_UNKNOWN','RUNNING'].includes(r.status)).length,pending:rows.filter(r=>r.status==='PENDING').length};}
