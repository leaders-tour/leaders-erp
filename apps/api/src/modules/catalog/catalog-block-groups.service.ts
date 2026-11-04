import type {Prisma} from '@prisma/client';
import type {BlockTime} from '@tour/validation';
import {DomainError} from '../../lib/errors';
export async function assertBlockGroupPlaces(db:Prisma.TransactionClient,definition:BlockTime){
 const g=definition.groups;if(!g)return;
 const ids=[...new Set([...g.segments.flatMap(s=>s.meetingPlaceId?[s.meetingPlaceId]:[]),...g.locations.flatMap(l=>[l.startPlaceId,l.endPlaceId].filter((id):id is string=>id!==null))])];
 if(ids.length&&await db.catalogPlace.count({where:{id:{in:ids}}})!==ids.length)throw new DomainError('VALIDATION_FAILED','분리·합류 위치는 등록된 장소를 선택해주세요.');
}
