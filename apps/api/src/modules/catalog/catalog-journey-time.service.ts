import {z} from 'zod';
import type {Prisma} from '@prisma/client';
import {journeyTimeSchema,projectJourneyTime,blockTimeSchema,blockSourceClockLocked} from '@tour/validation';
import {catalogPlacementInputSchema,CatalogPlacementService} from './catalog-placement.service';
import {CatalogPinnedService,pinnedPlacementInput} from './catalog-pinned.service';
import {CatalogVersionService,canonical,hash} from './catalog-version.service';
import {DomainError} from '../../lib/errors';
const schema=z.object({kind:z.literal('JOURNEY'),entityId:z.string().min(1).max(191),expectedVersionNumber:z.number().int().positive(),name:z.string().trim().min(1).max(120),dayCount:z.number().int().min(1).max(60),nightCount:z.number().int().min(0).max(60),definition:journeyTimeSchema,placements:z.array(catalogPlacementInputSchema).max(200),excludedPlacementIds:z.array(z.string().min(1).max(191)).max(200).default([]),replacedPlacementIds:z.array(z.string().min(1).max(191)).max(200).default([]),reason:z.string().trim().min(1).max(500)}).strict();
export async function previewJourneyTime(tx:Prisma.TransactionClient,raw:unknown){
 const d=schema.parse(raw),source=await new CatalogVersionService(tx).getSource('JOURNEY',d.entityId);
 if(!source?.currentVersion||source.currentVersionNumber!==d.expectedVersionNumber||!source.legacyBaseMatchesCurrent)throw new DomainError('CONFLICT','여정 기준이 변경되었습니다. 현재 초안을 유지하고 다시 비교해주세요.');
 const old=await tx.catalogVersionPlacement.findMany({where:{ownerKind:'JOURNEY',ownerEntityId:d.entityId,parentVersionNumber:d.expectedVersionNumber},include:{fields:true},orderBy:{orderIndex:'asc'}});
 if(old.some(p=>p.role!=='JOURNEY_BLOCK')||d.placements.some(p=>p.role!=='JOURNEY_BLOCK'||p.childKind!=='BLOCK'))throw new DomainError('REVIEW_REQUIRED','연결 이동 등 기존 별도 구성은 해당 편집 단계에서 검토해주세요.');
 if(old.some(p=>!d.placements.some(n=>n.placementId===p.placementId)&&!d.excludedPlacementIds.includes(p.placementId)))throw new DomainError('REVIEW_REQUIRED','제외할 배치를 명시적으로 확인해주세요.');
 if(d.placements.some(p=>p.placementId&&!old.some(o=>o.placementId===p.placementId)))throw new DomainError('VALIDATION_FAILED','다른 여정의 배치 ID를 사용할 수 없습니다.');
 const blocks=[];
 for(const p of d.placements){
  const previous=old.find(o=>o.placementId===p.placementId),replaced=previous&&(previous.childEntityId!==p.childEntityId||previous.childVersionNumber!==p.childVersionNumber);
  if(replaced&&(!d.replacedPlacementIds.includes(p.placementId!)||p.fields.length))throw new DomainError('REVIEW_REQUIRED','원본 교체를 확인하고 이전 배치의 개별값은 초기화해주세요.');
  if(previous&&!replaced){const original=pinnedPlacementInput(old).find(o=>o.placementId===previous.placementId)!;const sorted=(fields:typeof p.fields)=>[...fields].sort((a,b)=>a.fieldKey.localeCompare(b.fieldKey));if(hash(canonical(sorted(original.fields)))!==hash(canonical(sorted(p.fields))))throw new DomainError('REVIEW_REQUIRED','날짜·시각 편집에서 기존 배치의 개별값을 변경할 수 없습니다. 내부 사용본 편집에서 검토해주세요.');}
  if(replaced){const priorTree=await new CatalogPinnedService(tx).resolve('BLOCK',previous!.childEntityId,previous!.childVersionNumber);if(priorTree.nodes.some(n=>blockSourceClockLocked(n.content)))throw new DomainError('REVIEW_REQUIRED','고정 운행편을 포함한 블록 교체는 기준 운행편 검토가 필요합니다.');}
  const child=await tx.catalogContentSource.findUnique({where:{kind_entityId:{kind:'BLOCK',entityId:p.childEntityId}}});
  if((!previous||replaced)&&(!child||child.usageStatus!=='ACTIVE'||child.draftCompleteness!=='READY'))throw new DomainError('REVIEW_REQUIRED','사용 준비·사용 중인 블록을 선택해주세요.');
  const tree=await new CatalogPinnedService(tx).resolve('BLOCK',p.childEntityId,p.childVersionNumber),root=tree.nodes.find(n=>!n.placementPath.length)!,time=blockTimeSchema.safeParse(root.content.blockTime);
  if(!tree.complete||!time.success)throw new DomainError('REVIEW_REQUIRED','고정 구성과 구조화 시간표가 있는 블록을 선택해주세요.');
  if(p.fields.some(f=>['START_TIME','DURATION','PARTICIPANTS','RESOURCES'].includes(f.fieldKey)&&(f.hasOverride||f.adoptedVersionNumber!==null)))throw new DomainError('REVIEW_REQUIRED','기존 배치의 시간·참여 개별값은 내부 사용본 편집에서 검토해주세요.');
  blocks.push({key:p.clientKey,name:String(root.content.name),dayOffset:p.dayOffset,dayCount:time.data.dayCount,definition:time.data,clockLocked:tree.nodes.some(n=>blockSourceClockLocked(n.content))});
 }
 const aliases=new Map<string,string>();for(const p of d.placements){aliases.set(p.clientKey,p.clientKey);if(p.placementId)aliases.set(p.placementId,p.clientKey);}
 d.definition.entries=d.definition.entries.map(e=>({...e,placementKey:aliases.get(e.placementKey)??e.placementKey,anchorKey:e.anchorKey?(aliases.get(e.anchorKey)??e.anchorKey):null}));
 const report=projectJourneyTime(d.definition,blocks);
 return {data:d,report};
}
export async function saveJourneyTime(tx:Prisma.TransactionClient,raw:unknown){
 const {data:d,report}=await previewJourneyTime(tx,raw);
 if(report.errors.length)throw new DomainError('VALIDATION_FAILED',report.errors.join(' · '));
 const placements=d.placements.map(p=>({...p,dayOffset:report.rows.find(r=>r.key===p.clientKey)!.dayOffset}));
 return new CatalogPlacementService(tx).write({...d,placements},{name:d.name,nightCount:d.nightCount,dayCount:d.dayCount,journeyTime:d.definition},'JOURNEY_TIME_SAVED');
}
