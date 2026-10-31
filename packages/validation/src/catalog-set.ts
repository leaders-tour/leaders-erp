import {z} from 'zod';
export const catalogSetDefinitionDraftSchema=z.object({schemaVersion:z.literal(1),participation:z.literal('INHERIT'),regionMode:z.enum(['DEFERRED','FIXED']),regionId:z.string().min(1).max(191).nullable()}).strict();
export const catalogSetDefinitionSchema=catalogSetDefinitionDraftSchema.superRefine((v,ctx)=>{if((v.regionMode==='FIXED')!==(v.regionId!==null))ctx.addIssue({code:'custom',path:['regionId'],message:'지역 지정 방식과 선택한 권역이 일치하지 않습니다.'});});
export type CatalogSetDefinition=z.infer<typeof catalogSetDefinitionSchema>;
export const newCatalogSetDefinition=():CatalogSetDefinition=>({schemaVersion:1,participation:'INHERIT',regionMode:'DEFERRED',regionId:null});
