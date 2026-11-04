import {z} from 'zod';
const id=z.string().min(1).max(191),uuid=z.string().uuid(),minutes=z.number().finite().min(0).max(43200),range=z.object({min:minutes,max:minutes}).strict().refine(v=>v.max>=v.min);
export const blockMovementEstimateSchema=z.object({
 routeId:id,routeVersion:z.number().int().positive(),routeName:z.string().max(120),fromPlaceId:id,toPlaceId:id,
 policyVersion:z.number().int().positive().nullable(),method:z.string().max(80),timeBasis:z.enum(['ELAPSED','MOVING']),timeSource:z.enum(['FORWARD_OBSERVED','REVERSE_TEMPORARY','MANUAL_FIXED','API','UNKNOWN']),
 range:range.nullable(),bufferMinutes:minutes,basisHash:z.string().regex(/^[a-f0-9]{64}$/),
 samples:z.array(z.object({id,revision:z.number().int().positive(),policyVersion:z.number().int().positive(),stopReviewRequired:z.boolean(),stops:z.array(z.object({id,minutes,confirmed:z.boolean(),separate:z.boolean(),reason:z.string().max(30)}).strict()).max(100)}).strict()).max(300),
}).strict();
export const blockMovementSchema=z.object({schemaVersion:z.literal(1),enabled:z.boolean(),stopExecutionIds:z.array(uuid).max(100),links:z.array(z.object({
 executionId:uuid,fromExecutionId:uuid,toExecutionId:uuid,memberIds:z.array(id).max(200),resourceIds:z.array(id).max(100),
 estimate:blockMovementEstimateSchema,chosenMinutes:z.number().int().min(0).max(43200),
 stopLinks:z.array(z.object({segmentId:id,stopId:id,executionId:uuid}).strict()).max(100),
 originalTiming:z.object({start:minutes,end:minutes}).strict(),
}).strict()).max(200)}).strict().superRefine((v,ctx)=>{const fail=(message:string)=>ctx.addIssue({code:'custom',message});for(const list of [v.stopExecutionIds,v.links.map(l=>l.executionId)])if(new Set(list).size!==list.length)fail('이동·정차 실행이 중복됐습니다.');for(const l of v.links){if(new Set([l.executionId,l.fromExecutionId,l.toExecutionId]).size!==3)fail('이동과 선후 실행은 서로 달라야 합니다.');if(new Set(l.memberIds).size!==l.memberIds.length||new Set(l.resourceIds).size!==l.resourceIds.length)fail('이동 대상 중복입니다.');if(!l.memberIds.length&&!l.resourceIds.length)fail('이동할 사람 또는 자원이 필요합니다.');if(l.estimate.range===null||l.estimate.timeSource==='UNKNOWN'||l.chosenMinutes<Math.ceil(l.estimate.range.min)||l.chosenMinutes>Math.ceil(l.estimate.range.max))fail('확인한 예상 범위 안에서 이동시간을 선택해주세요.');if(l.originalTiming.end-l.originalTiming.start!==l.chosenMinutes)fail('이동 소요시간과 배치 시각이 다릅니다.');}});
export type BlockMovementEstimate=z.infer<typeof blockMovementEstimateSchema>;
export type BlockMovementLink=z.infer<typeof blockMovementSchema>['links'][number];
export const newBlockMovement=()=>({schemaVersion:1 as const,enabled:false,stopExecutionIds:[] as string[],links:[] as BlockMovementLink[]});
