import type {Prisma} from '@prisma/client';
import {z} from 'zod';
import {DomainError} from '../../lib/errors';
import {catalogPolicy} from './catalog-policy';
import {catalogReferenceDescriptors} from './catalog-reference';
import {CatalogPlaceService,currentPlaceValues} from './catalog-place.service';
import {CatalogTelemetryService} from './catalog-telemetry.service';
import {createCatalogSource} from './catalog-create-source';
import {CatalogVersionService,canonical,hash} from './catalog-version.service';
import type {CatalogResolvedActor} from './catalog-command.types';
type Tx=Prisma.TransactionClient;
const id=z.string().min(1).max(191),name=z.string().trim().min(1).max(120),basis=z.number().int().positive().nullable();
const seed=z.object({sourceKey:id,name:z.string().max(120),startedAt:z.string().datetime({offset:true}).optional(),placeId:id.nullable(),version:basis,values:z.record(z.unknown()),reuse:z.boolean().default(false)}).strict();
const fieldInput=z.object({family:z.enum(['VISIT','SAMPLE']),projectId:id.nullable(),rows:z.array(seed).min(1).max(100),reason:z.string().trim().min(1).max(500)}).strict();
const fail=(message:string):never=>{throw new DomainError('REVIEW_REQUIRED',message);};
const object=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const pointValues=z.object({latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180),visitRadiusM:z.number().positive().max(10000).nullable().optional(),internalNote:z.string().max(2000).nullable().optional(),visitJudgmentType:z.enum(['STAY','PASS']).nullable().optional(),visitMinStayMinutes:z.number().nonnegative().nullable().optional()});
function admin(actor:CatalogResolvedActor){if(!['ADMIN','SYSTEM'].includes(actor.role))throw new DomainError('FORBIDDEN','프로젝트 방문·표본 일괄 작업은 관리자만 실행할 수 있습니다.');}
export async function fieldJobPlan(tx:Tx,raw:unknown,actor:CatalogResolvedActor){
 admin(actor);const d=fieldInput.parse(raw);
 if(new Set(d.rows.map(r=>r.sourceKey)).size!==d.rows.length)fail('같은 방문·표본을 두 번 선택할 수 없습니다.');
 const corrections=d.rows.filter(r=>r.placeId&&!r.reuse).map(r=>r.placeId);if(new Set(corrections).size!==corrections.length)fail('한 장소에 적용할 보정 표본은 한 개만 선택해주세요.');
 if(d.family==='VISIT'&&(!d.projectId||d.rows.some(r=>!r.startedAt||r.placeId&&!r.reuse)))fail('프로젝트 방문 시각·기존 장소 재사용을 확인해주세요.');
 if(d.family==='SAMPLE'&&d.rows.some(r=>r.reuse))fail('표본 작업은 신규 또는 기존 장소 보정입니다.');
 const sorted=d.family==='VISIT'?[...d.rows].sort((a,b)=>Date.parse(a.startedAt!)-Date.parse(b.startedAt!)):d.rows;
 const rows:Array<{rowKey:string;operation:string;payload:Record<string,unknown>;dependsOn:string[]}>=sorted.map((row,i)=>({rowKey:'place-'+(i+1),operation:'FIELD_PLACE_ROW',payload:{...row,family:d.family,projectId:d.projectId,reason:d.reason},dependsOn:[]}));
 if(d.family==='VISIT')for(let i=1;i<sorted.length;i++)rows.push({rowKey:'route-'+i,operation:'FIELD_ROUTE_ROW',payload:{name:`${sorted[i-1]!.name} → ${sorted[i]!.name}`.slice(0,120),fromRow:'place-'+i,toRow:'place-'+(i+1),reason:d.reason},dependsOn:['place-'+i,'place-'+(i+1)]});
 if(rows.length>(await catalogPolicy(tx)).maxBatchRows)fail('장소와 경로를 합한 작업 한도를 초과했습니다. 선택을 나눠주세요.');
 const comparisons=[];
 for(const r of rows.filter(r=>r.operation==='FIELD_PLACE_ROW')){const checked=await fieldPlace(tx,r.payload,actor,true);r.payload.referenceStamp=checked.referenceStamp;comparisons.push(checked);}
 const result={input:d,rows,comparisons};return {...result,planHash:hash(canonical(result))};
}
export async function bindFieldRows(tx:Tx,jobId:string,rows:Array<{rowKey:string;operation:string;payload:Record<string,unknown>}>){
 for(const r of rows)if(r.operation.startsWith('FIELD_'))await tx.catalogJobRow.update({where:{jobId_rowKey:{jobId,rowKey:r.rowKey}},data:{payload:canonical({...r.payload,jobId,rowKey:r.rowKey})}});
}
export async function createFieldJob(tx:Tx,raw:unknown,actor:CatalogResolvedActor){
 const d=z.object({input:fieldInput,planHash:z.string().length(64),reason:z.string()}).strict().parse(raw),p=await fieldJobPlan(tx,d.input,actor);
 if(p.planHash!==d.planHash)fail('방문·표본 기준이 변경되었습니다. 다시 비교해주세요.');
 const {createCatalogJob}=await import('./catalog-job.service'),job=await createCatalogJob(tx,actor,{rows:p.rows});
 await bindFieldRows(tx,job.id,p.rows);
 return {id:job.id};
}
async function draft(tx:Tx,kind:'PLACE'|'ROUTE',entityId:string,reason:string){
 const h=await tx.catalogContentSource.findUniqueOrThrow({where:{kind_entityId:{kind,entityId}}});
 return new CatalogVersionService(tx).updateLifecycle({kind,entityId,expectedRevision:h.revision,usageStatus:'INACTIVE',draftCompleteness:'INCOMPLETE',reason});
}
export async function fieldPlace(tx:Tx,raw:Record<string,unknown>,actor:CatalogResolvedActor,preview=false){
 admin(actor);
 const {family,reason,...rest}=raw,d=seed.parse(Object.fromEntries(Object.entries(rest).filter(([k])=>!['jobId','rowKey','projectId','referenceStamp'].includes(k)))),why=z.string().trim().min(1).max(500).parse(reason);
 const h=d.placeId?await tx.catalogContentSource.findUnique({where:{kind_entityId:{kind:'PLACE',entityId:d.placeId}},include:{currentVersion:true}}):null;
 if(d.placeId&&(!h?.currentVersion||h.currentVersionNumber!==d.version))fail('장소 기준 버전이 변경되었습니다. 다시 비교해주세요.');
 if(d.reuse){if(!h||h.usageStatus!=='ACTIVE'||h.draftCompleteness!=='READY')fail('사용 준비된 기존 장소를 선택해주세요.');return {referenceStamp:null,id:d.placeId,version:h!.currentVersionNumber,kind:'PLACE',name:object(h!.currentVersion?.content).name,message:'기존 장소 재사용',_command:{status:'UNCHANGED',changed:false}};}
 if(!d.placeId){const duplicate=await tx.catalogContentVersion.findFirst({where:{sourceKind:'PLACE',AND:[{content:{path:'$.coordinateProvenance.sourceId',equals:d.sourceKey}},{content:{path:'$.coordinateProvenance.origin',equals:family==='VISIT'?'VISIT':'SAMPLE'}}]},select:{sourceEntityId:true}});if(duplicate)fail('이 방문·표본에서 등록한 장소가 이미 있습니다. 기존 장소 '+duplicate.sourceEntityId+'를 확인해주세요.');}
 const point=pointValues.parse(d.values),old=object(h?.currentVersion?.content),regionId=d.values.regionId,accommodationId=d.values.accommodationId??null;
 const existingNote=typeof old.internalNote==='string'?old.internalNote:null,mergedNote=point.internalNote&&existingNote?.includes(point.internalNote)?existingNote:[existingNote,point.internalNote].filter(Boolean).join('\n')||null;
 const values=h?{...currentPlaceValues(old),latitude:point.latitude,longitude:point.longitude,...(point.internalNote!==undefined?{internalNote:mergedNote}:{})}:{
  name:name.parse(d.name),placeType:d.values.placeType,otherTypeLabel:d.values.otherTypeLabel??null,country:d.values.country,parentPlaceId:d.values.parentPlaceId??null,regionIds:regionId?[regionId]:[],accommodationId,lodgingRole:accommodationId?(d.values.placeType==='RESTAURANT'?'RESTAURANT':'REPRESENTATIVE'):null,latitude:point.latitude,longitude:point.longitude,displayName:null,internalNote:point.internalNote??null,classification:{mode:'DIRECT',parentId:null,parentVersion:null},countryOrigin:'DIRECT'};
 const payload={kind:'PLACE',entityId:d.placeId,expectedVersionNumber:d.version,values:{...values,coordinateProvenance:{origin:family==='VISIT'?'VISIT':'SAMPLE',sourceId:d.sourceKey,note:'선택한 현장 자료'}},reason:why};
 const radius=point.visitRadiusM,mode=(h?old.visitJudgmentType:point.visitJudgmentType)??'STAY',stay=mode==='PASS'?null:(h?old.visitMinStayMinutes:point.visitMinStayMinutes)??null;
 if(radius&&mode==='STAY'&&typeof stay!=='number')fail('반경을 적용하려면 체류 기준을 먼저 확인해주세요.');
 const references=catalogReferenceDescriptors(payload.values),heads=await Promise.all(references.map(r=>tx.catalogContentSource.findUnique({where:{kind_entityId:{kind:r.kind,entityId:r.id}},select:{currentVersionNumber:true,revision:true}})));
 const accommodation=typeof payload.values.accommodationId==='string'?await tx.accommodation.findUnique({where:{id:payload.values.accommodationId},select:{updatedAt:true}}):null;
 const referenceStamp=hash(canonical({references,heads,accommodation}));
 if(!preview&&raw.referenceStamp!==referenceStamp)fail('지역·상위 장소·숙소 기준이 바뀌었습니다. 다시 비교해주세요.');
 const service=new CatalogPlaceService(tx);
 if(preview){await service.save('PLACE_SAVE',payload,{validateOnly:true});return {referenceStamp,name:d.name,id:d.placeId,beforeVersion:d.version,from:{latitude:old.latitude??null,longitude:old.longitude??null},to:{latitude:point.latitude,longitude:point.longitude},radius:radius??null};}
 let saved=await service.save('PLACE_SAVE',payload);
 if(!saved?.entityId)fail('장소 저장 결과를 확인할 수 없습니다.');
 if(radius){const adjusted=await new CatalogTelemetryService(tx).rule({placeId:saved!.entityId,expectedVersion:saved!.currentVersionNumber,mode,radiusM:radius,minStayMinutes:stay,reason:why});saved=adjusted.source;}
 if(!d.placeId)saved=await draft(tx,'PLACE',saved!.entityId,why);
 const version=saved!.currentVersionNumber,id=saved!.entityId,changed=version!==d.version;
 return {referenceStamp,id,version,name:d.name,kind:'PLACE',_auditBefore:{id:d.placeId,version:d.version},_auditAfter:{id,version},_command:{status:changed?'SUCCEEDED':'UNCHANGED',changed},...(changed?{_followup:{kind:'REBUILD_DERIVATIONS',payload:{kind:'PLACE',entityId:id}}}:{})};
}
async function placeResult(tx:Tx,jobId:string,key:string,actor:CatalogResolvedActor){
 let current:string|null=jobId;
 for(let depth=0;current&&depth<100;depth++){
  const job:{actorKey:string;retryOfId:string|null}|null=await tx.catalogJob.findUnique({where:{id:current},select:{actorKey:true,retryOfId:true}});
  if(!job||job.actorKey!==actor.key)break;
  const row=await tx.catalogJobRow.findUnique({where:{jobId_rowKey:{jobId:current,rowKey:key}},include:{command:true}});
  if(row){const r=object(row.command?.result);if(row.operation==='FIELD_PLACE_ROW'&&['SUCCEEDED','UNCHANGED'].includes(row.status)&&typeof r.id==='string'&&typeof r.version==='number')return {id:r.id,version:r.version};break;}
  current=job.retryOfId;
 }
 throw new DomainError('DEPENDENCY_FAILED','앞선 방문의 실제 장소 저장 결과가 없습니다.');
}
export async function fieldRoute(tx:Tx,p:Record<string,unknown>,actor:CatalogResolvedActor){
 admin(actor);
 const d=z.object({jobId:id,rowKey:id,fromRow:id,toRow:id,name,reason:z.string().trim().min(1).max(500)}).strict().parse(p);
 const [from,to]=await Promise.all([placeResult(tx,d.jobId,d.fromRow,actor),placeResult(tx,d.jobId,d.toRow,actor)]);
 if(from.id===to.id)return {name:d.name,kind:'ROUTE',message:'출발·도착이 같은 장소',_command:{status:'CONDITION_SKIPPED',changed:false}};
 for(const t of [from,to]){const h=await tx.catalogContentSource.findUnique({where:{kind_entityId:{kind:'PLACE',entityId:t.id}}});if(h?.currentVersionNumber!==t.version)fail('선행 장소 버전이 변경되었습니다. 현재 장소로 새 경로를 검토해주세요.');}
 if(await tx.catalogRoute.findFirst({where:{fromPlaceId:from.id,toPlaceId:to.id}}))return {name:d.name,kind:'ROUTE',message:'같은 방향의 경로가 이미 있습니다.',_command:{status:'CONDITION_SKIPPED',changed:false}};
 const source=await createCatalogSource(tx,{kind:'ROUTE',values:{name:d.name,fromPlaceId:from.id,toPlaceId:to.id},reason:d.reason});if(!source?.entityId)fail('경로 결과를 확인할 수 없습니다.');
 const saved=await draft(tx,'ROUTE',source!.entityId,d.reason);
 return {id:saved!.entityId,version:saved!.currentVersionNumber,name:d.name,kind:'ROUTE',_auditAfter:{from,to,id:saved!.entityId,version:saved!.currentVersionNumber},_command:{status:'SUCCEEDED',changed:true}};
}
