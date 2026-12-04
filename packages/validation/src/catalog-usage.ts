import {z} from 'zod';

/** A read model only: selecting occurrences never writes/adopts a source. */
export interface UsageValue {present:boolean;value:unknown;}
export interface UsageDifference {path:string;reference:UsageValue;current:UsageValue;target:UsageValue;origin:'SOURCE'|'ADOPTED'|'OVERRIDE'|'UNRESOLVED';adoptedVersion:number|null;versionDifferent:boolean;valueDifferent:boolean|null;}
export interface UsageOccurrence {key:string;path:string[];labels:string[];referencePath:string[];version:number;direct:boolean;day:number;fields:UsageDifference[];versionDifferent:boolean;valueDifferent:boolean;hasOverride:boolean;issues:string[];}
export interface UsageOwner {key:string;scope:'SOURCE'|'USE'|'DOCUMENT';kind:string;id:string;name:string;version:number;sourceId:string;sourceKind:string;occurrences:UsageOccurrence[];readOnly:boolean;document?:{number:string|null;status:string;publishedAt:string|null;snapshotHash:string;sourceVersion:number;useRevision:number|null;storedCustomerText:string[];customerTextState:'RECORDED'|'UNAVAILABLE'};}
export interface CatalogUsageReport {target:{kind:string;id:string;name:string;version:number;previousVersion:number|null;currentHead?:number;changes:UsageDifference[];composition?:{added:number;removed:number;changed:number}};owners:UsageOwner[];issues:Array<{owner:string;message:string}>;complete:boolean;documents:{state:'PARTIAL'|'UNLINKED'|'LINKED';linked:number;unlinked:number;scope:string;contracts?:{state:'UNLINKED';scope:string}};counts:{owners:number;placements:number;versionDifferent:number;valueDifferent:number;overrides:number};}
export function usageCanonical(v:unknown):string {if(v===undefined)return 'undefined';if(Array.isArray(v))return '['+v.map(usageCanonical).join(',')+']';if(v&&typeof v==='object')return '{'+Object.entries(v).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>JSON.stringify(k)+':'+usageCanonical(x)).join(',')+'}';return JSON.stringify(v);}
export function usageValue(content:unknown,path:string):UsageValue {let v:unknown=content;for(const k of path.split('.')){if(!v||typeof v!=='object'||!Object.hasOwn(v,k))return {present:false,value:null};v=(v as Record<string,unknown>)[k];}return {present:true,value:v};}
export function usageDifference(path:string,reference:UsageValue,current:UsageValue,target:UsageValue,origin:UsageDifference['origin']='SOURCE',adoptedVersion:number|null=null,targetVersion:number|null=null):UsageDifference{return {path,reference,current,target,origin,adoptedVersion,versionDifferent:adoptedVersion!==null&&targetVersion!==null&&adoptedVersion!==targetVersion,valueDifferent:origin==='UNRESOLVED'?null:usageCanonical(current)!==usageCanonical(target)};}
export function usageContentDifferences(reference:Record<string,unknown>,target:Record<string,unknown>):UsageDifference[]{const skip=new Set(['placementManifest','referenceManifest','setItems','placements']);const paths=new Set<string>();function walk(v:Record<string,unknown>,prefix=''){for(const [k,x]of Object.entries(v)){if(!prefix&&skip.has(k))continue;const p=prefix?prefix+'.'+k:k;if(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length)walk(x as Record<string,unknown>,p);else paths.add(p);}}walk(reference);walk(target);return [...paths].sort().map(p=>usageDifference(p,usageValue(reference,p),usageValue(reference,p),usageValue(target,p))).filter(d=>d.valueDifferent);}
export function usageSelectionKey(owner:string,occurrence:string){return JSON.stringify([owner,occurrence]);}
export function usageCounts(owners:UsageOwner[]):CatalogUsageReport['counts']{return {owners:owners.length,placements:owners.reduce((n,o)=>n+o.occurrences.length,0),versionDifferent:owners.filter(o=>o.occurrences.some(x=>x.versionDifferent)).length,valueDifferent:owners.filter(o=>o.occurrences.some(x=>x.valueDifferent)).length,overrides:owners.filter(o=>o.occurrences.some(x=>x.hasOverride)).length};}

const placementManifest = z.object({
  schemaVersion: z.literal(1),
  placements: z.array(z.object({placementId: z.string()}).passthrough()),
});

export function usageCompositionDifference(previous: unknown, current: unknown) {
  const before = placementManifest.safeParse(previous), after = placementManifest.safeParse(current);
  if (!before.success || !after.success) return {};
  const old = new Map(before.data.placements.map(p => [p.placementId,p]));
  const next = new Map(after.data.placements.map(p => [p.placementId,p]));
  const added = [...next.keys()].filter(id => !old.has(id)).length;
  const removed = [...old.keys()].filter(id => !next.has(id)).length;
  const changed = [...next].filter(([id,p]) => old.has(id) && usageCanonical(old.get(id)) !== usageCanonical(p)).length;
  return added || removed || changed ? {composition:{added,removed,changed}} : {};
}
