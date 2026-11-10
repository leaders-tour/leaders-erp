import {z} from 'zod';
import {blockTimeSchema,newBlockTime,type BlockTime} from '@tour/validation';
import {setItemSchema,type SetItem} from './element-set';
import type {CatalogVersionPlacement} from './catalog-placement-hooks';
export const blockItemSchema=setItemSchema.extend({role:z.literal('BLOCK_ELEMENT'),dayOffset:z.number().int().min(0).max(29)});
export type BlockItem=z.infer<typeof blockItemSchema>;
export const blockDraftSchema=z.object({schemaVersion:z.literal(1),name:z.string().max(120),expectedVersionNumber:z.number().int().positive().nullable(),definition:blockTimeSchema,items:z.array(blockItemSchema).max(200),selected:z.string().nullable(),search:z.string().max(500),reason:z.string().max(500),hydrated:z.boolean(),pendingInputs:z.record(z.object({name:z.string().max(120).optional(),text:z.string().max(4000).optional(),cost:z.string().max(50).optional(),currency:z.string().max(3).optional()}).strict()).optional(),checked:z.array(z.string()).max(200).optional(),editedPlacementIds:z.array(z.string()).max(200).optional(),removedPlacementIds:z.array(z.string()).max(200).optional()}).strict();
export type BlockDraft=z.infer<typeof blockDraftSchema>;
export const newBlockDraft=():BlockDraft=>({schemaVersion:1,name:'',expectedVersionNumber:null,definition:newBlockTime(),items:[],selected:null,search:'',reason:'',hydrated:true});
export function blockItems(rows:CatalogVersionPlacement[]):BlockItem[]{return rows.map(r=>blockItemSchema.parse({clientKey:r.placementId,placementId:r.placementId,role:r.role,childKind:r.childKind,childEntityId:r.childEntityId,childVersionNumber:r.childVersionNumber,dayOffset:r.dayOffset,fromKey:r.fromPlacementId,toKey:r.toPlacementId,fields:r.fields.map(f=>({fieldKey:f.fieldKey,adoptedVersionNumber:f.adoptedVersionNumber,sourceFieldPath:f.sourceFieldPath,hasOverride:f.hasOverride,...(f.hasOverride?{overrideValue:f.overrideValue}:{})}))}));}
export function addBlockElement(draft:BlockDraft,id:string,version:number,durationMinutes:number|null=null){const key=crypto.randomUUID(),item:BlockItem={clientKey:key,placementId:null,role:'BLOCK_ELEMENT',childKind:'ELEMENT',childEntityId:id,childVersionNumber:version,dayOffset:0,fromKey:null,toKey:null,fields:[] as SetItem['fields']};return {...draft,selected:key,items:[...draft.items,item],definition:{...draft.definition,events:[...draft.definition.events,{placementKey:key,executionId:crypto.randomUUID(),start:{mode:'UNSET' as const},end:{mode:'UNSET' as const},durationMinutes}]}};}
export function hydrateBlockTime(content:Record<string,unknown>,items:BlockItem[]):BlockTime{
 const parsed=blockTimeSchema.safeParse(content.blockTime);if(parsed.success)return parsed.data;
 if(content.blockTime!==undefined)throw Error('지원하지 않는 시간 설정입니다. 기존 버전을 검토해주세요.');
 return {...newBlockTime(),dayCount:Number(content.dayCount??1),events:items.map(i=>({placementKey:i.clientKey,executionId:crypto.randomUUID(),start:{mode:'UNSET'},end:{mode:'UNSET'},durationMinutes:null}))};
}
