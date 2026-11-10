import {assertBlockNestedApplications} from './catalog-block-nested';
import {assertBlockMovements} from './catalog-block-movement.service';
import type {CatalogResolvedActor} from './catalog-command.types';
import {assertBlockGroupPlaces,assertBlockResourceRoutes} from './catalog-block-groups.service';
import {randomUUID} from 'node:crypto';
import type {Prisma} from '@prisma/client';
import {z} from 'zod';
import {blockTimeSchema,resolveBlockTime,blockSourceClockLocked} from '@tour/validation';
import {DomainError,createValidationError} from '../../lib/errors';
import {CatalogService} from './catalog.service';
import {CatalogVersionService,canonical,hash} from './catalog-version.service';
import {CatalogPlacementService,catalogPlacementInputSchema} from './catalog-placement.service';
import {CatalogPinnedService,pinnedPlacementInput} from './catalog-pinned.service';
const schema=z.object({kind:z.literal('BLOCK'),entityId:z.string().min(1).max(191).nullable(),expectedVersionNumber:z.number().int().positive().nullable(),name:z.string().trim().min(1).max(120),definition:blockTimeSchema,placements:z.array(catalogPlacementInputSchema).max(200),reason:z.string().trim().min(1).max(500),editedPlacementIds:z.array(z.string().min(1).max(191)).max(200).optional(),removedPlacementIds:z.array(z.string().min(1).max(191)).max(200).optional()}).strict();
export async function saveBlockTime(tx:Prisma.TransactionClient,raw:unknown,actor?:CatalogResolvedActor,conversion?:{origin:Record<string,unknown>;reference:{fieldPath:string;referenceKind:'BLOCK';referenceEntityId:string;referenceVersionNumber:number}},draftSelections:Array<{childEntityId:string;childVersionNumber:number}>=[]){
 const parsed=schema.safeParse(raw);if(!parsed.success)throw createValidationError('블록 날짜·시간·실행 입력을 확인해주세요.',parsed.error);const d=parsed.data;
 const source=d.entityId?await new CatalogVersionService(tx).getSource('BLOCK',d.entityId):null;
 if(d.entityId&&(!source?.currentVersion||source.currentVersionNumber!==d.expectedVersionNumber)||!d.entityId&&d.expectedVersionNumber!==null)throw new DomainError('CONFLICT','블록 기준 버전이 변경되었습니다. 초안을 유지하고 비교해주세요.');
 const content=(source?.currentVersion?.content??{})as Record<string,unknown>;
 if(source&&(content.shape!=='DAY'||source.currentVersion!.schemaVersion===1&&Array.isArray(content.placements)&&content.placements.length))throw new DomainError('REVIEW_REQUIRED','기존 블록의 종류·고정 구성을 먼저 검토·이관해주세요.');
 const oldDefinition=content.blockTime===undefined?null:blockTimeSchema.safeParse(content.blockTime);if(oldDefinition&&!oldDefinition.success)throw new DomainError('REVIEW_REQUIRED','지원하지 않는 기존 시간 설정을 덮어쓰지 않습니다.');
 const old=source?await tx.catalogVersionPlacement.findMany({where:{ownerKind:'BLOCK',ownerEntityId:source.entityId,parentVersionNumber:source.currentVersionNumber!},include:{fields:{orderBy:{fieldKey:'asc'}}},orderBy:{orderIndex:'asc'}}):[];
 const previous=pinnedPlacementInput(old),keys=new Set(d.placements.map(p=>p.clientKey));
 if(keys.size!==d.placements.length||d.definition.events.length!==d.placements.length||d.definition.events.some(e=>!keys.has(e.placementKey)))throw new DomainError('VALIDATION_FAILED','배치와 시간 설정을 하나씩 연결해주세요.');
 const removed=previous.filter(p=>!d.placements.some(n=>n.placementId===p.placementId)).map(p=>p.placementId!);const consent=d.removedPlacementIds??[];if(new Set(consent).size!==consent.length||hash(canonical([...removed].sort()))!==hash(canonical([...consent].sort())))throw new DomainError('VALIDATION_FAILED','제외할 기존 배치를 미리보기에서 명시적으로 확인해주세요.');
 await assertBlockGroupPlaces(tx,d.definition);await assertBlockResourceRoutes(tx,d.definition);
 await assertBlockMovements(tx,d.definition,oldDefinition?.success?oldDefinition.data:null,actor,d.placements);
 const results=resolveBlockTime(d.definition);if(results.some(r=>r.status==='INVALID'||r.status==='REVIEW_REQUIRED'))throw new DomainError('VALIDATION_FAILED',results.flatMap(r=>r.issues).join(' · '));
 const changed=previous.filter(p=>d.placements.some(n=>n.placementId===p.placementId&&(n.childEntityId!==p.childEntityId||n.childVersionNumber!==p.childVersionNumber||hash(canonical(n.fields))!==hash(canonical(p.fields))))).map(p=>p.placementId!);
 const edits=d.editedPlacementIds??[];
 if(new Set(edits).size!==edits.length||hash(canonical([...changed].sort()))!==hash(canonical([...edits].sort())))throw new DomainError('VALIDATION_FAILED','교체·적용값을 변경할 기존 배치를 명시적으로 확인해주세요.');
 const ids=new Map<string,string>();
 for(const p of d.placements){
  if(p.role!=='BLOCK_ELEMENT'||p.childKind!=='ELEMENT'||p.fromKey!==null||p.toKey!==null)throw new DomainError('VALIDATION_FAILED','단일 블록에는 고정된 요소·요소 세트만 연결합니다.');
  const prior=previous.find(v=>v.placementId===p.placementId&&p.placementId!==null);
  if(p.placementId&&!prior)throw new DomainError('VALIDATION_FAILED','다른 블록의 배치를 편집할 수 없습니다.');
  await new CatalogPlacementService(tx).previewFields(p);
  const replaced=!!prior&&(prior.childEntityId!==p.childEntityId||prior.childVersionNumber!==p.childVersionNumber);
  if(replaced&&oldDefinition?.success){const oldTree=await new CatalogPinnedService(tx).resolve('ELEMENT',prior!.childEntityId,prior!.childVersionNumber);if(oldTree.nodes.some(n=>blockSourceClockLocked(n.content)))throw new DomainError('VALIDATION_FAILED','고정 운행편은 교체 전에 기준 원본을 검토해주세요.');}
  const event=d.definition.events.find(e=>e.placementKey===p.clientKey)!;
  if(oldDefinition?.success&&prior){const oldEvent=oldDefinition.data.events.find(e=>e.placementKey===prior.placementId);if(oldEvent&&oldEvent.executionId!==event.executionId)throw new DomainError('VALIDATION_FAILED','시각 수정으로 기존 실행 ID를 바꿀 수 없습니다.');}
  if((!prior||replaced)&&!conversion){const child=await tx.catalogContentSource.findUnique({where:{kind_entityId:{kind:'ELEMENT',entityId:p.childEntityId}}});if(!draftSelections.some(s=>s.childEntityId===p.childEntityId&&s.childVersionNumber===p.childVersionNumber)&&(child?.usageStatus!=='ACTIVE'||child.draftCompleteness!=='READY'))throw new DomainError('VALIDATION_FAILED','새 배치는 사용 준비된 요소를 선택해주세요.');}
  const childTree=await new CatalogPinnedService(tx).resolve('ELEMENT',p.childEntityId,p.childVersionNumber);
  if((!prior||replaced)&&childTree.nodes.some(n=>blockSourceClockLocked(n.content))&&(event.start.mode!=='UNSET'||event.end.mode!=='UNSET'))throw new DomainError('VALIDATION_FAILED','운행편 고정 시각은 원본 기준과 연결을 먼저 검토해주세요.');
  if(prior&&oldDefinition?.success&&childTree.nodes.some(n=>blockSourceClockLocked(n.content))){const oldEvent=oldDefinition.data.events.find(e=>e.placementKey===prior.placementId),timing=(e:typeof event|undefined)=>e?{start:e.start,end:e.end,durationMinutes:e.durationMinutes}:null;if(hash(canonical(timing(oldEvent)))!==hash(canonical(timing(event)))||oldDefinition.data.timezone!==d.definition.timezone||oldDefinition.data.baseDate!==d.definition.baseDate)throw new DomainError('VALIDATION_FAILED','운행편의 고정 시각을 배치 편집으로 덮어쓰지 않습니다. 기준 원본을 검토해주세요.');}
  await assertBlockNestedApplications(tx,d.definition,p.clientKey,childTree);
  ids.set(p.clientKey,p.placementId??randomUUID());
 }
 let owner=source;if(!owner){const native=await new CatalogService(tx).createBlock({name:d.name,dayCount:d.definition.dayCount,status:'INACTIVE'});owner=await new CatalogVersionService(tx).capture({kind:'BLOCK',entityId:native.id,expectedVersionNumber:null,reason:d.reason});}
 for(const p of d.placements)if(!p.placementId)await tx.catalogPlacementIdentity.create({data:{id:ids.get(p.clientKey)!,ownerKind:'BLOCK',ownerEntityId:owner!.entityId,role:'BLOCK_ELEMENT'}});
 const applications=d.definition.applications?Object.fromEntries(Object.entries(d.definition.applications).map(([key,value])=>{const path=JSON.parse(key) as string[];return [JSON.stringify([ids.get(path[0]!)!,...path.slice(1)]),value];})):undefined;
 const definition={...d.definition,...(applications?{applications}:{}),events:d.definition.events.map(e=>({...e,placementKey:ids.get(e.placementKey)!}))};
 return new CatalogPlacementService(tx).write({kind:'BLOCK',entityId:owner!.entityId,expectedVersionNumber:owner!.currentVersionNumber!,reason:d.reason,placements:d.placements.map(p=>{const result=results.find(r=>r.placementKey===p.clientKey)!;return {...p,placementId:ids.get(p.clientKey)!,dayOffset:result.startDay!==null?result.startDay-1:p.dayOffset};})},{name:d.name,dayCount:definition.dayCount,blockTime:definition,...(conversion?{legacyConversion:conversion.origin}:{})},conversion?'BLOCK_LEGACY_CONVERTED':'BLOCK_TIME_SAVED',conversion?[conversion.reference]:undefined,[...draftSelections,...(conversion?d.placements.map(p=>({childEntityId:p.childEntityId,childVersionNumber:p.childVersionNumber})):[])]);
}
