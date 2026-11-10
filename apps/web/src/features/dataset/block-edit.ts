import {blockTimeSchema,blockCivilMinute,changeBlockTimeByDrag,resolveBlockTime} from '@tour/validation';
import type {BlockDraft,BlockItem} from './block-time';
export function markBlockEdits(draft:BlockDraft,items:BlockItem[]):BlockDraft {
  return {...draft,items,editedPlacementIds:[...new Set([...(draft.editedPlacementIds??[]),...items.filter(i=>i.placementId&&JSON.stringify(i.fields)!==JSON.stringify(draft.items.find(p=>p.clientKey===i.clientKey)?.fields)).map(i=>i.placementId!)])]};
}
export function setBlockField(draft:BlockDraft,key:string,fieldKey:BlockItem['fields'][number]['fieldKey'],value:unknown,reset=false):BlockDraft {
  if(!draft.items.some(i=>i.clientKey===key))throw Error('편집할 배치를 다시 선택해주세요.');
  const items=draft.items.map(i=>i.clientKey!==key?i:{...i,fields:[...i.fields.filter(f=>f.fieldKey!==fieldKey),...(reset?[]:[{fieldKey,adoptedVersionNumber:null,sourceFieldPath:null,hasOverride:true,overrideValue:value}])]});
  return markBlockEdits(draft,items);
}
export function replaceBlockElement(draft:BlockDraft,key:string,id:string,version:number):BlockDraft {
  const current=draft.items.find(i=>i.clientKey===key);if(!current)throw Error('교체할 배치를 선택해주세요.');
  if(current.childEntityId===id&&current.childVersionNumber===version)return draft;
  // Preserve the execution/time/participation, but never carry adoptions or prose from a different source.
  const event=draft.definition.events.find(e=>e.placementKey===key)!;
  const analysis=draft.definition.analysis;
  return {...draft,items:draft.items.map(i=>i.clientKey===key?{...i,childEntityId:id,childVersionNumber:version,fields:[]}:i),editedPlacementIds:[...new Set([...(draft.editedPlacementIds??[]),...(current.placementId?[current.placementId]:[])])],definition:{...draft.definition,...(draft.definition.applications?{applications:Object.fromEntries(Object.entries(draft.definition.applications).filter(([path])=>JSON.parse(path)[0]!==key))}:{}),...(analysis?{analysis:{...analysis,customer:analysis.customer.filter(c=>c.executionId!==event.executionId)}}:{})}};
}
export function shiftBlockSelection(draft:BlockDraft,keys:string[],delta:number,locked:Set<string>):BlockDraft {
  if(!keys.length||!Number.isInteger(delta)||Math.abs(delta)>43200)throw Error('선택 배치와 이동할 분을 확인해주세요.');
  const selected=draft.definition.events.filter(e=>keys.includes(e.placementKey));
  if(selected.length!==new Set(keys).size||selected.some(e=>locked.has(e.placementKey)))throw Error('고정 운행편·선택 범위를 먼저 확인해주세요.');
  const rows=resolveBlockTime(draft.definition),ids=new Set(selected.map(e=>e.executionId));
  let definition=draft.definition;
  // Relative links between selected executions retain their original offset, shifted once via their anchor.
  for(const e of selected){if([e.start,e.end].some(p=>p.mode==='RELATIVE'&&!ids.has(p.anchorExecutionId)))throw Error('선택 밖의 시각을 참조합니다. 연결 대상을 함께 선택해주세요.');
    if(e.start.mode==='RELATIVE')continue;
    const row=rows.find(r=>r.executionId===e.executionId)!;if(row.start===null||row.startDay===null)throw Error('미정 시각은 일괄 이동하지 않습니다.');
    definition=changeBlockTimeByDrag(definition,e.executionId,row.startDay,blockCivilMinute(draft.definition,row.start)-(row.startDay-1)*1440+delta,'MOVE',1,false);
  }
  blockTimeSchema.parse(definition);return {...draft,definition};
}
