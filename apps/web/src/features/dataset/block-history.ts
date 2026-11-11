import {useCallback,useReducer} from 'react';
import type {SetStateAction} from 'react';
import type {BlockDraft} from './block-time';
export const blockEditStamp=(d:BlockDraft)=>JSON.stringify([d.name,d.definition,d.items,d.pendingInputs,d.removedPlacementIds,d.editedPlacementIds,d.reason]);
export interface BlockHistory {present:BlockDraft;past:BlockDraft[];future:BlockDraft[]}
type Action={type:'edit';value:SetStateAction<BlockDraft>}|{type:'undo'|'redo'};
function restore(saved:BlockDraft,current:BlockDraft):BlockDraft{return {...saved,search:current.search,checked:(current.checked??[]).filter(k=>saved.items.some(i=>i.clientKey===k)),selected:saved.items.some(i=>i.clientKey===current.selected)?current.selected:saved.selected};}
export function blockHistoryReducer(h:BlockHistory,a:Action):BlockHistory{
 if(a.type==='edit'){
  const next=typeof a.value==='function'?a.value(h.present):a.value;
  if(!h.present.hydrated)return {present:next,past:[],future:[]};
  if(blockEditStamp(next)===blockEditStamp(h.present))return {...h,present:next};
  return {present:next,past:[...h.past,h.present].slice(-100),future:[]};
 }
 const source=a.type==='undo'?h.past:h.future;if(!source.length)return h;
 const present=restore(source[source.length-1]!,h.present);
 return a.type==='undo'?{present,past:h.past.slice(0,-1),future:[...h.future,h.present]}:{present,past:[...h.past,h.present],future:h.future.slice(0,-1)};
}
export function useBlockHistory(initial:BlockDraft){
 const [history,dispatch]=useReducer(blockHistoryReducer,{present:initial,past:[],future:[]});
 const setDraft=useCallback((value:SetStateAction<BlockDraft>)=>dispatch({type:'edit',value}),[]);
 return {draft:history.present,setDraft,canUndo:history.past.length>0,canRedo:history.future.length>0,undo:()=>dispatch({type:'undo'}),redo:()=>dispatch({type:'redo'})};
}
