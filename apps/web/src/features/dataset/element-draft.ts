import {validElementPlaceReturn} from './element-navigation';
import { z } from 'zod';
import { ELEMENT_ACTION_TYPES, type CatalogElementDefinition } from '@tour/validation';
import { readPlaceReturnContext } from './place-workspace';
export const elementDraftSchema = z.object({ name: z.string().max(120), customerText: z.string().max(500), type: z.string().refine(v => !v || Object.hasOwn(ELEMENT_ACTION_TYPES, v)), action: z.string().max(40), note: z.string().max(2000), defaultPlaceId: z.string(), reason: z.string().max(500), expectedVersionNumber: z.number().int().positive().nullable(), fields: z.record(z.unknown()).default({}) }).strict();
export type ElementEditorDraft = z.infer<typeof elementDraftSchema>;
export function elementDraftFields(definition: CatalogElementDefinition | null, placeId?: string | null) { return definition?.fields ?? (placeId ? { startLocation: { mode: 'FIXED', id: placeId } } : {}); }
export function restoredElementDraft(key: string, initial: ElementEditorDraft, returnToken: string | null, employeeId: string, elementId: string) {
  let draft = initial;
  try { const raw=JSON.parse(sessionStorage.getItem(key)??'null');const stored=elementDraftSchema.safeParse(raw);if(stored.success)draft={...stored.data,fields:raw.fields===undefined?elementDraftFields(null,stored.data.defaultPlaceId):stored.data.fields}; } catch {/* Retain source when browser storage is unavailable. */ }
  if (!returnToken) return draft;
  const context = readPlaceReturnContext(returnToken, employeeId);
  if (!context || context.target !== 'ELEMENT' || !validElementPlaceReturn(context.returnTo,elementId)) return draft;
  const field = context.scope.replace(`element:${elementId}:`, '');
  if (context.scope !== `element:${elementId}:${field}` || !['startLocation', 'endLocation', 'entrance', 'exit', 'rejoinLocation'].includes(field)) return draft;
  const saved = elementDraftSchema.safeParse(context.draft); if (!saved.success) return draft;
  draft = saved.data;
  if (context.selectedPlaceId && !context.cancelled) draft = { ...draft, fields: { ...draft.fields, [field]: { mode: 'FIXED', id: context.selectedPlaceId } } };
  return draft;
}

export function consumeElementPlaceReturn(token: string, employeeId: string, elementId: string) {
  const context = readPlaceReturnContext(token, employeeId);
  if (context?.target === 'ELEMENT' && validElementPlaceReturn(context.returnTo,elementId) && ['startLocation', 'endLocation', 'entrance', 'exit', 'rejoinLocation'].some(field => context.scope === `element:${elementId}:${field}`)) sessionStorage.removeItem('catalog.placeReturn:' + token);
}
export function elementDraftContentStamp(draft:ElementEditorDraft){
 const stable=(value:unknown):unknown=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>[key,stable(item)])):value;
 return JSON.stringify(stable({name:draft.name,customerText:draft.customerText,type:draft.type,action:draft.action,note:draft.note,defaultPlaceId:draft.defaultPlaceId,fields:draft.fields}));
}
