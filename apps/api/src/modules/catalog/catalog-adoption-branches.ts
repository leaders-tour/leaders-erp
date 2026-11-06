import {catalogPolicy} from './catalog-policy';
import type {Prisma} from '@prisma/client';
import {adoptionReferenceEditsSchema,setAdoptionValue,effectiveSetApplications,usageCanonical,type AdoptionReferenceEdit} from '@tour/validation';
import {CatalogPinnedService,type PinnedNode} from './catalog-pinned.service';
import {DomainError} from '../../lib/errors';
import {hash,canonical} from './catalog-version.service';
type Tree=Awaited<ReturnType<CatalogPinnedService['resolve']>>;
const prefix=(a:string[],b:string[])=>a.every((p,i)=>b[i]===p);
/** Replace one exact occurrence; IDs, ordering, execution relationships and parent overrides survive. */
export function replaceAdoptionBranch(tree:Tree,path:string[],child:Tree,version:number):Tree{
 const result=structuredClone(tree),old=result.nodes.find(n=>usageCanonical(n.placementPath)===usageCanonical(path)),root=child.nodes[0];
 if(!old||!root||old.kind!==root.kind||old.entityId!==root.entityId)throw new DomainError('CONFLICT','연결할 하위 원본과 배치가 다릅니다.');
 const oldNodes=result.nodes.filter(n=>prefix(path,n.placementPath)),mapping=new Map(child.nodes.map(n=>[n.nodeKey,JSON.stringify([tree.kind,tree.entityId,tree.versionNumber,...path,...n.placementPath])]));
 const replacements=child.nodes.map((n,i)=>{const node=structuredClone(n),prior=oldNodes.find(p=>usageCanonical(p.placementPath)===usageCanonical([...path,...n.placementPath]));node.placementPath=[...path,...n.placementPath];node.nodeKey=i===0?old.nodeKey:mapping.get(n.nodeKey)!;node.parentNodeKey=i===0?old.parentNodeKey:node.parentNodeKey===root.nodeKey?old.nodeKey:mapping.get(node.parentNodeKey!)??null;node.absoluteDayOffset=old.absoluteDayOffset+n.absoluteDayOffset;node.fromNodeKey=node.fromNodeKey?mapping.get(node.fromNodeKey)??node.fromNodeKey:null;node.toNodeKey=node.toNodeKey?mapping.get(node.toNodeKey)??node.toNodeKey:null;
  if(i===0){node.fields=structuredClone(old.fields);Object.assign(node,{versionNumber:version,placementId:old.placementId,role:old.role,orderIndex:old.orderIndex,dayOffset:old.dayOffset,fromNodeKey:old.fromNodeKey,toNodeKey:old.toNodeKey});}
  // Explicit occurrence values belong to the enclosing parent, never to the shared source.
  if(prior)for(const f of prior.fields.filter(f=>f.hasOverride)){node.fields=node.fields.filter(v=>v.fieldKey!==f.fieldKey);node.fields.push(structuredClone(f));}
  return node;
 });
 const at=result.nodes.indexOf(old);result.nodes=result.nodes.filter(n=>!prefix(path,n.placementPath));result.nodes.splice(at,0,...replacements);result.issues=result.issues.filter(i=>!prefix(path,i.placementPath));result.issues.push(...child.issues.map(i=>({...i,placementPath:[...path,...i.placementPath]})));result.complete=result.issues.length===0;return result;
}
export async function applyAdoptionReferences(tx:Prisma.TransactionClient,tree:Tree,raw:unknown,trail:string[]=[]):Promise<Tree>{
 const edits=adoptionReferenceEditsSchema.parse(raw??[]);let result=tree;const paths=new Set<string>();
 for(const e of edits){const key=usageCanonical(e.placementPath);if(paths.has(key))throw new DomainError('INTEGRITY_ERROR','하위 버전 연결 경로가 중복됐습니다.');paths.add(key);const at=result.nodes.find(n=>usageCanonical(n.placementPath)===key);if(!at||at.kind!==e.kind||at.entityId!==e.entityId||![e.baseVersion,e.version].includes(at.versionNumber))throw new DomainError('CONFLICT','하위 버전 연결의 기준 배치가 달라졌습니다.');const v=await tx.catalogContentVersion.findUnique({where:{sourceKind_sourceEntityId_number:{sourceKind:e.kind,sourceEntityId:e.entityId,number:e.version}}});if(!v||v.contentHash!==e.contentHash||hash(canonical(v.content))!==e.contentHash)throw new DomainError('INTEGRITY_ERROR','실제 하위 결과 버전의 근거가 일치하지 않습니다.');const child=await new CatalogPinnedService(tx,trail).resolve(e.kind,e.entityId,e.version);result=replaceAdoptionBranch(result,e.placementPath,child,e.version);}
 const policy=await catalogPolicy(tx);if(result.nodes.length>policy.maxReadNodes||result.nodes.some(n=>n.placementPath.length>policy.maxDepth))throw new DomainError('LIMIT_EXCEEDED','연결 결과의 고정 조회 한도를 초과했습니다.');return result;
}
/** Compare effective values and provenance, ignoring only bookkeeping and explicitly linked node versions. */
export function adoptionTreeMeaning(tree:Tree){
 const apps=effectiveSetApplications(tree.nodes.map(n=>({path:n.placementPath,content:n.content,fields:n.fields})),{});
 return tree.nodes.map(n=>{const content=structuredClone(n.content);for(const k of ['placementManifest','referenceManifest','usageFieldEdits','usageReferenceEdits'])delete content[k];if(content.setDefinition)delete (content.setDefinition as {applications?:unknown}).applications;for(const f of n.fields)if(f.sourceFieldPath)setAdoptionValue(content,f.sourceFieldPath,{present:false,value:null});const application={...apps[usageCanonical(n.placementPath)]};for(const [property,key]of [['duration','DURATION'],['cost','COST'],['participants','PARTICIPANTS']] as const)if(n.fields.some(f=>f.fieldKey===key)){delete application[property];if(application.resetFields)application.resetFields=application.resetFields.filter(k=>k!==property);if(!application.resetFields?.length)delete application.resetFields;}
  return {kind:n.kind,id:n.entityId,path:n.placementPath,content,fields:[...n.fields].sort((a,b)=>a.fieldKey.localeCompare(b.fieldKey)),application,references:n.references.filter(r=>!String((r as {fieldPath?:string}).fieldPath).startsWith('usageFieldEdits.')&&!String((r as {fieldPath?:string}).fieldPath).startsWith('usageReferenceEdits.')),absoluteDayOffset:n.absoluteDayOffset};});
}
export function mergeAdoptionReferences(old:unknown,edits:AdoptionReferenceEdit[]){const result=adoptionReferenceEditsSchema.parse(old??[]);for(const e of edits){const i=result.findIndex(p=>usageCanonical(p.placementPath)===usageCanonical(e.placementPath));if(i<0)result.push(e);else result[i]={...e,baseVersion:result[i]!.baseVersion};}return result;}
export type {Tree,PinnedNode};
