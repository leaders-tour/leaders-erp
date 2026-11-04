import {displayContentBasis} from '@tour/validation';
export function rebaseMealSibling(raw:unknown,oldVersion:number,nextVersion:number,before:Record<string,unknown>,after:Record<string,unknown>){
 const strip=(c:Record<string,unknown>)=>{const v={...c};delete v.mealRelations;return displayContentBasis({content:v});};
 if(strip(before)!==strip(after)||!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const d=raw as Record<string,unknown>,key='expectedVersionNumber'in d?'expectedVersionNumber':'expectedVersion'in d?'expectedVersion':'version';
 return d[key]===oldVersion?{...d,[key]:nextVersion}:null;
}
