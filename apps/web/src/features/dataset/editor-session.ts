import {useEffect,useState,type Dispatch,type SetStateAction} from 'react';
import type {ZodType,ZodTypeDef} from 'zod';
/** Employee/source scoped UI inputs only. Execution receipts and trial results stay in memory. */
export function useEditorSession<T>(key:string,schema:ZodType<T,ZodTypeDef,unknown>,fallback:T):[T,Dispatch<SetStateAction<T>>]{
 const [value,setValue]=useState<T>(()=>{try{const parsed=schema.safeParse(JSON.parse(sessionStorage.getItem(key)??'null'));if(parsed.success)return parsed.data;}catch{/* Keep usable defaults. */}return fallback;});
 useEffect(()=>{try{sessionStorage.setItem(key,JSON.stringify(value));}catch{/* Current inputs remain in memory. */}},[key,value]);
 return [value,setValue];
}
