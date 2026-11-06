import {journeyConnectionSchema} from './catalog-journey-movement';
import {z} from 'zod';
import {blockTimeSchema} from './catalog-block-time';
const id=z.string().min(1).max(191);
export const journeyEditFieldSchema=z.object({fieldKey:z.enum(['NAME','CUSTOMER_TEXT','DURATION','COST','START_TIME','PARTICIPANTS','RESOURCES']),adoptedVersionNumber:z.number().int().positive().nullable(),sourceFieldPath:z.string().nullable(),hasOverride:z.boolean(),overrideValue:z.unknown().optional()}).strict();
export const journeyEditItemSchema=z.object({clientKey:id,placementId:id.nullable(),role:z.literal('BLOCK_ELEMENT'),childKind:z.literal('ELEMENT'),childEntityId:id,childVersionNumber:z.number().int().positive(),dayOffset:z.number().int().min(0).max(29),fromKey:z.null(),toKey:z.null(),fields:z.array(journeyEditFieldSchema).max(7)}).strict();
export const journeyBlockEditSchema=z.object({placementKey:id,baseEntityId:id,baseVersionNumber:z.number().int().positive(),connections:z.array(journeyConnectionSchema).max(100).default([]),placeFacts:z.array(z.object({id,version:z.number().int().positive()}).strict()).max(200).default([]),name:z.string().trim().min(1).max(120),definition:blockTimeSchema,placements:z.array(journeyEditItemSchema).max(200),removedPlacementIds:z.array(id).max(200).default([]),editedPlacementIds:z.array(id).max(200).default([])}).strict();
export const journeyBlockEditsSchema=z.array(journeyBlockEditSchema).max(100).superRefine((v,c)=>{if(new Set(v.map(e=>e.placementKey)).size!==v.length)c.addIssue({code:'custom',message:'동일 블록 배치의 내부 편집이 중복되었습니다.'});});
export type JourneyBlockEdit=z.infer<typeof journeyBlockEditSchema>;
