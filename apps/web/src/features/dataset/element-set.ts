import {z} from 'zod';
import {catalogSetDefinitionDraftSchema,newCatalogSetDefinition,type CatalogSetApplication} from '@tour/validation';
import type {CatalogVersionPlacement} from './catalog-placement-hooks';
const field=z.object({fieldKey:z.enum(['NAME','CUSTOMER_TEXT','DURATION','COST','START_TIME','PARTICIPANTS','RESOURCES']),adoptedVersionNumber:z.number().int().positive().nullable(),sourceFieldPath:z.string().nullable(),hasOverride:z.boolean(),overrideValue:z.unknown().optional()}).strict();
export const setItemSchema=z.object({clientKey:z.string().min(1).max(64),placementId:z.string().min(1).max(191).nullable(),role:z.literal('SET_MEMBER'),childKind:z.literal('ELEMENT'),childEntityId:z.string().min(1).max(191),childVersionNumber:z.number().int().positive(),dayOffset:z.literal(0),fromKey:z.null(),toKey:z.null(),fields:z.array(field).max(7)}).strict();
export type SetItem=z.infer<typeof setItemSchema>;
export const setDraftSchema=z.object({version:z.literal(1),name:z.string().max(120),customerText:z.string().max(2000),definition:catalogSetDefinitionDraftSchema,expectedVersionNumber:z.number().int().positive().nullable(),items:z.array(setItemSchema).max(200),hydrated:z.boolean(),reason:z.string().max(500),search:z.string().max(500),filter:z.enum(['','SINGLE','SET']),type:z.string().max(40),selected:z.string().nullable(),expanded:z.array(z.string()).max(200),valuePath:z.array(z.string()).max(20).optional(),group:z.object({name:z.string().max(120),keys:z.array(z.string()).max(200)}).optional()}).strict();
export type SetDraft=z.infer<typeof setDraftSchema>;
export const newSetDraft=(number:number|null):SetDraft=>({version:1,name:'',customerText:'',definition:newCatalogSetDefinition(),expectedVersionNumber:number,items:[],hydrated:number===null,reason:'',search:'',filter:'',type:'',selected:null,expanded:[]});
export function newSetItem(id:string,version:number,clientKey:string=crypto.randomUUID()):SetItem{return {clientKey,placementId:null,role:'SET_MEMBER',childKind:'ELEMENT',childEntityId:id,childVersionNumber:version,dayOffset:0,fromKey:null,toKey:null,fields:[]};}
export function setItemsFromRows(rows:CatalogVersionPlacement[]):SetItem[]{return rows.map((row,i)=>setItemSchema.parse({clientKey:`existing-${i}`,placementId:row.placementId,role:row.role,childKind:row.childKind,childEntityId:row.childEntityId,childVersionNumber:row.childVersionNumber,dayOffset:row.dayOffset,fromKey:row.fromPlacementId,toKey:row.toPlacementId,fields:row.fields.map(f=>({fieldKey:f.fieldKey,adoptedVersionNumber:f.adoptedVersionNumber,sourceFieldPath:f.sourceFieldPath,hasOverride:f.hasOverride,...(f.hasOverride?{overrideValue:f.overrideValue}:{})}))}));}
export function moveSetItem(items:SetItem[],key:string,targetKey:string){const from=items.findIndex(r=>r.clientKey===key),to=items.findIndex(r=>r.clientKey===targetKey);if(from<0||to<0||from===to)return items;const next=[...items],removed=next.splice(from,1)[0]!;next.splice(to,0,removed);return next;}
export function setContentStamp(draft:SetDraft){return JSON.stringify([draft.name,draft.customerText,draft.definition,draft.items,draft.group]);}
const seedSchema=z.object({employeeId:z.string(),createdAt:z.number(),items:z.array(z.object({id:z.string().min(1).max(191),version:z.number().int().positive()}).strict()).max(200)}).strict();
export function createSetSeed(employeeId:string,items:Array<{id:string;version:number}>){const seed=seedSchema.parse({employeeId,createdAt:Date.now(),items}),token=crypto.randomUUID();sessionStorage.setItem(`catalog.set.seed:${token}`,JSON.stringify(seed));return token;}
export function readSetSeed(token:string,employeeId:string){const value=seedSchema.safeParse(JSON.parse(sessionStorage.getItem(`catalog.set.seed:${token}`)??'null'));if(!value.success||value.data.employeeId!==employeeId||Date.now()-value.data.createdAt>86400000)throw Error('선택으로 만들기 초안이 만료되었거나 소유자가 다릅니다. 목록에서 다시 선택해주세요.');return value.data.items.map(r=>newSetItem(r.id,r.version));}

export function hydrateSetDefinition(definition:SetDraft['definition'],items:SetItem[]):SetDraft['definition']{
 const applications:NonNullable<SetDraft['definition']['applications']>={};
 for(const [key,value]of Object.entries(definition.applications??{})){const path=JSON.parse(key)as string[],item=items.find(i=>i.placementId===path[0]);if(item)applications[JSON.stringify([item.clientKey,...path.slice(1)])]=value;}
 return {...definition,applications};
}
export function pruneSetApplications(definition:SetDraft['definition'],items:SetItem[]){return {...definition,applications:Object.fromEntries(Object.entries(definition.applications??{}).filter(([key])=>items.some(i=>i.clientKey===(JSON.parse(key)as string[])[0])))};}

export const setApplicationAdjusted=(app:CatalogSetApplication|undefined)=>!!app&&Object.keys(app).some(k=>k!=='resetFields');
