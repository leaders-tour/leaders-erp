import type {Prisma} from '@prisma/client';
import {blockSourceClockLocked,type BlockTime} from '@tour/validation';
import {DomainError} from '../../lib/errors';
/** Validate occurrence identity against the exact pinned child, not the latest source. */
export async function assertBlockNestedApplications(db:Prisma.TransactionClient,definition:BlockTime,key:string,tree:{nodes:Array<{placementPath:string[];content:Record<string,unknown>}>}){
 for(const [encoded,value]of Object.entries(definition.applications??{})){
  const path=JSON.parse(encoded) as string[];if(path[0]!==key)continue;
  const node=tree.nodes.find(n=>JSON.stringify(n.placementPath)===JSON.stringify(path.slice(1)));
  if(!node)throw new DomainError('VALIDATION_FAILED','현재 고정 버전에 없는 하위 활동은 수정할 수 없습니다.');
  if(tree.nodes.some(n=>node.placementPath.every((id,i)=>n.placementPath[i]===id)&&blockSourceClockLocked(n.content))&&(Object.hasOwn(value,'duration')||value.resetFields?.includes('duration')))throw new DomainError('VALIDATION_FAILED','운행편의 고정 시간은 하위 활동 편집으로 바꿀 수 없습니다.');
  for(const place of [value.startPlace,value.endPlace])if(place){const version=await db.catalogContentVersion.findUnique({where:{sourceKind_sourceEntityId_number:{sourceKind:'PLACE',sourceEntityId:place.entityId,number:place.version}}});if(!version)throw new DomainError('VALIDATION_FAILED','하위 활동의 장소 버전을 찾을 수 없습니다.');}
 }
}
