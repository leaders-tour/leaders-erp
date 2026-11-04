import { beforeEach, describe, it, expect, vi } from 'vitest';
import { createPlaceReturnContext } from './place-workspace';
import { elementDraftContentStamp,restoredElementDraft, consumeElementPlaceReturn, type ElementEditorDraft } from './element-draft';
const draft: ElementEditorDraft = { name: '원본 초안', customerText: '기존 문구', type: 'MOVEMENT', action: 'VEHICLE', note: '', defaultPlaceId: '', reason: '초안 유지', expectedVersionNumber: 4, fields: { duration: { mode: 'FIXED', amount: 0, unit: 'MIN' }, endLocation: { mode: 'DEFERRED' } } };
let store: Map<string, string>;
beforeEach(() => { store = new Map(); vi.stubGlobal('sessionStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) }); });
describe('element -> new place -> same draft', () => {
  function token(employeeId = 'employee', scope = 'element:source:endLocation', returnTo = '/dataset/elements?editor=source') {
    return createPlaceReturnContext({ employeeId, target: 'ELEMENT', scope, returnTo, draft });
  }
  it('returns selected place only to the requested endpoint, preserving zero and base version', () => {
    const t = token(); const context = JSON.parse(store.get('catalog.placeReturn:' + t)!); store.set('catalog.placeReturn:' + t, JSON.stringify({ ...context, selectedPlaceId: 'new-place' }));
    expect(restoredElementDraft('empty', { ...draft, name: 'latest' }, t, 'employee', 'source')).toEqual({ ...draft, fields: { ...draft.fields, endLocation: { mode: 'FIXED', id: 'new-place' } } });
    consumeElementPlaceReturn(t, 'employee', 'source'); expect(store.has('catalog.placeReturn:' + t)).toBe(false);
  });
  it('restores a pre-detail draft fixed place as the same start reference',()=>{const {fields:_,...old}=draft;void _;store.set('old',JSON.stringify({...old,defaultPlaceId:'old-fixed-place'}));expect(restoredElementDraft('old',draft,null,'employee','source').fields).toEqual({startLocation:{mode:'FIXED',id:'old-fixed-place'}});});
  it('cancellation keeps the exact previous draft', () => { const t = token(); const context = JSON.parse(store.get('catalog.placeReturn:' + t)!); store.set('catalog.placeReturn:' + t, JSON.stringify({ ...context, cancelled: true })); expect(restoredElementDraft('empty', draft, t, 'employee', 'source')).toEqual(draft); });
  it('rejects other employees, sources and forged endpoints without consuming them', () => {
    for (const t of [token('other'), token('employee', 'element:other:endLocation'), token('employee', 'element:source:unknown'), token('employee', 'element:source:endLocation', '/dataset/elements?editor=other')]) {
      expect(restoredElementDraft('empty', { ...draft, name: 'safe' }, t, 'employee', 'source').name).toBe('safe');
    }
    const t = token('other'); consumeElementPlaceReturn(t, 'employee', 'source'); expect(store.has('catalog.placeReturn:' + t)).toBe(true);
  });
  it('does not restore expired return data', () => { const t = token(); const context = JSON.parse(store.get('catalog.placeReturn:' + t)!); store.set('catalog.placeReturn:' + t, JSON.stringify({ ...context, createdAt: Date.now() - 25 * 3600000 })); expect(restoredElementDraft('empty', { ...draft, name: 'safe' }, t, 'employee', 'source').name).toBe('safe'); });
});

it('content stamp detects nested quantity changes and ignores field ordering or reason-only edits',()=>{expect(elementDraftContentStamp(draft)).not.toBe(elementDraftContentStamp({...draft,fields:{...draft.fields,duration:{mode:'FIXED',amount:1,unit:'MIN'}}}));expect(elementDraftContentStamp(draft)).toBe(elementDraftContentStamp({...draft,reason:'다른 사유',fields:{endLocation:draft.fields.endLocation,duration:draft.fields.duration}}));});
it('retains a nested parent trail through place cancellation and consumes only the matching context',()=>{const t=createPlaceReturnContext({employeeId:'employee',target:'ELEMENT',scope:'element:source:endLocation',returnTo:'/dataset/elements?editor=source&returnTrail=%5B%22A%22%2C%22B%22%5D',draft});expect(restoredElementDraft('empty',{...draft,name:'latest'},t,'employee','source')).toEqual(draft);consumeElementPlaceReturn(t,'employee','source');expect(store.has('catalog.placeReturn:'+t)).toBe(false);});
