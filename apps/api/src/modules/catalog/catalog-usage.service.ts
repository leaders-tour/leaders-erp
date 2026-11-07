import type {CatalogSourceKind,Prisma} from '@prisma/client';
import {z} from 'zod';
import {catalogSetDefinitionSchema,blockTimeSchema,resolveBlockTime,setSourceMinutes,usageCanonical,usageContentDifferences,usageCounts,usageDifference,usageValue,type CatalogUsageReport,type UsageOwner,type UsageOccurrence,type UsageDifference} from '@tour/validation';
import {CatalogPinnedService,type PinnedNode} from './catalog-pinned.service';
import {CatalogUseService} from './catalog-use.service';
import {catalogPolicy} from './catalog-policy';
import {DomainError} from '../../lib/errors';
import type {CatalogResolvedActor} from './catalog-command.types';
import {canonical,hash} from './catalog-version.service';
const inputSchema=z.object({kind:z.enum(['REGION','PLACE','ROUTE','ELEMENT','BLOCK','JOURNEY']),entityId:z.string().min(1).max(191),targetVersion:z.number().int().positive().optional()}).strict();
type Reference={fieldPath:string;referenceKind:CatalogSourceKind;referenceEntityId:string;referenceVersionNumber:number;content:Record<string,unknown>;references:Reference[]};
const fieldPaths:Record<string,string>={NAME:'name',CUSTOMER_TEXT:'customerText',DURATION:'durationText',COST:'costRuleText',PARTICIPANTS:'elementDefinition.participation',RESOURCES:'elementDefinition.fields.resources'};
const placementManifest=z.object({schemaVersion:z.literal(1),placements:z.array(z.object({placementId:z.string()}).passthrough())});
function compositionDifference(previous:unknown,current:unknown){
 const before=placementManifest.safeParse(previous),after=placementManifest.safeParse(current);
 if(!before.success||!after.success)return {};
 const old=new Map(before.data.placements.map(p=>[p.placementId,p])),next=new Map(after.data.placements.map(p=>[p.placementId,p]));
 const added=[...next.keys()].filter(id=>!old.has(id)).length,removed=[...old.keys()].filter(id=>!next.has(id)).length;
 const changed=[...next].filter(([id,p])=>old.has(id)&&canonical(old.get(id))!==canonical(p)).length;
 return added||removed||changed?{composition:{added,removed,changed}}:{};
}
/** Repeatable-read, retained tree traversal. No legacy capture or write lock is acquired. */
export async function catalogUsageReport(tx:Prisma.TransactionClient,input:unknown,actor:CatalogResolvedActor):Promise<CatalogUsageReport>{
 const parsed=inputSchema.safeParse(input);if(!parsed.success)throw new DomainError('VALIDATION_FAILED','조회 원본과 대상 버전을 확인해주세요.');const data=parsed.data,policy=await catalogPolicy(tx);
 const source=await tx.catalogContentSource.findUnique({where:{kind_entityId:{kind:data.kind,entityId:data.entityId}},include:{currentVersion:true}});if(!source?.currentVersion)throw new DomainError('NOT_FOUND','저장된 원본 버전이 없습니다.');
 const targetNumber=data.targetVersion??source.currentVersionNumber!,target=await tx.catalogContentVersion.findUnique({where:{sourceKind_sourceEntityId_number:{sourceKind:data.kind,sourceEntityId:data.entityId,number:targetNumber}}});if(!target)throw new DomainError('NOT_FOUND','비교 대상 버전이 없습니다.');if(hash(canonical(target.content))!==target.contentHash)throw new DomainError('INTEGRITY_ERROR','대상 원본 해시가 일치하지 않습니다.');
 const latest=target.content as Record<string,unknown>,previous=await tx.catalogContentVersion.findFirst({where:{sourceKind:data.kind,sourceEntityId:data.entityId,number:{lt:targetNumber}},orderBy:{number:'desc'}});
 if(previous&&hash(canonical(previous.content))!==previous.contentHash)throw new DomainError('INTEGRITY_ERROR','이전 원본 해시가 일치하지 않습니다.');
 const owners:UsageOwner[]=[],issues:CatalogUsageReport['issues']=[];
 // Cache immutable version/placement/reference reads within this one transaction/report only.
 const cache=new Map<string,Promise<unknown>>();const cached=<T>(key:string,load:()=>Promise<T>):Promise<T>=>{let value=cache.get(key);if(!value){value=load();cache.set(key,value);}return value as Promise<T>;};
 const policyRow=await tx.catalogPolicy.findUnique({where:{key:'runtime'}});
 const models={
  catalogContentVersion:new Proxy(tx.catalogContentVersion,{get:(model,p)=>p==='findUnique'?(args:Prisma.CatalogContentVersionFindUniqueArgs)=>cached('v:'+usageCanonical(args),()=>tx.catalogContentVersion.findUnique(args)):Reflect.get(model,p)}),
  catalogVersionPlacement:new Proxy(tx.catalogVersionPlacement,{get:(model,p)=>p==='findMany'?(args:Prisma.CatalogVersionPlacementFindManyArgs)=>cached('p:'+usageCanonical(args),()=>tx.catalogVersionPlacement.findMany(args)):Reflect.get(model,p)}),
  catalogVersionReference:new Proxy(tx.catalogVersionReference,{get:(model,p)=>p==='findMany'?(args:Prisma.CatalogVersionReferenceFindManyArgs)=>cached('r:'+usageCanonical(args),()=>tx.catalogVersionReference.findMany(args)):Reflect.get(model,p)}),
  catalogPolicy:new Proxy(tx.catalogPolicy,{get:(model,p)=>p==='findUnique'?()=>Promise.resolve(policyRow):Reflect.get(model,p)}),
 };
 const reader=new Proxy(tx,{get:(client,p)=>Object.hasOwn(models,p)?models[p as keyof typeof models]:Reflect.get(client,p)});
 let visited=0;const spend=()=>{if(++visited>policy.maxReadNodes*policy.maxDepth)throw new DomainError('LIMIT_EXCEEDED','사용 경로 조회 한도를 초과했습니다. 검색 범위를 나눠주세요.');};
 async function materializedReferences(inputNodes:PinnedNode[]):Promise<PinnedNode[]>{
  const nodes=structuredClone(inputNodes),allLinkIds=new Set<string>();
  for(const block of nodes.filter(n=>n.kind==='BLOCK')){
   const links=[...((block.content.journeyConnections??[]) as Array<{id:string;placementKey:string;estimate:{routeId:string;routeVersion:number}}>),...(blockTimeSchema.safeParse(block.content.blockTime).data?.movement?.links??[]).map(l=>({id:l.executionId,placementKey:blockTimeSchema.parse(block.content.blockTime).events.find(e=>e.executionId===l.executionId)?.placementKey??'MISSING',estimate:l.estimate}))];
   for(const link of links){allLinkIds.add(link.id);const targetNode=nodes.find(n=>usageCanonical(n.placementPath)===usageCanonical([...block.placementPath,link.placementKey]));if(!targetNode)throw new DomainError('INTEGRITY_ERROR','연결 이동의 실행 배치가 없습니다.');const tree=await new CatalogPinnedService(reader).resolve('ROUTE',link.estimate.routeId,link.estimate.routeVersion);const root=tree.nodes[0]!;
    targetNode.references.push({fieldPath:'연결 이동 경로',referenceKind:'ROUTE',referenceEntityId:root.entityId,referenceVersionNumber:root.versionNumber,content:root.content,references:root.references});
   }
   block.references=(block.references as Reference[]).filter(r=>!r.fieldPath.startsWith('blockTime.movement.links.')&&!r.fieldPath.startsWith('journeyConnections.'));
  }
  for(const owner of nodes){const definition=catalogSetDefinitionSchema.safeParse(owner.content.setDefinition);if(!definition.success)continue;
   for(const [key,app] of Object.entries(definition.data.applications??{})){const path=JSON.parse(key) as string[],node=nodes.find(n=>usageCanonical(n.placementPath)===usageCanonical([...owner.placementPath,...path]));if(!node)continue;
    for(const field of ['startPlace','endPlace'] as const){const place=app[field];if(!place)continue;const tree=await new CatalogPinnedService(reader).resolve('PLACE',place.entityId,place.version),root=tree.nodes[0]!;node.references.push({fieldPath:field==='startPlace'?'배치 시작장소':'배치 종료장소',referenceKind:'PLACE',referenceEntityId:root.entityId,referenceVersionNumber:root.versionNumber,content:root.content,references:root.references});}
   }
   owner.references=(owner.references as Reference[]).filter(r=>!r.fieldPath.startsWith('setDefinition.applicationPlaces.'));
  }
  for(const node of nodes)node.references=(node.references as Reference[]).filter(r=>!r.fieldPath.startsWith('journeyBlockEdits.')||![...allLinkIds].some(id=>r.fieldPath.endsWith('.move.'+id)||r.fieldPath.endsWith('.connection.'+id)));
  return nodes;
 }
 function collect(owner:UsageOwner,nodes:PinnedNode[],treeIssues:Array<{message:string;placementPath:string[];code:string}>,useInput?:Record<string,unknown>){
  function occurrence(node:PinnedNode,ref:Reference|null,chain:string[],labels:string[]){spend();const raw=ref?.content??node.content,version=ref?.referenceVersionNumber??node.versionNumber;
   const fields:UsageDifference[]=usageContentDifferences(raw,latest).map(f=>({...f,adoptedVersion:version,versionDifferent:version!==targetNumber}));
   if(!ref){for(const f of node.fields){const path=f.sourceFieldPath??fieldPaths[f.fieldKey]??`배치.${f.fieldKey}`;
    let current={present:f.state==='RESOLVED',value:f.value},reference={present:f.adoptionState==='ADOPTED',value:f.adoptedValue},targetValue=usageValue(latest,path);
    if(f.fieldKey==='DURATION'&&typeof f.value==='number'){const currentMinutes=setSourceMinutes({path:node.placementPath,content:raw,fields:[{fieldKey:'DURATION',value:f.value}]}),refMinutes=setSourceMinutes({path:node.placementPath,content:raw,fields:[{fieldKey:'DURATION',value:f.adoptedValue}]}),targetMinutes=setSourceMinutes({path:node.placementPath,content:latest,fields:[]});current={present:currentMinutes!==null,value:currentMinutes};reference={present:refMinutes!==null,value:refMinutes};targetValue={present:targetMinutes!==null,value:targetMinutes};}
    const d=usageDifference(path,reference,current,targetValue,f.origin==='OVERRIDE'?'OVERRIDE':f.origin==='ADOPTED'?'ADOPTED':'UNRESOLVED',f.adoptedVersionNumber,targetNumber);
    for(let i=fields.length-1;i>=0;i--)if(fields[i]!.path===path||fields[i]!.path.startsWith(path+'.'))fields.splice(i,1);fields.push(d);
    // Numeric overrides do not erase a change to the source's unit/mode/formula contract.
    if(f.fieldKey==='DURATION'&&typeof f.value==='number')for(const meta of usageContentDifferences(raw,latest).filter(x=>x.path.startsWith(path+'.')&&!x.path.endsWith('.amount')))fields.push({...meta,adoptedVersion:f.adoptedVersionNumber,versionDifferent:f.adoptedVersionNumber!==targetNumber});
   }

    // Block execution timing is a deliberate placement-local value, separate from source fields.
    const block=nodes.filter(n=>n.kind==='BLOCK'&&n.placementPath.length<node.placementPath.length&&n.placementPath.every((p,i)=>node.placementPath[i]===p)).at(-1);
    const plans=useInput?.blockPlans as Array<{placementPath:string[];definition:unknown}>|undefined,plan=plans?.find(p=>usageCanonical(p.placementPath)===usageCanonical(block?.placementPath));
    const timing=blockTimeSchema.safeParse(plan?.definition??block?.content.blockTime);const event=timing.success&&block?timing.data.events.find(e=>e.placementKey===node.placementPath[block.placementPath.length]):null;
    if(event){const base=setSourceMinutes({path:node.placementPath,content:raw,fields:[]}),next=setSourceMinutes({path:node.placementPath,content:latest,fields:[]}),actual=resolveBlockTime(timing.data).find(e=>e.executionId===event.executionId)?.durationMinutes??null;fields.push(usageDifference('배치.실행 소요시간',{present:base!==null,value:base},{present:actual!==null,value:actual},{present:next!==null,value:next},'OVERRIDE',version,targetNumber));}

    const context=(node as PinnedNode&{useContext?:Record<string,unknown>}).useContext;for(const [k,v]of Object.entries(context??{}))if(k!=='placementPath')fields.push(usageDifference(`사용본.${k}`,{present:false,value:null},{present:true,value:v},k==='customerText'?usageValue(latest,'customerText'):{present:false,value:null},'OVERRIDE',version,targetNumber));
   }
   if(ref?.fieldPath==='배치 시작장소'||ref?.fieldPath==='배치 종료장소')fields.push(usageDifference('배치.장소 개별 연결',{present:false,value:null},{present:true,value:ref.referenceEntityId},{present:true,value:data.entityId},'OVERRIDE',version,targetNumber));
   if(ref?.fieldPath==='연결 이동 경로'){
    const block=nodes.filter(n=>n.kind==='BLOCK'&&n.placementPath.length<node.placementPath.length&&n.placementPath.every((p,i)=>node.placementPath[i]===p)).at(-1),plans=useInput?.blockPlans as Array<{placementPath:string[];definition:unknown}>|undefined,plan=plans?.find(p=>usageCanonical(p.placementPath)===usageCanonical(block?.placementPath));const timing=blockTimeSchema.safeParse(plan?.definition??block?.content.blockTime),event=timing.success&&block?resolveBlockTime(timing.data).find(e=>e.placementKey===node.placementPath[block.placementPath.length]):null;
    fields.push(usageDifference('연결 이동.적용 소요시간 (분)',usageValue(raw,'telemetryProfile.manualTime'),{present:event?.durationMinutes!=null,value:event?.durationMinutes??null},usageValue(latest,'telemetryProfile.manualTime'),'OVERRIDE',version,targetNumber));
   }
   const ancestors=nodes.filter(n=>n.placementPath.length<node.placementPath.length&&n.placementPath.every((p,i)=>node.placementPath[i]===p));
   const key=JSON.stringify([node.placementPath,chain]);const found:UsageOccurrence={key,path:node.placementPath,referencePath:chain,labels:[...ancestors.map(n=>`${String(n.content.name??n.entityId)} v${n.versionNumber}`),...labels],version,direct:node.placementPath.length+chain.length<=1,day:node.absoluteDayOffset+1,fields,versionDifferent:version!==targetNumber||fields.some(f=>f.versionDifferent),valueDifferent:fields.some(f=>f.valueDifferent===true),hasOverride:fields.some(f=>f.origin==='OVERRIDE'),issues:treeIssues.filter(i=>i.placementPath.every((p,n)=>node.placementPath[n]===p)).map(i=>i.message)};owner.occurrences.push(found);
  }
  const walkRefs=(node:PinnedNode,refs:Reference[],path:string[],labels:string[])=>{if(path.length>policy.maxDepth)throw new DomainError('LIMIT_EXCEEDED','참조 경로 깊이를 초과했습니다.');for(const r of refs){if(r.fieldPath.startsWith('usageFieldEdits.')||r.fieldPath.startsWith('usageReferenceEdits.'))continue;spend();const p=[...path,r.fieldPath],l=[...labels,`${String(r.content.name??r.referenceEntityId)} v${r.referenceVersionNumber}`];if(r.referenceKind===data.kind&&r.referenceEntityId===data.entityId)occurrence(node,r,p,l);walkRefs(node,r.references??[],p,l);}};
  for(const node of nodes){spend();if(node.kind===data.kind&&node.entityId===data.entityId&&(node.placementPath.length||owner.scope!=='SOURCE'))occurrence(node,null,[],[`${String(node.content.name)} v${node.versionNumber}`]);walkRefs(node,node.references as Reference[],[],[]);}
  const unsafe=treeIssues.filter(i=>['UNPINNED_COMPOSITION','UNPINNED_REFERENCE'].includes(i.code));for(const i of unsafe)issues.push({owner:owner.name,message:i.message});
  if(owner.occurrences.length)owners.push(owner);
 }
 // The per-query page limit is independent of the total traversal budget.
 const pageSize=Math.min(250,policy.maxReadNodes);
 for(let offset=0;;offset+=pageSize){
  const heads=await tx.catalogContentSource.findMany({
   where:{currentVersionNumber:{not:null}},include:{currentVersion:true},
   orderBy:[{kind:'asc'},{entityId:'asc'}],take:pageSize,skip:offset
  });
  for(const h of heads){
   spend();
   const raw=h.currentVersion!.content as Record<string,unknown>;
   const owner:UsageOwner={key:JSON.stringify(['SOURCE',h.kind,h.entityId]),scope:'SOURCE',kind:h.kind,id:h.entityId,
    name:String(raw.name??h.entityId),version:h.currentVersionNumber!,sourceId:h.entityId,sourceKind:h.kind,occurrences:[],readOnly:false};
   try{
    const tree=await new CatalogPinnedService(reader).resolve(h.kind,h.entityId,h.currentVersionNumber!);
    collect(owner,await materializedReferences(tree.nodes),tree.issues);
   }catch(e){
    if(e instanceof DomainError&&e.code==='LIMIT_EXCEEDED')throw e;
    issues.push({owner:owner.name,message:e instanceof Error?e.message:'고정 구성 조회 실패'});
   }
  }
  if(heads.length<pageSize)break;
  cache.clear();
 }
 cache.clear();
 const uses=await tx.catalogRootUse.findMany({where:{currentRevisionNumber:{not:null},...(actor.role==='ADMIN'?{}:{ownerEmployeeId:actor.employeeId??'NONE'})},orderBy:{id:'asc'},take:policy.maxReadNodes+1});if(uses.length>policy.maxReadNodes)throw new DomainError('LIMIT_EXCEEDED','사용본 조회 한도를 초과했습니다.');
 for(const u of uses){try{const r=await new CatalogUseService(tx).get(u.id,undefined,actor),s=r.revision.snapshot as unknown as {tree:{nodes:PinnedNode[];issues:Array<{code:string;message:string;placementPath:string[]}>};input:Record<string,unknown>};if(!s.tree?.nodes)throw new Error('고정된 사용본 구성이 없습니다.');collect({key:JSON.stringify(['USE',u.id]),scope:'USE',kind:u.sourceKind,id:u.id,name:String(s.tree.nodes[0]?.content.name??u.sourceEntityId)+' · 별도 사용본',version:r.revision.number,sourceId:u.sourceEntityId,sourceKind:u.sourceKind,occurrences:[],readOnly:false},await materializedReferences(s.tree.nodes),s.tree.issues,s.input);}catch(e){if(e instanceof DomainError&&e.code==='LIMIT_EXCEEDED')throw e;issues.push({owner:u.id,message:e instanceof Error?e.message:'사용본 조회 실패'});}}
 // Opt-in structural trace only; never inspect document prose to infer a link.
 const docs=await tx.confirmationDocument.findMany({where:{status:{in:['PUBLISHED','ARCHIVED']},...(actor.role==='ADMIN'?{}:{createdByEmployeeId:actor.employeeId??'NONE'})},select:{id:true,documentNumber:true,versionNumber:true,snapshot:true,status:true,publishedAt:true},take:policy.maxReadNodes+1,orderBy:{id:'asc'}});
 if(docs.length>policy.maxReadNodes)throw new DomainError('LIMIT_EXCEEDED','문서 조회 한도를 초과했습니다.');
 const traceSchema=z.object({schemaVersion:z.literal(1),source:z.object({kind:z.enum(['REGION','PLACE','ROUTE','ELEMENT','BLOCK','JOURNEY']),entityId:z.string().min(1),version:z.number().int().positive()}).strict(),use:z.object({id:z.string().min(1),revision:z.number().int().positive()}).strict().optional()}).strict();let unlinked=0,linked=0;
 for(const doc of docs){const raw=doc.snapshot&&typeof doc.snapshot==='object'&&!Array.isArray(doc.snapshot)?doc.snapshot as Record<string,unknown>:{};if(!Object.hasOwn(raw,'catalogTrace')){unlinked++;continue;}const trace=traceSchema.safeParse(raw.catalogTrace);if(!trace.success){issues.push({owner:doc.id,message:'문서 구조화 연결 형식 확인 필요'});continue;}
  try{const t=trace.data;let tree:Awaited<ReturnType<CatalogPinnedService['resolve']>>,context:Record<string,unknown>|undefined;if(t.use){const u=await new CatalogUseService(tx).get(t.use.id,t.use.revision,actor);if(u.sourceKind!==t.source.kind||u.sourceEntityId!==t.source.entityId||u.revision.baseVersionNumber!==t.source.version)throw new Error('문서의 원본·사용본 연결이 일치하지 않습니다.');const snap=u.revision.snapshot as unknown as {tree:typeof tree;input:Record<string,unknown>};tree=snap.tree;context=snap.input;}else tree=await new CatalogPinnedService(reader).resolve(t.source.kind,t.source.entityId,t.source.version);
   linked++;collect({key:JSON.stringify(['DOCUMENT',doc.id]),scope:'DOCUMENT',kind:t.source.kind,id:doc.id,name:(doc.documentNumber??'연결 문서')+' · '+doc.status,version:doc.versionNumber,sourceKind:t.source.kind,sourceId:t.source.entityId,readOnly:true,occurrences:[],document:{number:doc.documentNumber,status:doc.status,publishedAt:doc.publishedAt?.toISOString()??null,snapshotHash:hash(canonical(doc.snapshot)),sourceVersion:t.source.version,useRevision:t.use?.revision??null,...documentCustomerEvidence(raw)}},await materializedReferences(tree.nodes),tree.issues,context);
  }catch(e){if(e instanceof DomainError&&e.code==='LIMIT_EXCEEDED')throw e;issues.push({owner:doc.id,message:e instanceof Error?e.message:'문서 연결 확인 실패'});}
 }
 return {target:{kind:data.kind,id:data.entityId,name:String(latest.name??data.entityId),version:targetNumber,previousVersion:previous?.number??null,currentHead:source.currentVersionNumber!,changes:previous?usageContentDifferences(previous.content as Record<string,unknown>,latest):[],
  ...compositionDifference((previous?.content as Record<string,unknown>|undefined)?.placementManifest,latest.placementManifest)},owners,issues,complete:issues.length===0,documents:{state:linked?(unlinked||issues.some(i=>docs.some(d=>d.id===i.owner))?'PARTIAL':'LINKED'):'UNLINKED',linked,unlinked,scope:`접근 가능한 발행·보관 확정서 중 구조화 연결 ${linked}건 / 연결키 없는 문서 ${unlinked}건은 미연동. 초안은 제외. 문서 선택·수정 불가 · 발행 당시 고정 근거만 비교. 이름으로 연결하지 않음.`,contracts:{state:'UNLINKED',scope:'계약 수집 원천에는 일정 원본·배치·고정 버전의 발행 연결 계약이 없습니다. 계약 발행본의 연결 건수는 확인되지 않았으며 0건으로 단정하지 않습니다. 이름·문서번호만으로 추측 연결하지 않고 계약 개정·재발행은 별도 업무로 유지합니다.'}},counts:usageCounts(owners.filter(o=>o.scope!=='DOCUMENT'))};
}

/** Only stored schedule/customer text; never regenerate issued prose from current catalog content. */
export function documentCustomerEvidence(raw:Record<string,unknown>):{storedCustomerText:string[];customerTextState:'RECORDED'|'UNAVAILABLE'}{
 const text:string[]=[];if(typeof raw.customerText==='string')text.push(raw.customerText);
 if(Array.isArray(raw.appendixPlanStops))for(const row of raw.appendixPlanStops){if(row&&typeof row==='object'&&!Array.isArray(row)&&typeof row.scheduleCellText==='string')text.push(row.scheduleCellText);}
 return {storedCustomerText:text,customerTextState:text.length?'RECORDED':'UNAVAILABLE'};
}
