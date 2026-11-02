import {z} from 'zod';
import {catalogSetApplicationSchema} from './catalog-set-values';
export const catalogSetDefinitionDraftSchema=z.object({schemaVersion:z.literal(1),participation:z.literal('INHERIT'),regionMode:z.enum(['DEFERRED','FIXED']),regionId:z.string().min(1).max(191).nullable(),applications:z.record(catalogSetApplicationSchema).superRefine((v,ctx)=>{if(Object.keys(v).length>2000)ctx.addIssue({code:'custom',message:'적용값 경로 한도를 초과했습니다.'});for(const key of Object.keys(v)){try{z.array(z.string().min(1).max(191)).min(1).max(20).parse(JSON.parse(key));}catch{ctx.addIssue({code:'custom',path:[key],message:'올바른 배치 경로가 아닙니다.'});}}}).optional()}).strict();
export const catalogSetDefinitionSchema=catalogSetDefinitionDraftSchema.superRefine((v,ctx)=>{if((v.regionMode==='FIXED')!==(v.regionId!==null))ctx.addIssue({code:'custom',path:['regionId'],message:'지역 지정 방식과 선택한 권역이 일치하지 않습니다.'});});
export type CatalogSetDefinition=z.infer<typeof catalogSetDefinitionSchema>;
export const newCatalogSetDefinition=():CatalogSetDefinition=>({schemaVersion:1,participation:'INHERIT',regionMode:'DEFERRED',regionId:null});
