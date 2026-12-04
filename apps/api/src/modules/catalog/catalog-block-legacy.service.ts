import {randomUUID,createHash} from 'node:crypto';
import type {Prisma} from '@prisma/client';
import {z} from 'zod';
import {newBlockTime,blockTimeSchema,type BlockTime,createElementQuantityEvaluator,convertCatalogUnit,blockSourceClockLocked} from '@tour/validation';
import {DomainError} from '../../lib/errors';
import {CatalogVersionService,canonical,hash} from './catalog-version.service';
import {CatalogPinnedService,pinnedPlacementInput,effectivePinnedField} from './catalog-pinned.service';
import {saveBlockTime} from './catalog-block-time.service';
import type {CatalogResolvedActor} from './catalog-command.types';
const input=z.object({entityId:z.string().min(1).max(191),expectedVersionNumber:z.number().int().positive()}).strict();
const uuid=(s:string)=>{const h=createHash('sha256').update(s).digest('hex');return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;};
/** Reconstruct a proposal from archived rows; raw legacy links use explicit latest-at-review versions. No writes. */
export async function previewLegacyBlock(tx:Prisma.TransactionClient,raw:unknown){
 const d=input.parse(raw),source=await new CatalogVersionService(tx).getSource('BLOCK',d.entityId);
 if(!source?.currentVersion||source.currentVersionNumber!==d.expectedVersionNumber||!source.legacyBaseMatchesCurrent)throw new DomainError('CONFLICT','기존 블록 기준이 달라졌습니다. 블록 목록에서 다시 열어 확인해주세요.');
 const origin=source.currentVersion,content=origin.content as Record<string,unknown>;
 if(content.blockTime!==undefined&&content.shape==='DAY')throw new DomainError('VALIDATION_FAILED','새 시간표 블록은 기존 편집기에서 수정해주세요.');
 const definition:BlockTime={...newBlockTime(),dayCount:Math.max(1,Number(content.dayCount??1))};
 const placements:Array<{clientKey:string;placementId:null;role:'BLOCK_ELEMENT';childKind:'ELEMENT';childEntityId:string;childVersionNumber:number;dayOffset:number;fromKey:null;toKey:null;fields:ReturnType<typeof pinnedPlacementInput>[number]['fields']}>=[];
 const rows:Array<{path:string;name:string;id:string;version:number|null;day:number;oldTime:string;proposedTime:string;warning:string}>=[],blockers:string[]=[],basis:unknown[]=[];
 let count=0;
 async function walk(id:string,version:number,offset:number,path:string[],ancestors:Set<string>):Promise<number>{
  const key=id+':'+version;if(ancestors.has(key)||path.length>12||++count>200)throw new DomainError('LIMIT_EXCEEDED','기존 블록의 순환·구성 한도를 확인해주세요.');
  const v=await tx.catalogContentVersion.findUniqueOrThrow({where:{sourceKind_sourceEntityId_number:{sourceKind:'BLOCK',sourceEntityId:id,number:version}}}),c=v.content as Record<string,unknown>;
  basis.push([id,version,v.contentHash]);
  const pinned=await tx.catalogVersionPlacement.findMany({where:{ownerKind:'BLOCK',ownerEntityId:id,parentVersionNumber:version},include:{fields:{orderBy:{fieldKey:'asc'}}},orderBy:{orderIndex:'asc'}});
  const next=new Set(ancestors);next.add(key);
  if(c.shape==='SET'){
   if(pinned.some(p=>p.dayOffset!==0))blockers.push('블록SET에 명시된 날짜 오프셋이 있습니다. 순차 변환으로 덮어쓰지 않고 여정에서 연결해주세요.');
   if(pinned.some(p=>p.fields.length))blockers.push('블록SET 배치에 개별값이 있습니다. 이를 버리지 않도록 기존 사용 범위를 먼저 검토해주세요.');
   const members=v.schemaVersion===2?pinned.map(p=>({id:p.childEntityId,version:p.childVersionNumber,key:p.placementId})):((c.setItems??[]) as Array<{memberBlockId:string;id:string}>).map(p=>({id:p.memberBlockId,version:null,key:p.id}));
   let day=offset;for(const m of members){const h=m.version===null?await tx.catalogContentSource.findUnique({where:{kind_entityId:{kind:'BLOCK',entityId:m.id}}}):null;const n=m.version??h?.currentVersionNumber;
    if(!n){blockers.push('하위 블록의 기준 버전을 먼저 기록해주세요.');rows.push({path:[...path,m.key].join(' / '),name:'기준 미기록 블록',id:m.id,version:null,day:day+1,oldTime:'기존 순서',proposedTime:'미정',warning:'변환 차단'});continue;}
    basis.push(['selection',m.id,n,h?.revision]);day+=await walk(m.id,n,day,[...path,m.key],next);
   }return Math.max(Number(c.dayCount??1),day-offset);
  }
  const saved=blockTimeSchema.safeParse(c.blockTime);
  if(saved.success&&(saved.data.timezone!==definition.timezone||saved.data.baseDate!==null))blockers.push('하위 블록의 시간대·실제 기준 날짜를 변환 과정에서 바꾸지 않습니다. 여정에서 원본 블록을 연결해주세요.');
  if(saved.success&&(saved.data.groups||saved.data.resources||saved.data.movement||saved.data.analysis||Object.keys(saved.data.applications??{}).length))blockers.push('하위 블록에 조·자원·분석 또는 하위 활동 수정값이 있습니다. 이를 평탄화하지 말고 여정에서 원본 블록을 연결해주세요.');
  const legacy=(c.placements??[]) as Array<{id:string;elementId:string;dayIndex:number;startLabel:string|null}>;
  const links=v.schemaVersion===2?pinned.map(p=>({id:p.placementId,elementId:p.childEntityId,version:p.childVersionNumber,day:p.dayOffset+1,start:(()=>{const f=p.fields.find(f=>f.fieldKey==='START_TIME');const value=f?effectivePinnedField(f).value:null;return typeof value==='number'&&Number.isInteger(value)&&value>=0&&value<1440?String(Math.floor(value/60)).padStart(2,'0')+':'+String(value%60).padStart(2,'0'):null;})(),fields:pinnedPlacementInput([p])[0]!.fields})):legacy.map(p=>({id:p.id,elementId:p.elementId,version:null,day:p.dayIndex,start:p.startLabel,fields:[]}));
  const eventIds=new Map(saved.success?saved.data.events.map(e=>[e.executionId,uuid(JSON.stringify([...path,e.placementKey]))]):[]);
  for(const p of links){
   const h=p.version===null?await tx.catalogContentSource.findUnique({where:{kind_entityId:{kind:'ELEMENT',entityId:p.elementId}},include:{currentVersion:true}}):null,n=p.version??h?.currentVersionNumber;
   const v=n?await tx.catalogContentVersion.findUnique({where:{sourceKind_sourceEntityId_number:{sourceKind:'ELEMENT',sourceEntityId:p.elementId,number:n}}}):null,ec=(v?.content??{}) as Record<string,unknown>;
   const label=String(ec.name??'기준 미기록 요소'),key=uuid(JSON.stringify([...path,p.id])),prior=saved.success?saved.data.events.find(e=>e.placementKey===p.id):null;
   const validClock=typeof p.start==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(p.start);
   const oldTime=prior?'기존 구조화 시각':p.start??'미정';
   rows.push({path:[...path,p.id].join(' / '),name:label,id:p.elementId,version:n??null,day:offset+p.day,oldTime,proposedTime:validClock?p.start!:'미정 또는 기존 연결 유지',warning:(p.version===null?'검토 시점 원본 버전을 새로 고정':'고정 원본 유지')+(h?.usageStatus==='INACTIVE'?' · 사용 중지 원본 보존':'')});
   if(!n||!v){blockers.push(label+': 고정할 요소 버전이 없습니다.');continue;}
   basis.push([p.elementId,n,v.contentHash,h?.revision]);
   try{const tree=await new CatalogPinnedService(tx).resolve('ELEMENT',p.elementId,n);if(tree.nodes.some(n=>blockSourceClockLocked(n.content)))blockers.push(label+': 고정 운행편의 기준 시각을 먼저 검토해주세요.');if(tree.issues.some(i=>i.code==='UNPINNED_COMPOSITION'))blockers.push(label+': 하위 요소 세트의 버전 구성을 먼저 고정해주세요.');}catch{blockers.push(label+': 하위 구성의 고정 조회를 확인해주세요.');}
   const fields=(ec.elementDefinition as {fields?:Record<string,unknown>}|undefined)?.fields??{},duration=createElementQuantityEvaluator(fields)('duration');let minutes:number|null=null;
   if(['VALUE','ZERO'].includes(duration.state)&&duration.amount!==null&&duration.unit){try{const m=convertCatalogUnit(duration.amount,duration.unit,'MIN');if(Number.isInteger(m)&&m<=43200)minutes=m;}catch{/* Leave unsupported quantities unknown. */}}
   const shift=(point:BlockTime['events'][number]['start']):BlockTime['events'][number]['start']=>point.mode==='FIXED'?{...point,day:point.day+offset}:point.mode==='RELATIVE'?{...point,anchorExecutionId:eventIds.get(point.anchorExecutionId)??point.anchorExecutionId}:point;
   definition.events.push(prior?{...prior,placementKey:key,executionId:eventIds.get(prior.executionId)!,start:shift(prior.start),end:shift(prior.end),previousTiming:undefined}:{placementKey:key,executionId:key,start:validClock?{mode:'FIXED',day:offset+p.day,minute:Number(p.start!.slice(0,2))*60+Number(p.start!.slice(3))}:{mode:'FIXED',day:offset+p.day,minute:null},end:{mode:'UNSET'},durationMinutes:minutes});
   placements.push({clientKey:key,placementId:null,role:'BLOCK_ELEMENT',childKind:'ELEMENT',childEntityId:p.elementId,childVersionNumber:n,dayOffset:offset+p.day-1,fromKey:null,toKey:null,fields:p.fields});
  }
  return Number(c.dayCount??1);
 }
 const days=await walk(d.entityId,d.expectedVersionNumber,0,[],new Set());definition.dayCount=Math.max(definition.dayCount,days);
 if(definition.dayCount>30||placements.length>200)blockers.push('변환 결과가 30일·200배치 한도를 넘습니다.');
 if(!placements.length)blockers.push('변환할 고정 요소가 없습니다.');
 const token=hash(canonical([origin.contentHash,basis,definition,placements,rows]));
 return {entityId:d.entityId,expectedVersionNumber:d.expectedVersionNumber,name:String(content.name??'기존 블록')+' · 변환',definition,placements,rows,blockers:[...new Set(blockers)],token,shape:String(content.shape),notice:'기존 블록SET은 구성 순서대로 일차를 이어 붙인 변환안입니다. 미정 시간은 그대로 두고 순서·일차·숨은 하위 구성을 확인한 뒤 별도 블록으로 저장합니다.'};
}
const convertSchema=input.extend({kind:z.literal('BLOCK'),token:z.string().length(64),name:z.string().trim().min(1).max(120),reason:z.string().trim().min(1).max(500),reviewed:z.literal(true)}).strict();
export async function convertLegacyBlock(tx:Prisma.TransactionClient,raw:unknown,actor:CatalogResolvedActor){
 const d=convertSchema.parse(raw),proposal=await previewLegacyBlock(tx,{entityId:d.entityId,expectedVersionNumber:d.expectedVersionNumber});
 if(proposal.token!==d.token)throw new DomainError('CONFLICT','변환 근거가 바뀌었습니다. 하위 원본을 다시 비교해주세요.');
 if(proposal.blockers.length)throw new DomainError('REVIEW_REQUIRED',proposal.blockers.join(' · '));
 // Create a new identity; the original native row, archives and all existing references remain untouched.
 return saveBlockTime(tx,{kind:'BLOCK',entityId:null,expectedVersionNumber:null,name:d.name,definition:proposal.definition,placements:proposal.placements,reason:d.reason},actor,{origin:{sourceKind:'BLOCK',sourceEntityId:d.entityId,sourceVersion:d.expectedVersionNumber,token:d.token,rows:proposal.rows,conversionId:randomUUID()},reference:{fieldPath:'legacyConversion.source',referenceKind:'BLOCK',referenceEntityId:d.entityId,referenceVersionNumber:d.expectedVersionNumber}});
}
