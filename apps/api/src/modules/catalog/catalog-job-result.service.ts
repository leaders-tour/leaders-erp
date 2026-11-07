import type {Prisma} from '@prisma/client';
import {z} from 'zod';
import {bulkInputSchema,bulkSourceKind,bulkFields,csvFieldLabels,csvWrite} from '@tour/validation';
import {DomainError} from '../../lib/errors';
import {bulkPlan} from './catalog-bulk.service';
import {retryCsvPayload} from './catalog-csv.service';
import {retryCompositionPayload} from './catalog-composition.service';
import {bindFieldRows,fieldPlace} from './catalog-field-jobs.service';
import {CatalogTelemetryService} from './catalog-telemetry.service';
import {canonical,hash} from './catalog-version.service';
import type {CatalogResolvedActor} from './catalog-command.types';

type Tx=Prisma.TransactionClient;
const object=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const str=(v:unknown)=>typeof v==='string'?v:null;
const num=(v:unknown)=>typeof v==='number'?v:null;
const resolved=new Set(['SUCCEEDED','UNCHANGED','CONDITION_SKIPPED','FAILED','DEPENDENCY_BLOCKED']);
const successful=new Set(['SUCCEEDED','UNCHANGED']);
export const managedJobOps=new Set(['BULK_SOURCE_ROW','CSV_SOURCE_ROW','COMPOSITION_APPLY','GPS_IMPORT','GPS_SAMPLE_PLACE','FIELD_PLACE_ROW','FIELD_ROUTE_ROW']);
export function mayRunCatalogRows(actor:CatalogResolvedActor,rows:Array<{operation:string}>){
 return ['ADMIN','SYSTEM'].includes(actor.role)||actor.role==='STAFF'&&rows.length>0&&(rows.every(r=>r.operation==='GPS_SAMPLE_PLACE')||rows.every(r=>r.operation==='USAGE_APPLY_ROW'));
}
function fail(code:string,message:string):never{throw new DomainError(code,message);}
async function load(tx:Tx,id:string,actor:CatalogResolvedActor){
 const job=await tx.catalogJob.findUnique({where:{id},include:{rows:{orderBy:[{createdAt:'asc'},{id:'asc'}]}}});
 if(!job||job.actorKey!==actor.key||!job.rows.length||job.rows.some(r=>!managedJobOps.has(r.operation))||!mayRunCatalogRows(actor,job.rows))fail('NOT_FOUND','조회할 수 있는 작업이 없습니다.');
 const receipts=await tx.catalogCommandRequest.findMany({where:{actorKey:actor.key,requestId:{in:job.rows.map(r=>r.requestId)}},select:{id:true,requestId:true,operation:true,status:true,result:true,errorCode:true,errorMessage:true}});
 const inherited=new Set(job.retryOfId?(await tx.catalogJobRow.findMany({where:{jobId:job.retryOfId},select:{requestId:true}})).map(r=>r.requestId):[]);
 const next=await tx.catalogJob.findFirst({where:{retryOfId:id,actorKey:actor.key},select:{id:true},orderBy:{createdAt:'desc'}});
 return {job,next,rows:job.rows.map(row=>{
  const receipt=receipts.find(c=>c.requestId===row.requestId&&c.operation===row.operation);
  // An interrupted worker may leave a committed receipt behind a pending row.
  const status=receipt&&resolved.has(receipt.status)?receipt.status:successful.has(row.status)?'RESULT_UNKNOWN':row.status==='RUNNING'&&(!job.leaseExpiresAt||job.leaseExpiresAt<=new Date())?'RESULT_UNKNOWN':row.status;
  return {...row,status,receipt,inherited:inherited.has(row.requestId)};
 })};
}
const operationLabel:Record<string,string>={BULK_SOURCE_ROW:'원본 일괄 수정',CSV_SOURCE_ROW:'CSV 원본',COMPOSITION_APPLY:'중첩 구성 파일',GPS_IMPORT:'프로젝트 방문 가져오기',GPS_SAMPLE_PLACE:'표본 장소 보정',FIELD_PLACE_ROW:'방문·표본 장소',FIELD_ROUTE_ROW:'인접 방문 경로'};
const statusLabel:Record<string,string>={SUCCEEDED:'성공',UNCHANGED:'동일',CONDITION_SKIPPED:'제외',FAILED:'실패',DEPENDENCY_BLOCKED:'선행 실패로 미처리',PENDING:'미처리',RUNNING:'처리 중',RESULT_UNKNOWN:'결과 확인 중'};
function rowName(operation:string,p:Record<string,unknown>){
 const input=object(p.input),row=object(p.row),v=object(row.values);
 return str(p.name)||str(v.name)||str(object(Array.isArray(input.creates)?input.creates[0]:null).name)||str(input.filename)||str(object(p.values).name)||str(p.entityId)||str(p.placeId)||str(p.occurrenceId)||operationLabel[operation]!;
}
async function frozenName(tx:Tx,operation:string,p:Record<string,unknown>){
 if(operation==='BULK_SOURCE_ROW'){
  const input=bulkInputSchema.parse(p.input),target=input.targets[0];
  if(target){
   const v=await tx.catalogContentVersion.findUnique({where:{sourceKind_sourceEntityId_number:{sourceKind:bulkSourceKind(input.kind),sourceEntityId:target.id,number:target.version}},select:{content:true}});
   const name=str(object(v?.content).name);if(name)return name;
  }
 }
 return rowName(operation,p);
}
export async function managedJobResult(tx:Tx,id:string,actor:CatalogResolvedActor){
 const {job,next,rows}=await load(tx,id,actor);
 const display=(await Promise.all(rows.map(async row=>{
  const p=object(row.payload),r=object(row.receipt?.result),v=object(object(p.row).values);
  const base={rowKey:row.rowKey,operation:row.operation,label:operationLabel[row.operation]!,name:str(r.name)??await frozenName(tx,row.operation,p),inherited:row.inherited,inputId:str(p.entityId)??str(p.placeId)??str(p.occurrenceId),status:row.status,note:str(p.reason),message:row.receipt?.errorMessage??str(r.message)??str(r.reason)??row.errorCode,requestId:row.requestId,commandId:row.receipt?.id??(resolved.has(row.status)?row.commandId:null),id:null as string|null,version:null as number|null,line:num(object(p.row).line),newKey:str(v.newKey),kind:str(r.kind)??(row.operation==='FIELD_PLACE_ROW'?'PLACE':row.operation==='FIELD_ROUTE_ROW'?'ROUTE':null)??str(object(p.input).kind)??str(object(p.row).kind)};
  if(!successful.has(row.status))return [base];
  if(row.operation==='COMPOSITION_APPLY'&&Array.isArray(r.results)){
   const applied=r.results.map(raw=>{const x=object(raw);return {...base,rowKey:row.rowKey+'/'+String(x.key),name:str(x.name)??base.name,inputId:x.status==='NEW'?null:str(x.id),id:str(x.id),version:num(x.version),line:num(x.rowNumber),newKey:str(x.key),kind:str(x.kind),status:x.status==='UNCHANGED'?'UNCHANGED':'SUCCEEDED'};});
   return [...applied,...(Array.isArray(r.excluded)?r.excluded.map(raw=>{const x=object(raw);return {...base,rowKey:row.rowKey+'/excluded-'+String(x.rowNumber),name:str(x.key)??base.name,line:num(x.rowNumber),status:'CONDITION_SKIPPED',message:'이번 적용에서 제외한 구성 행'};}):[])];
  }
  if(row.operation==='GPS_IMPORT'&&Array.isArray(r.rows))return r.rows.map(raw=>{const x=object(raw);return {...base,rowKey:row.rowKey+'/'+String(x.id),name:'방문 근거',id:str(x.id),version:num(x.generation),status:x.status==='UNCHANGED'?'UNCHANGED':'SUCCEEDED',message:x.status==='UNCHANGED'?null:'근거 수집 · 판정 검토 필요'};});
  const s=object(r.source);return [{...base,id:str(r.id)??str(s.entityId),version:num(r.version)??num(s.currentVersionNumber),kind:base.kind??str(s.kind)}];
 }))).flat();
 const unsettled=rows.some(r=>!resolved.has(r.status)),blockedByLease=!!job.leaseExpiresAt&&job.leaseExpiresAt>new Date();
 const failed=rows.filter(r=>r.status==='FAILED'||r.status==='DEPENDENCY_BLOCKED');
 const status=unsettled?job.status:failed.length?rows.some(r=>successful.has(r.status))?'PARTIAL':'FAILED':rows.some(r=>r.status==='CONDITION_SKIPPED')?'COMPLETED_WITH_SKIPS':'SUCCEEDED';
 return {id,previousId:job.retryOfId,nextId:next?.id??null,status,rows:display,retainedCount:display.filter(r=>r.inherited).length,counts:Object.fromEntries(Object.keys(statusLabel).map(k=>[k,display.filter(r=>r.status===k).length])),canResume:!blockedByLease&&job.rows.some(r=>!resolved.has(r.status)),canRetry:!next&&!unsettled&&!blockedByLease&&failed.length>0};
}
export async function managedJobCsv(tx:Tx,id:string,actor:CatalogResolvedActor,reviewOnly:boolean){
 const result=await managedJobResult(tx,id,actor);
 const rows=reviewOnly?result.rows.filter(r=>!successful.has(r.status)&&r.status!=='CONDITION_SKIPPED'):result.rows;
 return {filename:`작업-${id}-${reviewOnly?'검토':'결과'}.csv`,text:csvWrite([['작업 ID','이전 작업 ID','행 키','작업 종류','자료','입력 ID','파일 줄','임시 키','처리 구분','결과','처리 사유','변경 메모','실제 저장 ID','저장 버전/근거 세대','요청 ID','기록 ID'],...rows.map(r=>[id,result.previousId,r.rowKey,r.label,r.name,r.inputId,r.line,r.newKey,r.inherited?'기존 기록 유지':'이 작업',statusLabel[r.status]??r.status,r.message,r.note,r.id,r.version,r.requestId,r.commandId])])};
}
const retrySchema=z.object({jobId:z.string().min(1).max(191),edits:z.array(z.object({rowKey:z.string().min(1).max(80),values:z.record(z.union([z.string().max(200000),z.number().finite(),z.null()])).default({})}).strict()).min(1).max(100),reason:z.string().trim().min(1).max(500)}).strict();
const field=(key:string,label:string,value:unknown,type='text')=>({key,label,value:typeof value==='number'||typeof value==='string'?value:null,type});
export async function managedRetryOptions(tx:Tx,id:string,actor:CatalogResolvedActor){
 const {job,next,rows}=await load(tx,id,actor);
 if(next||rows.some(r=>!resolved.has(r.status))||job.leaseExpiresAt&&job.leaseExpiresAt>new Date())return [];
 return Promise.all(rows.filter(r=>r.status==='FAILED'||r.status==='DEPENDENCY_BLOCKED').map(async r=>{
  const p=object(r.payload),input=object(p.input),v=object(object(p.row).values);
  let fields:ReturnType<typeof field>[]=[];
  if(r.operation==='BULK_SOURCE_ROW'){
   const d=bulkInputSchema.parse(input);
   fields=d.action==='CREATE'?[field('name','이름',d.creates[0]?.name),...Object.entries(d.createValues).map(([k,v])=>field('create:'+k,k,v,typeof v==='number'?'number':'text'))]:d.changes.map(c=>field(c.key,bulkFields[d.kind].find(f=>f.key===c.key)?.label??c.key,c.value,bulkFields[d.kind].find(f=>f.key===c.key)?.type??'text'));
  }else if(r.operation==='CSV_SOURCE_ROW')fields=Object.entries(v).filter(([k])=>!['formatVersion','kind','mode','id','newKey','version','revision'].includes(k)).map(([k,x])=>field(k,csvFieldLabels[k]??k,x));
  else if(r.operation==='COMPOSITION_APPLY')fields=[field('text','구성 CSV 내용',input.text,'multiline')];
  else if(r.operation==='GPS_SAMPLE_PLACE'&&!p.placeId)fields=[field('name','새 장소 이름',object(p.values).name)];
  else if(r.operation==='FIELD_ROUTE_ROW')fields=[field('name','경로 이름',p.name)];
  else if(r.operation==='FIELD_PLACE_ROW'&&!p.reuse){const values=object(p.values);fields=[...(!p.placeId?[field('name','장소 이름',p.name)]:[]),field('latitude','위도',values.latitude,'number'),field('longitude','경도',values.longitude,'number'),field('visitRadiusM','반경(m)',values.visitRadiusM,'number')];}
  return {rowKey:r.rowKey,label:operationLabel[r.operation],name:await frozenName(tx,r.operation,p),fields,dependsOn:r.dependsOn};
 }));
}
export async function managedRetryPlan(tx:Tx,raw:unknown,actor:CatalogResolvedActor){
 const d=retrySchema.parse(raw),{job,next,rows}=await load(tx,d.jobId,actor),options=await managedRetryOptions(tx,d.jobId,actor);
 if(next||!options.length)fail('CONFLICT','기존 작업의 결과 또는 이미 생성된 재처리 작업을 확인해주세요.');
 if(new Set(d.edits.map(r=>r.rowKey)).size!==d.edits.length)fail('VALIDATION_FAILED','같은 행을 두 번 선택할 수 없습니다.');
 const prepared=[];const preview=[];
 for(const edit of d.edits){
  const original=rows.find(r=>r.rowKey===edit.rowKey),option=options.find(r=>r.rowKey===edit.rowKey);
  if(!original||!option||Object.keys(edit.values).some(k=>!option.fields.some(f=>f.key===k)))fail('VALIDATION_FAILED','실패 행의 허용된 값만 수정할 수 있습니다.');
  const dependencies=(original.dependsOn as string[]).filter(k=>!successful.has(rows.find(r=>r.rowKey===k)?.status??''));
  if(dependencies.some(k=>!d.edits.some(r=>r.rowKey===k)))fail('DEPENDENCY_FAILED','실패한 선행 행도 함께 선택해주세요.');
  const old=object(original.payload);let payload:Record<string,unknown>,comparison:unknown;
  if(original.operation==='BULK_SOURCE_ROW'){
   const input=bulkInputSchema.parse(old.input);const beforeBasis=input.targets[0];input.reason=d.reason;
   if(beforeBasis){const source=await tx.catalogContentSource.findUnique({where:{kind_entityId:{kind:bulkSourceKind(input.kind),entityId:beforeBasis.id}}});if(!source?.currentVersionNumber)fail('NOT_FOUND','기존 수정 대상이 없습니다.');input.targets=[{id:beforeBasis.id,version:source.currentVersionNumber,revision:source.revision}];}
   if(input.creates[0]&&Object.hasOwn(edit.values,'name'))input.creates[0].name=String(edit.values.name??'');
   for(const c of input.changes)if(Object.hasOwn(edit.values,c.key))c.value=edit.values[c.key]!;
   for(const [k,v]of Object.entries(edit.values))if(k.startsWith('create:'))input.createValues[k.slice(7)]=v;
   const plan=await bulkPlan(tx,input,actor),r=plan.rows[0]!;if(!('rowHash'in r))fail('REVIEW_REQUIRED',r.message??'원본 값 오류');
   payload={...old,input,reason:d.reason,rowHash:r.rowHash};comparison={beforeBasis,currentBasis:input.targets[0],before:r.before,after:r.after,status:r.status};
  }else if(original.operation==='CSV_SOURCE_ROW'){
   ({payload,comparison}=await retryCsvPayload(tx,old,edit.values,d.reason,actor));
  }else if(original.operation==='COMPOSITION_APPLY'){
   ({payload,comparison}=await retryCompositionPayload(tx,old,edit.values.text,d.reason,actor));
  }else if(original.operation==='FIELD_ROUTE_ROW'){
   payload={...old,...edit.values,reason:d.reason};if(!str(payload.name)?.trim()||String(payload.name).length>120)fail('VALIDATION_FAILED','경로 이름을 1~120자로 입력해주세요.');
   comparison={before:old.name,after:payload.name};
  }else if(original.operation==='FIELD_PLACE_ROW'){
   const {name,...values}=edit.values;
   const placeId=str(old.placeId),head=placeId?await tx.catalogContentSource.findUnique({where:{kind_entityId:{kind:'PLACE',entityId:placeId}}}):null;
   if(placeId&&!head?.currentVersionNumber)fail('NOT_FOUND','기존 장소가 없습니다.');
   payload={...old,reason:d.reason,version:head?.currentVersionNumber??null,name:name??old.name,values:{...object(old.values),...values}};
   const {referenceStamp,...current}=await fieldPlace(tx,payload,actor,true);payload.referenceStamp=referenceStamp;comparison={previousVersion:old.version,current};
  }else{
   ({payload,comparison}=await new CatalogTelemetryService(tx).jobRetryInput(original.operation,old,edit.values,d.reason,actor));
  }
  prepared.push({rowKey:edit.rowKey,operation:original.operation,payload,dependsOn:dependencies,commandId:original.receipt?.status==='FAILED'?original.receipt.id:null});
  preview.push({rowKey:edit.rowKey,name:option.name,label:option.label,comparison});
 }
 const carried=rows.filter(r=>!d.edits.some(e=>e.rowKey===r.rowKey));
 return {jobId:job.id,prepared,preview,carried,planHash:hash(canonical({id:job.id,prepared}))};
}
export async function createManagedRetry(tx:Tx,raw:unknown,actor:CatalogResolvedActor){
 const {input,planHash}=z.object({input:retrySchema,planHash:z.string().length(64),reason:z.string()}).strict().parse(raw);
 const p=await managedRetryPlan(tx,input,actor);if(p.planHash!==planHash)fail('STALE_PREVIEW','재처리 대상이나 기준이 변경되었습니다. 다시 검증해주세요.');
 const {createCatalogJob}=await import('./catalog-job.service');
 const job=await createCatalogJob(tx,actor,{rows:p.prepared.map(({commandId:_commandId,...r})=>r)},{retryOfId:p.jobId,managed:true});
 await bindFieldRows(tx,job.id,p.prepared);
 if(p.carried.length)await tx.catalogJobRow.createMany({data:p.carried.map(r=>({jobId:job.id,rowKey:r.rowKey,requestId:r.requestId,operation:r.operation,payload:canonical(r.payload),dependsOn:canonical(r.dependsOn),condition:r.condition===null?undefined:canonical(r.condition),status:r.status,commandId:r.receipt?.id??r.commandId,errorCode:r.receipt?.errorCode??r.errorCode}))});
 for(const r of p.prepared)if(r.commandId)await tx.catalogJobRow.update({where:{jobId_rowKey:{jobId:job.id,rowKey:r.rowKey}},data:{commandId:r.commandId}});
 return {id:job.id,retryOfId:p.jobId,_command:{status:'SUCCEEDED',changed:true}};
}
export async function createTelemetryJob(tx:Tx,raw:unknown,actor:CatalogResolvedActor){
 const d=z.object({operation:z.enum(['GPS_IMPORT','GPS_SAMPLE_PLACE']),input:z.record(z.unknown()),reason:z.string().trim().min(1).max(500)}).strict().parse(raw);
 if(!mayRunCatalogRows(actor,[d]))fail('FORBIDDEN','이 방문 작업을 실행할 권한이 없습니다.');
 const payload={...d.input,reason:d.reason};
 await new CatalogTelemetryService(tx).validateJobInput(d.operation,payload,actor);
 const {createCatalogJob}=await import('./catalog-job.service');
 const job=await createCatalogJob(tx,actor,{rows:[{rowKey:d.operation==='GPS_IMPORT'?'visit-import':'sample-place',operation:d.operation,payload,dependsOn:[]}]},{managed:true});
 return {id:job.id};
}
