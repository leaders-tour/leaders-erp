import {assertElementSetReady} from './catalog-set.service';
import type {CatalogContentVersion,CatalogVersionReference,Prisma,PrismaClient} from '@prisma/client';
import {z} from 'zod';
import {analyzeElementDefinition,elementReferenceSelections,confirmedPlaceLocale,type ElementLocaleReference,type ElementFields,type ReferenceValue} from '@tour/validation';
import {DomainError} from '../../lib/errors';
const schema=z.object({entityId:z.string().min(1).max(191).nullable(),expectedVersionNumber:z.number().int().positive().nullable(),definition:z.unknown()}).strict();
export async function elementValueAnalysis(tx:Prisma.TransactionClient|PrismaClient,input:unknown,options:{pinned?:boolean}={}){
 const parsed=schema.safeParse(input);if(!parsed.success)throw new DomainError('VALIDATION_FAILED','값 검사 대상·기준 버전을 확인해주세요.');
 const {entityId,expectedVersionNumber,definition}=parsed.data;
 let source=entityId?await tx.catalogContentSource.findUnique({where:{kind_entityId:{kind:'ELEMENT',entityId}},include:{currentVersion:true}}):null;
 if(options.pinned&&entityId&&expectedVersionNumber){const version=await tx.catalogContentVersion.findUnique({where:{sourceKind_sourceEntityId_number:{sourceKind:'ELEMENT',sourceEntityId:entityId,number:expectedVersionNumber}}});if(!version)throw new DomainError('NOT_FOUND','사용본의 고정 요소 버전이 없습니다.');if(source)source={...source,currentVersionNumber:expectedVersionNumber,currentVersion:version};}
 if((source?.currentVersionNumber??null)!==expectedVersionNumber||entityId&&!source?.currentVersion)throw new DomainError('CONFLICT','값 검사 기준 버전이 바뀌었습니다. 초안을 유지하고 다시 조회해주세요.');
 const refs=source?await tx.catalogVersionReference.findMany({where:{ownerKind:'ELEMENT',ownerEntityId:entityId!,ownerVersionNumber:expectedVersionNumber!}}):[];
 return evaluateElementVersion(tx,definition,source?.currentVersion??null,refs);
}
export async function evaluateElementVersion(tx:Prisma.TransactionClient,definition:unknown,version:CatalogContentVersion|null,refs:CatalogVersionReference[]){
 const fields=(definition&&typeof definition==='object'?(definition as {fields?:ElementFields}).fields:{})??{};
 const positions:Record<string,ElementLocaleReference>={};
 let route:{id:string;version:number;content:Record<string,unknown>}|null=null;
 for(const ref of elementReferenceSelections(fields)){
  const key=ref.fieldPath.split('.').at(-1)!;
  if(['PLACE','REGION','ROUTE'].includes(ref.kind)){
   const retained=refs.find(row=>row.fieldPath===ref.fieldPath&&row.referenceKind===ref.kind&&row.referenceEntityId===ref.id);
   const head=retained?null:await tx.catalogContentSource.findUnique({where:{kind_entityId:{kind:ref.kind as 'PLACE'|'REGION'|'ROUTE',entityId:ref.id}}});
   const number=retained?.referenceVersionNumber??(head?.usageStatus==='ACTIVE'?head.currentVersionNumber:null);
   const version=number?await tx.catalogContentVersion.findUnique({where:{sourceKind_sourceEntityId_number:{sourceKind:ref.kind as 'PLACE'|'REGION'|'ROUTE',sourceEntityId:ref.id,number}}}):null;
   const content=version?.content as Record<string,unknown>|undefined;
   positions[key]={exists:!!version,id:ref.id,...(version?{version:version.number}:{}),...(content?{name:typeof content.name==='string'?content.name:undefined,...(ref.kind==='PLACE'?confirmedPlaceLocale(content):ref.kind==='REGION'?{country:typeof content.country==='string'&&content.country.trim()?content.country:null}:{})}:{})};
   if(key==='routeId'&&version)route={id:ref.id,version:version.number,content:version.content as Record<string,unknown>};
  }else{
   const old=(version?.content as {elementReferenceEvidence?:Record<string,{id?:string;accommodationId?:string}>}|undefined)?.elementReferenceEvidence?.[ref.fieldPath];
   const exists=ref.kind==='ACCOMMODATION'?Boolean(old?.id===ref.id||await tx.accommodation.findUnique({where:{id:ref.id},select:{id:true}})):Boolean(old?.id===ref.id&&old.accommodationId===fields.accommodationId||await tx.accommodationOption.findFirst({where:{id:ref.id,accommodationId:typeof fields.accommodationId==='string'?fields.accommodationId:'missing'},select:{id:true}}));
   positions[key]={exists,id:ref.id};
  }
 }
 const reference=(rule:string):ReferenceValue=>{
  if(rule==='ROUTE_DURATION'||rule==='ROUTE_DISTANCE'){
   const field=rule==='ROUTE_DURATION'?'averageTravelHours':'averageDistanceKm',unit=rule==='ROUTE_DURATION'?'HOUR':'KM';
   if(!fields.routeId)return {state:'REFERENCE_CONFIGURED',unit,origin:{kind:'PLACEMENT_RULE',field:rule},message:'경로를 실제 배치에서 선택하면 값을 가져옵니다.'};
   if(!route)return {state:'MISSING_DATA',unit,origin:{kind:'PLACEMENT_RULE',field:rule},message:'선택한 경로의 고정 버전을 찾을 수 없습니다.'};
   const amount=route.content[field];return {state:amount==null?'MISSING_DATA':typeof amount==='number'&&Number.isFinite(amount)?'VALUE':'CALCULATION_ERROR',...(typeof amount==='number'?{amount}:{}),unit,origin:{kind:'PINNED_CATALOG',id:route.id,version:route.version,field},message:amount==null?'선택 경로에 해당 값이 없습니다.':`경로 v${route.version}의 ${field} 값을 사용했습니다.`};
  }
  return {state:'REFERENCE_CONFIGURED',origin:{kind:'PLACEMENT_RULE',field:rule},message:rule==='PARTICIPANT_COUNT'?'해당 배치 참여 인원에서 수량을 결정합니다.':'같은 참여자의 연결 일정에서 종료값을 결정합니다.'};
 };
 return analyzeElementDefinition(definition,{reference,positions,...(version?{source:{id:version.sourceEntityId,version:version.number}}:{})});
}
export async function assertElementReady(tx:Prisma.TransactionClient|PrismaClient,entityId:string,version:number,content:Record<string,unknown>){
 if(content.composition==='SET')return assertElementSetReady(tx as Prisma.TransactionClient,entityId,version,content);
 const analysis=await elementValueAnalysis(tx,{entityId,expectedVersionNumber:version,definition:content.elementDefinition});
 if(!analysis.ready)throw new DomainError('VALIDATION_FAILED','사용 준비 조건을 확인해주세요: '+analysis.issues.slice(0,6).map(issue=>issue.message).join(' · '));
}
