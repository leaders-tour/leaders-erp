import {displayContentBasis} from '@tour/validation';
// Advance only the parent's version after a rules-only save, without discarding other tab drafts.
export function rebasePhraseSibling(raw:unknown,oldVersion:number,newVersion:number,before:Record<string,unknown>,after:Record<string,unknown>){
 const strip=(v:Record<string,unknown>)=>{const copy={...v};delete copy.phraseRules;delete copy.customerText;return displayContentBasis({content:copy});};
 if(strip(before)!==strip(after)||!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const draft=raw as Record<string,unknown>,field='expectedVersionNumber'in draft?'expectedVersionNumber':'expectedVersion';
 if(draft[field]!==oldVersion)return null;
 return {...draft,[field]:newVersion,...('customerText'in draft&&draft.customerText===(before.customerText??'')?{customerText:after.customerText??''}:{})};
}
export function rebaseRulesAfterDisplay(raw:unknown,oldVersion:number,newVersion:number,before:Record<string,unknown>,after:Record<string,unknown>){
 if(displayContentBasis(before)!==displayContentBasis(after)||!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const draft=raw as Record<string,unknown>;return draft.version===oldVersion?{...draft,version:newVersion}:null;
}
