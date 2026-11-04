import {z} from 'zod';
import {catalogDisplaySchema,displayContentBasis,type CatalogDisplay} from '@tour/validation';
import {setDraftSchema} from './element-set';
export const displayDraftSchema=z.object({schemaVersion:z.literal(1),expectedVersion:z.number().int().positive(),display:catalogDisplaySchema.nullable(),selected:z.string().nullable(),checked:z.array(z.string()).max(2000),collapsed:z.array(z.string()).max(1000),reason:z.string().max(500),scope:z.enum(['ALL','SELECTED'])}).strict();
export type DisplayDraft=z.infer<typeof displayDraftSchema>;
export function moveDisplayGroup(display:CatalogDisplay,id:string,delta:number):CatalogDisplay{const i=display.groups.findIndex(g=>g.id===id),j=i+delta;if(i<0||j<0||j>=display.groups.length)return display;const groups=[...display.groups],g=groups.splice(i,1)[0]!;groups.splice(j,0,g);return {...display,groups};}
// Presentation-only saves advance the parent's version. Rebase a preserved construction
// draft only when every non-display content field matches the exact old basis.
export function rebaseSetDraft(raw:unknown,oldVersion:number,newVersion:number,before:Record<string,unknown>,after:Record<string,unknown>){
 const draft=setDraftSchema.safeParse(raw);if(!draft.success||draft.data.expectedVersionNumber!==oldVersion||displayContentBasis(before)!==displayContentBasis(after))return null;
 return {...draft.data,expectedVersionNumber:newVersion};
}
