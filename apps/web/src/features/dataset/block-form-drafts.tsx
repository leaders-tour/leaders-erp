import {createContext,useContext,useEffect,useState,type ReactNode,type SetStateAction} from 'react';
type Forms=Record<string,unknown>;
const Context=createContext<{values:Forms;set:(key:string,value:unknown,initial:unknown)=>void}|null>(null);
export function BlockFormDraftProvider({storageKey,onPending,children}:{storageKey:string;onPending:(names:string[])=>void;children:ReactNode}){
 const [values,setValues]=useState<Forms>(()=>{try{const v=JSON.parse(sessionStorage.getItem(storageKey)??'{}');return v&&typeof v==='object'&&!Array.isArray(v)?v:{};}catch{return {};}});
 useEffect(()=>{try{sessionStorage.setItem(storageKey,JSON.stringify(values));}catch{/* Keep inputs in memory. */}onPending(Object.keys(values).filter(k=>!k.startsWith('~')));},[values,storageKey,onPending]);
 return <Context.Provider value={{values,set:(key,value,initial)=>setValues(old=>{const next={...old};if(JSON.stringify(value)===JSON.stringify(initial))delete next[key];else next[key]=value;return JSON.stringify(next)===JSON.stringify(old)?old:next;})}}>{children}</Context.Provider>;
}
/** Small, unapplied optional forms survive collapsing, navigation and refresh. */
export function useBlockFormDraft<T>(key:string,initial:T):[T,(value:SetStateAction<T>)=>void]{
 const context=useContext(Context),[fallback,setFallback]=useState(initial);
 const value=context&&Object.hasOwn(context.values,key)?context.values[key] as T:context?initial:fallback;
 return [value,next=>{const v=typeof next==='function'?(next as (prev:T)=>T)(value):next;if(context)context.set(key,v,initial);else setFallback(v);}];
}
