import {effectiveSetApplications,setPathKey,setSourceMinutes} from '@tour/validation';
import { catalogReferenceDescriptors, retainedCatalogReferences, type CatalogReferenceInput } from './catalog-reference';
import { catalogPolicy } from './catalog-policy';
import type { CatalogContentVersion, CatalogSourceKind, Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { catalogRegionCreateSchema, catalogPlaceCreateSchema, catalogRouteCreateSchema,
  catalogElementCreateSchema, catalogBlockCreateSchema, catalogJourneyCreateSchema } from '@tour/validation';
import { DomainError, createValidationError } from '../../lib/errors';
import { canonical, hash } from './catalog-version.service';
import { CatalogPlacementService, type SaveCatalogPlacementsInput } from './catalog-placement.service';

const kind = z.enum(['REGION', 'PLACE', 'ROUTE', 'ELEMENT', 'BLOCK', 'JOURNEY']);
const identity = z.object({ kind, entityId: z.string().min(1).max(191), number: z.number().int().positive() });
const command = identity.omit({number:true}).extend({expectedVersionNumber:z.number().int().positive(),reason:z.string().trim().min(1).max(500)});
const ownSchema = command.extend({values:z.record(z.union([z.string(),z.number().finite(),z.boolean(),z.null()])).refine(value=>Object.keys(value).length>0)}).strict();
const latestSchema = command.extend({targets:z.array(z.object({placementId:z.string().min(1).max(191),expectedLatestVersionNumber:z.number().int().positive()}).strict()).min(1).max(200)}).strict();
export type SaveCatalogSourceContentInput = z.infer<typeof ownSchema>;
export type AdoptCatalogPlacementLatestInput = z.infer<typeof latestSchema>;
const ownFields: Record<CatalogSourceKind, string[]> = {
  REGION:['name','country','description'],
  PLACE:['name','placeType','otherTypeLabel','country','latitude','longitude','displayName','internalNote','visitJudgmentType','visitRadiusM','visitMinStayMinutes'],
  ROUTE:['name','averageDistanceKm','averageTravelHours','estimateMode','bufferMinutes'],
  ELEMENT:['name','kind','durationText','costRuleText','customerText'],
  BLOCK:['name','dayCount','fromLabel','toLabel'],
  JOURNEY:['name','nightCount','dayCount'],
};
const validators = {REGION:catalogRegionCreateSchema,PLACE:catalogPlaceCreateSchema,ROUTE:catalogRouteCreateSchema,
  ELEMENT:catalogElementCreateSchema,BLOCK:catalogBlockCreateSchema,JOURNEY:catalogJourneyCreateSchema};
function integrity(message:string):never{throw new DomainError('INTEGRITY_ERROR',message);}
function parse<T>(schema:z.ZodType<T>,input:unknown):T{
  const result=schema.safeParse(input);if(!result.success)throw createValidationError('고정 버전 입력이 올바르지 않습니다.',result.error);return result.data;
}
const key=(kindValue:string,id:string,number:number)=>JSON.stringify([kindValue,id,number]);
const nodeKey=(root:unknown,path:string[])=>JSON.stringify([root,path]);
type Row = Prisma.CatalogVersionPlacementGetPayload<{include:{fields:true}}>;
export function pinnedPlacementInput(rows:Row[]):SaveCatalogPlacementsInput['placements']{
  const aliases=new Map(rows.map((row,index)=>[row.placementId,`p${index}`]));
  return rows.map((row,index)=>({clientKey:`p${index}`,placementId:row.placementId,role:row.role,
    childKind:row.childKind,childEntityId:row.childEntityId,childVersionNumber:row.childVersionNumber,
    dayOffset:row.dayOffset,fromKey:row.fromPlacementId?aliases.get(row.fromPlacementId)??integrity('연결 이동의 출발 배치가 없습니다.'):null,
    toKey:row.toPlacementId?aliases.get(row.toPlacementId)??integrity('연결 이동의 도착 배치가 없습니다.'):null,
    fields:row.fields.map(field=>({fieldKey:field.fieldKey as SaveCatalogPlacementsInput['placements'][number]['fields'][number]['fieldKey'],
      adoptedVersionNumber:field.adoptedVersionNumber,sourceFieldPath:field.sourceFieldPath,hasOverride:field.hasOverride,
      ...(field.hasOverride?{overrideValue:field.overrideValue}:{})})),
  }));
}
function manifestRows(rows:Row[]){return rows.map(row=>({placementId:row.placementId,role:row.role,childKind:row.childKind,
  childEntityId:row.childEntityId,childVersionNumber:row.childVersionNumber,orderIndex:row.orderIndex,dayOffset:row.dayOffset,
  fromPlacementId:row.fromPlacementId,toPlacementId:row.toPlacementId,fields:row.fields.map(field=>({fieldKey:field.fieldKey,
    adoptionState:field.adoptionState,adoptedVersionNumber:field.adoptedVersionNumber,sourceFieldPath:field.sourceFieldPath,
    adoptedValue:field.adoptedValue,hasOverride:field.hasOverride,overrideValue:field.overrideValue}))}));}
export function verifyPinnedPlacementRows(version:CatalogContentVersion,rows:Row[]){
  if(![1,2].includes(version.schemaVersion))integrity('지원하지 않는 내용 버전 형식입니다.');
  const content=version.content as Record<string,unknown>;
  if(hash(canonical(content))!==version.contentHash)integrity('내용 버전의 해시가 일치하지 않습니다.');
  if(version.schemaVersion===2){
    const manifest=content.placementManifest as {schemaVersion?:number;placements?:unknown[]}|undefined;
    if(manifest?.schemaVersion!==1||!Array.isArray(manifest.placements)||hash(canonical(manifest.placements))!==hash(canonical(manifestRows(rows))))integrity('내용 버전의 고정 구성과 저장된 배치가 일치하지 않습니다.');
  }else if(rows.length)integrity('이전 내용 형식에 알 수 없는 배치가 있습니다.');
}
export function effectivePinnedField(field:{fieldKey:string;adoptionState:string;hasOverride:boolean;overrideValue:unknown;adoptedValue:unknown;adoptedVersionNumber:number|null;sourceFieldPath:string|null}){
  const origin=field.hasOverride?'OVERRIDE':field.adoptionState==='ADOPTED'?'ADOPTED':'UNRESOLVED';
  return {...field,state:origin==='UNRESOLVED'?'UNRESOLVED':'RESOLVED',origin,
    value:field.hasOverride?field.overrideValue:field.adoptionState==='ADOPTED'?field.adoptedValue:null};
}
export interface PinnedIssue{code:string;message:string;placementPath:string[];fieldPath:string|null;}
export interface PinnedNode{
  nodeKey:string;parentNodeKey:string|null;placementPath:string[];placementId:string|null;
  kind:CatalogSourceKind;entityId:string;versionNumber:number;content:Record<string,unknown>;contentHash:string;
  usageAdoptions?:Record<string,{hasOverride:boolean;adoptedVersion:number}>;role:string|null;orderIndex:number;dayOffset:number;absoluteDayOffset:number;dayCount:number;
  fromNodeKey:string|null;toNodeKey:string|null;references:unknown[];fields:ReturnType<typeof effectivePinnedField>[];
}

export class CatalogPinnedService{
  constructor(private readonly prisma:PrismaClient|Prisma.TransactionClient,private readonly referenceTrail:string[]=[] ){}
  private async atomic<T>(operation:(service:CatalogPinnedService)=>Promise<T>):Promise<T>{
    const run=async(tx:Prisma.TransactionClient)=>{await tx.catalogWriteState.update({where:{key:'catalog'},data:{value:{increment:0}}});return operation(new CatalogPinnedService(tx));};
    return '$transaction'in this.prisma?this.prisma.$transaction(run,{isolationLevel:'ReadCommitted',maxWait:10000,timeout:15000}):run(this.prisma);
  }
  private rows(kindValue:CatalogSourceKind,entityId:string,number:number){return this.prisma.catalogVersionPlacement.findMany({
    where:{ownerKind:kindValue,ownerEntityId:entityId,parentVersionNumber:number},orderBy:{orderIndex:'asc'},include:{fields:{orderBy:{fieldKey:'asc'}}},
  });}
  private async retained(kindValue:CatalogSourceKind,entityId:string,number:number){
    const version=await this.prisma.catalogContentVersion.findUnique({where:{sourceKind_sourceEntityId_number:{sourceKind:kindValue,sourceEntityId:entityId,number}}});
    if(!version)throw new DomainError('NOT_FOUND','내용 버전을 찾을 수 없습니다.');
    const content=version.content as Record<string,unknown>;
    if(version.schemaVersion===1&&['setItems','placements'].some(field=>Array.isArray(content[field])&&(content[field] as unknown[]).length)){
      throw new DomainError('VALIDATION_FAILED','미고정 구성을 먼저 배치 버전으로 전환해주세요.');
    }
    const rows=await this.rows(kindValue,entityId,number);verifyPinnedPlacementRows(version,rows);
    const refs=await retainedCatalogReferences(this.prisma,kindValue,entityId,number);
    if(('referenceManifest'in content||refs.length)&&hash(canonical(content.referenceManifest??[]))!==hash(canonical(refs)))integrity('고정 참조의 내용과 행이 일치하지 않습니다.');
    return {version,rows};
  }
  async saveOwnContent(input:SaveCatalogSourceContentInput){
    const data=parse(ownSchema,input);
    if(data.kind==='PLACE'&&['latitude','longitude','country'].some(field=>Object.hasOwn(data.values,field)))throw new DomainError('VALIDATION_FAILED','좌표·국가는 출처/부모 채택 근거를 포함한 PLACE_SAVE로 변경해주세요.');
    return this.atomic(async service=>{
      if(Object.keys(data.values).some(field=>!ownFields[data.kind].includes(field)))throw new DomainError('VALIDATION_FAILED','내용 명령으로 ID·참조·구성·상태를 변경할 수 없습니다.');
      const {version,rows}=await service.retained(data.kind,data.entityId,data.expectedVersionNumber);
      if(data.kind==='ELEMENT'&&'elementDefinition' in (version.content as Record<string,unknown>)&&'kind' in data.values)throw new DomainError('VALIDATION_FAILED','행동 유형은 일정요소 편집의 ELEMENT_SAVE에서 변경해주세요.');
      const merged={...(version.content as Record<string,unknown>),...data.values};
      const validated=validators[data.kind].safeParse(merged);
      if(!validated.success)throw createValidationError('원본의 최종 내용이 올바르지 않습니다.',validated.error);
      const normalized=Object.fromEntries(Object.entries(validated.data).filter(([field,value])=>ownFields[data.kind].includes(field)&&value!==undefined));
      return new CatalogPlacementService(service.prisma).write({...data,placements:pinnedPlacementInput(rows)},normalized,'SOURCE_CONTENT_SAVED');
    });
  }
  async adoptLatest(input:AdoptCatalogPlacementLatestInput){
    const data=parse(latestSchema,input);
    return this.atomic(async service=>{
      if(new Set(data.targets.map(target=>target.placementId)).size!==data.targets.length)throw new DomainError('VALIDATION_FAILED','선택한 배치가 중복되었습니다.');
      const {rows}=await service.retained(data.kind,data.entityId,data.expectedVersionNumber);
      const inputs=pinnedPlacementInput(rows);
      for(const target of data.targets){
        const index=rows.findIndex(row=>row.placementId===target.placementId);const row=rows[index];
        if(!row)throw new DomainError('NOT_FOUND','현재 부모 버전에 선택한 배치가 없습니다.');
        const source=await service.prisma.catalogContentSource.findUnique({where:{kind_entityId:{kind:row.childKind,entityId:row.childEntityId}}});
        if(source?.currentVersionNumber!==target.expectedLatestVersionNumber)throw new DomainError('CONFLICT','선택한 하위 원본의 최신 버전이 바뀌었습니다. 다시 비교해주세요.');
        inputs[index]!.childVersionNumber=target.expectedLatestVersionNumber;
        inputs[index]!.fields=inputs[index]!.fields.map(field=>field.adoptedVersionNumber===null?field:{...field,adoptedVersionNumber:target.expectedLatestVersionNumber});
      }
      return new CatalogPlacementService(service.prisma).write({...data,placements:inputs},{},'LATEST_PLACEMENTS_ADOPTED');
    });
  }
  async resolve(kindValue:CatalogSourceKind,entityId:string,number:number):Promise<{kind:CatalogSourceKind;entityId:string;versionNumber:number;complete:boolean;nodes:PinnedNode[];issues:PinnedIssue[]}>{
    const referenceKey=key(kindValue,entityId,number);if(this.referenceTrail.includes(referenceKey)||this.referenceTrail.length>=32)throw new DomainError('INTEGRITY_ERROR','하위 결과 참조가 순환하거나 너무 깊습니다.');
    const root=parse(identity,{kind:kindValue,entityId,number});
    const policy=await catalogPolicy(this.prisma);
    const cache=new Map<string,Promise<{version:CatalogContentVersion;rows:Row[];refs:CatalogReferenceInput[]}>>();
    const nodes:PinnedNode[]=[];let issues:PinnedIssue[]=[];
    const load=(k:CatalogSourceKind,idValue:string,n:number)=>{
      const cacheKey=key(k,idValue,n);
      if(!cache.has(cacheKey))cache.set(cacheKey,(async()=>{
        const version=await this.prisma.catalogContentVersion.findUnique({where:{sourceKind_sourceEntityId_number:{sourceKind:k,sourceEntityId:idValue,number:n}}});
        if(!version)throw new DomainError('NOT_FOUND','고정된 내용 버전을 찾을 수 없습니다.');
        const rows=await this.rows(k,idValue,n);verifyPinnedPlacementRows(version,rows);
        const refs=await retainedCatalogReferences(this.prisma,k,idValue,n);
        const manifest=(version.content as Record<string,unknown>).referenceManifest;
        if((manifest!==undefined||refs.length)&&hash(canonical(manifest??[]))!==hash(canonical(refs)))integrity('고정 참조와 내용 버전의 참조 근거가 일치하지 않습니다.');
        return {version,rows,refs};
      })());
      return cache.get(cacheKey)!;
    };
    let referenceCount=0;
    const readReferences=async(refs:CatalogReferenceInput[],ancestors:Set<string>,depth:number,ownerPath:string[],prefix=''):Promise<unknown[]>=>{
      if(depth>policy.maxDepth)throw new DomainError('LIMIT_EXCEEDED','고정 참조 깊이를 초과했습니다.');
      const result:unknown[]=[];
      for(const ref of refs){
        if(++referenceCount>policy.maxReadNodes)throw new DomainError('LIMIT_EXCEEDED','고정 참조 조회 범위를 초과했습니다.');
        const refKey=key(ref.referenceKind,ref.referenceEntityId,ref.referenceVersionNumber);if(ancestors.has(refKey))integrity('고정 참조에 순환이 있습니다.');
        const loaded=await load(ref.referenceKind,ref.referenceEntityId,ref.referenceVersionNumber);
        const next=new Set(ancestors);next.add(refKey);
        const raw=loaded.version.content as Record<string,unknown>;
        for(const nested of catalogReferenceDescriptors(raw))if(!loaded.refs.some(value=>value.fieldPath===nested.fieldPath&&value.referenceKind===nested.kind&&value.referenceEntityId===nested.id))issues.push({code:'UNPINNED_REFERENCE',message:'하위 참조의 버전이 아직 고정되지 않았습니다.',placementPath:ownerPath,fieldPath:prefix+ref.fieldPath+'.'+nested.fieldPath});
        if(raw.accommodationId)issues.push({code:'UNPINNED_EXTERNAL_REFERENCE',message:'숙소 외부 근거를 확인해주세요.',placementPath:ownerPath,fieldPath:prefix+ref.fieldPath+'.accommodationId'});
        result.push({...ref,content:structuredClone(loaded.version.content),references:await readReferences(loaded.refs,next,depth+1,ownerPath,prefix+ref.fieldPath+'.')});
      }
      return result;
    };
    const visit=async(k:CatalogSourceKind,idValue:string,n:number,path:string[],parentPath:string[]|null,absoluteDayOffset:number,incoming:Row|null,ancestors:Set<string>)=>{
      if(path.length>policy.maxDepth||nodes.length>=policy.maxReadNodes)throw new DomainError('LIMIT_EXCEEDED','고정 버전 조회 범위를 초과했습니다.');
      const currentKey=key(k,idValue,n);if(ancestors.has(currentKey))integrity('고정 버전 참조에 순환이 있습니다.');
      const {version,rows,refs}=await load(k,idValue,n);const raw=version.content as Record<string,unknown>;
      const fields=(incoming?.fields??[]).map(effectivePinnedField);
      const content=structuredClone(Object.fromEntries(Object.entries(raw).filter(([field])=>!['placementManifest','referenceManifest','setItems','placements'].includes(field))));
      const node:PinnedNode={nodeKey:nodeKey(root,path),parentNodeKey:parentPath?nodeKey(root,parentPath):null,placementPath:path,placementId:incoming?.placementId??null,
        kind:k,entityId:idValue,versionNumber:n,content,contentHash:version.contentHash,role:incoming?.role??null,orderIndex:incoming?.orderIndex??0,
        dayOffset:incoming?.dayOffset??0,absoluteDayOffset,dayCount:typeof content.dayCount==='number'?content.dayCount:1,
        fromNodeKey:incoming?.fromPlacementId&&parentPath?nodeKey(root,[...parentPath,incoming.fromPlacementId]):null,
        toNodeKey:incoming?.toPlacementId&&parentPath?nodeKey(root,[...parentPath,incoming.toPlacementId]):null,references:await readReferences(refs,new Set([...ancestors,currentKey]),0,path),fields};
      nodes.push(node);
      if(version.schemaVersion===1&&['setItems','placements'].some(field=>Array.isArray(raw[field])&&(raw[field] as unknown[]).length))issues.push({code:'UNPINNED_COMPOSITION',message:'이 구성은 아직 하위 버전을 고정하지 않았습니다.',placementPath:path,fieldPath:null});
      for(const ref of catalogReferenceDescriptors(raw))if(!refs.some(value=>value.fieldPath===ref.fieldPath&&value.referenceKind===ref.kind&&value.referenceEntityId===ref.id))issues.push({code:'UNPINNED_REFERENCE',message:'이 참조는 버전이 고정되지 않아 최신 자료를 조회하지 않았습니다.',placementPath:path,fieldPath:ref.fieldPath});
      if(typeof raw.accommodationId==='string'&&raw.accommodationId)issues.push({code:'UNPINNED_EXTERNAL_REFERENCE',message:'숙소 외부 참조는 사용본의 채택 근거를 확인해주세요.',placementPath:path,fieldPath:'accommodationId'});
      for(const field of fields)if(field.state==='UNRESOLVED')issues.push({code:'UNRESOLVED_FIELD',message:'이 필드의 적용값은 미정입니다.',placementPath:path,fieldPath:field.fieldKey});
      const next=new Set(ancestors);next.add(currentKey);
      for(const row of rows)await visit(row.childKind,row.childEntityId,row.childVersionNumber,[...path,row.placementId],path,absoluteDayOffset+row.dayOffset,row,next);
    };
    await visit(root.kind,root.entityId,root.number,[],null,0,null,new Set());
    const applications=effectiveSetApplications(nodes.map(n=>({path:n.placementPath,content:n.content,fields:n.fields})),{});
    for(const node of nodes){const app=applications[setPathKey(node.placementPath)];if(!app)continue;
      for(const [property,fieldKey]of [['duration','DURATION'],['cost','COST'],['participants','PARTICIPANTS']]as const){
        const reset=app.resetFields?.includes(property),overridden=Object.hasOwn(app,property);if(!reset&&!overridden)continue;
        const definition=node.content.elementDefinition as {fields?:Record<string,unknown>}|undefined;
        const sourcePath=property==='duration'&&definition?.fields?.duration!==undefined?'elementDefinition.fields.duration':property==='participants'&&node.content.elementDefinition?'elementDefinition.participation':null;
        const original=property==='duration'?setSourceMinutes({path:node.placementPath,content:node.content}):property==='participants'?{kind:'INHERIT'}:null;
        const value=overridden?app[property]??null:original;
        node.fields=node.fields.filter(f=>f.fieldKey!==fieldKey);
        if(reset&&property==='cost')continue;
        node.fields.push(effectivePinnedField({fieldKey,adoptionState:sourcePath?'ADOPTED':'UNRESOLVED',hasOverride:overridden,overrideValue:overridden?value:null,adoptedValue:property==='duration'?definition?.fields?.duration??null:original,adoptedVersionNumber:sourcePath?node.versionNumber:null,sourceFieldPath:sourcePath}));
        // Reset produces the value from this node's pinned version, never its latest head.
        node.fields[node.fields.length-1]!.value=value;
        if(value!==null)issues=issues.filter(issue=>!(issue.code==='UNRESOLVED_FIELD'&&setPathKey(issue.placementPath)===setPathKey(node.placementPath)&&issue.fieldPath===fieldKey));
      }
    }
    const tree={kind:root.kind,entityId:root.entityId,versionNumber:root.number,complete:issues.length===0,nodes,issues};
    let resolved=tree;if(root.kind==='JOURNEY'&&nodes[0]?.content.journeyBlockEdits){const {applyJourneyEdits}=await import('./catalog-journey-edit.service');resolved=await applyJourneyEdits(this.prisma as Prisma.TransactionClient,tree,nodes[0].content.journeyBlockEdits);}
    for(const owner of resolved.nodes.filter(n=>n.content.usageFieldEdits||n.content.usageReferenceEdits).sort((a,b)=>b.placementPath.length-a.placementPath.length)){const referenceBase=resolved;if(owner.content.usageReferenceEdits){const {applyAdoptionReferences}=await import('./catalog-adoption-branches');const raw=owner.content.usageReferenceEdits as Array<{placementPath:string[]}>;resolved=await applyAdoptionReferences(this.prisma as Prisma.TransactionClient,resolved,raw.map(e=>({...e,placementPath:[...owner.placementPath,...e.placementPath]})),[...this.referenceTrail,referenceKey]);}const {applyUsageFieldEdits}=await import('./catalog-adoption-tree');const raw=(owner.content.usageFieldEdits??[]) as Array<{placementPath:string[]}>;resolved=await applyUsageFieldEdits(this.prisma as Prisma.TransactionClient,resolved,raw.map(e=>({...e,placementPath:[...owner.placementPath,...e.placementPath]})),undefined,owner.placementPath,referenceBase);}
    // Ancestor-local applications outrank a retained child's own selective edits.
    const finalApplications=effectiveSetApplications(resolved.nodes.map(n=>({path:n.placementPath,content:n.content,fields:n.fields})),{});
    for(const node of resolved.nodes){const app=finalApplications[setPathKey(node.placementPath)];if(!app)continue;for(const [property,keyValue]of [['duration','DURATION'],['cost','COST'],['participants','PARTICIPANTS']] as const){const override=Object.hasOwn(app,property),reset=app.resetFields?.includes(property);if(!override&&!reset)continue;const old=node.fields.find(f=>f.fieldKey===keyValue);if(!old)continue;const value=override?app[property]??null:old.adoptedValue;node.fields=node.fields.filter(f=>f.fieldKey!==keyValue);node.fields.push({...old,hasOverride:override,overrideValue:override?value:null,origin:override?'OVERRIDE':old.adoptionState==='ADOPTED'?'ADOPTED':'UNRESOLVED',value,state:override||old.adoptionState==='ADOPTED'?'RESOLVED':'UNRESOLVED'});}}
    return resolved;
  }
}
