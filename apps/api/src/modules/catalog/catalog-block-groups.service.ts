import type {Prisma} from '@prisma/client';
import type {BlockTime} from '@tour/validation';
import {DomainError} from '../../lib/errors';
export async function assertBlockGroupPlaces(db:Prisma.TransactionClient,definition:BlockTime){
 const g=definition.groups;
 const ids=[...new Set([...(g?.segments??[]).flatMap(s=>s.meetingPlaceId?[s.meetingPlaceId]:[]),...(g?.locations??[]).flatMap(l=>[l.startPlaceId,l.endPlaceId].filter((id):id is string=>id!==null))])];
 if(ids.length&&await db.catalogPlace.count({where:{id:{in:ids}}})!==ids.length)throw new DomainError('VALIDATION_FAILED','분리·합류 위치는 등록된 장소를 선택해주세요.');
}

export async function assertBlockResourceRoutes(db:Prisma.TransactionClient,definition:BlockTime){
 for(const transfer of definition.resources?.transfers??[]){if(transfer.basis!=='ROUTE')continue;const version=await db.catalogContentVersion.findUnique({where:{sourceKind_sourceEntityId_number:{sourceKind:'ROUTE',sourceEntityId:transfer.routeId!,number:transfer.routeVersion!}}});if(!version)throw new DomainError('VALIDATION_FAILED','고정 경로 버전을 찾을 수 없습니다.');const content=version.content as Record<string,unknown>,from=definition.groups?.locations.find(l=>l.executionId===transfer.fromExecutionId)?.endPlaceId,to=definition.groups?.locations.find(l=>l.executionId===transfer.toExecutionId)?.startPlaceId;
  if(!from||!to||content.fromPlaceId!==from||content.toPlaceId!==to)throw new DomainError('VALIDATION_FAILED','경로의 출발·도착 장소와 실행 위치가 다릅니다.');if(typeof content.averageTravelHours!=='number'||!Number.isFinite(content.averageTravelHours)||transfer.minutes!==Math.round(content.averageTravelHours*60))throw new DomainError('VALIDATION_FAILED','고정 경로의 확인된 이동시간과 근거값이 다릅니다.');
 }
}
