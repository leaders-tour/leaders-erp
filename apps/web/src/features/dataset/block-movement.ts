import {putBlockMovement,type BlockMovementCandidate,type BlockMovementEstimate,type BlockMovementLink} from '@tour/validation';
import {addBlockElement,type BlockDraft} from './block-time';
export function insertBlockMovement(draft:BlockDraft,candidate:BlockMovementCandidate,estimate:BlockMovementEstimate,minutes:number,template:{id:string;version:number},stopLinks:BlockMovementLink['stopLinks']=[]):BlockDraft{
 const next=addBlockElement(draft,template.id,template.version),event=next.definition.events.at(-1)!;
 return {...next,definition:putBlockMovement(draft.definition,candidate,estimate,minutes,event.executionId,event.placementKey,stopLinks)};
}
