import {z} from 'zod';
import type { JourneyBlockEdit } from './catalog-journey-edit';
import {blockMovementEstimateSchema,type BlockMovementEstimate} from './catalog-block-movement-schema';
const id=z.string().min(1).max(191),path=z.tuple([id,id]),pairs=z.array(z.object({from:id,to:id}).strict()).max(200);
export const journeyConnectionSchema=z.object({id:z.string().uuid(),placementKey:id,executionId:z.string().uuid(),fromPath:path,toPath:path,members:pairs,resources:pairs,confirmed:z.literal(true),distance:z.object({km:z.number().finite().min(0).nullable(),source:z.string().max(80),policyVersion:z.number().int().positive().nullable(),samples:z.array(z.object({id,revision:z.number().int().positive()}).strict()).max(300)}).strict().optional(),estimate:blockMovementEstimateSchema,chosenMinutes:z.number().int().min(0).max(43200),originalStart:z.number().int().min(0).max(86400)}).strict().superRefine((v,c)=>{if(v.fromPath[0]===v.toPath[0]||!v.members.length&&!v.resources.length)c.addIssue({code:'custom',message:'서로 다른 블록과 명시한 이동 대상이 필요합니다.'});for(const list of [v.members.map(p=>p.from),v.members.map(p=>p.to),v.resources.map(p=>p.from),v.resources.map(p=>p.to)])if(new Set(list).size!==list.length)c.addIssue({code:'custom',message:'연결 이동 대상이 중복됐습니다.'});});
export type JourneyConnection=z.infer<typeof journeyConnectionSchema>;
export interface JourneyMovementEvent{path:[string,string];name:string;start:number|null;end:number|null;from:string|null;to:string|null;members:string[]|null;resources:string[];movement:boolean;connector?:boolean;manual:boolean;memberSlots:Record<string,string>;resourceSlots:Record<string,string>;resourceQuantities?:Record<string,number|null>}
export interface JourneyMovementCandidate{key:string;fromPath:[string,string];toPath:[string,string];fromName:string;toName:string;fromPlaceId:string|null;toPlaceId:string|null;start:number|null;end:number|null;members:Array<{from:string;to:string}>;resources:Array<{from:string;to:string}>;memberIds:string[];resourceIds:string[];state:'NEEDED'|'PENDING'|'CONFLICT'|'EXISTING';message:string;existingPaths:string[][]}
type JourneyRouteEstimate = BlockMovementEstimate & {
  distance: NonNullable<JourneyConnection['distance']>;
};

export interface JourneyMovementReport {
  options: Array<JourneyMovementCandidate & {
    routes: JourneyRouteEstimate[];
    edit: JourneyBlockEdit;
    localStart: number | null;
  }>;
  differences: Array<{
    link: JourneyConnection;
    appliedMinutes: number | null;
    latest: JourneyRouteEstimate | null;
    changed: boolean;
    messages: string[];
  }>;
  truncated: boolean;
  actual: boolean;
}

export const journeyMovementScopeCovered=(members:string[]|null,resources:string[],neededMembers:string[],neededResources:string[])=>neededMembers.every(id=>members?.includes(id))&&neededResources.every(id=>resources.includes(id));
const same=(a:string[],b:string[])=>a.length===b.length&&a.every(id=>b.includes(id));
export function journeyMovementCandidates(events:JourneyMovementEvent[]):JourneyMovementCandidate[]{
 const out:JourneyMovementCandidate[]=[];
 function inspect(uses:JourneyMovementEvent[],member:string|null,resource:string|null){if(uses.some(e=>e.start===null||e.end===null))return;const known=uses.filter(e=>!e.connector&&e.start!==null&&e.end!==null).sort((a,b)=>a.start!-b.start!||a.end!-b.end!);for(let i=1;i<known.length;i++){const a=known[i-1]!,b=known[i]!;if(a.path[0]===b.path[0]||a.to&&a.to===b.from)continue;const key=JSON.stringify([a.path,b.path,a.end,b.start,a.to,b.from]);let c=out.find(c=>c.key===key);if(!c){c={key,fromPath:a.path,toPath:b.path,fromName:a.name,toName:b.name,fromPlaceId:a.to,toPlaceId:b.from,start:a.end,end:b.start,members:[],resources:[],memberIds:[],resourceIds:[],state:a.end!>b.start!?'CONFLICT':!a.to||!b.from?'PENDING':'NEEDED',message:a.end!>b.start!?'선행·후속 시각 충돌 · 고정 시각 유지':!a.to||!b.from?'출발·도착 장소 확인 필요':'블록 사이 위치 연결 필요',existingPaths:[]};out.push(c);}if(member&&!c.memberIds.includes(member)){c.memberIds.push(member);c.members.push({from:a.memberSlots[member]!,to:b.memberSlots[member]!});}if(resource&&!c.resourceIds.includes(resource)){c.resourceIds.push(resource);c.resources.push({from:a.resourceSlots[resource]!,to:b.resourceSlots[resource]!});}}}
 for(const m of new Set(events.flatMap(e=>e.members??[])))inspect(events.filter(e=>e.members?.includes(m)),m,null);
 for(const r of new Set(events.flatMap(e=>e.resources)))inspect(events.filter(e=>e.resources.includes(r)),null,r);
 for(const c of out){if(c.state!=='NEEDED')continue;const from=events.find(e=>JSON.stringify(e.path)===JSON.stringify(c.fromPath))!,to=events.find(e=>JSON.stringify(e.path)===JSON.stringify(c.toPath))!;if(c.resourceIds.some(id=>(from.resourceQuantities||to.resourceQuantities)&&(from.resourceQuantities?.[id]==null||to.resourceQuantities?.[id]==null||from.resourceQuantities[id]!==to.resourceQuantities[id]))){c.state='PENDING';c.message='앞뒤 차량·자원 수량이 다르거나 미정입니다. 이동 수량을 먼저 검토해주세요.';continue;}const matches=events.filter(e=>e.movement&&e.start!==null&&e.end!==null&&e.start>=c.start!&&e.end<=c.end!&&e.from===c.fromPlaceId&&e.to===c.toPlaceId&&journeyMovementScopeCovered(e.members,e.resources,c.memberIds,c.resourceIds));if(matches.length){c.state='EXISTING';c.existingPaths=matches.map(e=>e.path);c.message='동일 대상·위치의 기존 이동 유지 · 중복 생성 안 함';}else if(events.some(e=>e.manual&&e.path[0]===c.fromPath[0]&&e.end===c.start)){c.state='PENDING';c.message='수동 이동 근거 보호 · 자동 삽입 전 직접 검토';}}
 for(const e of events.filter(e=>e.members===null||e.start===null||e.end===null))out.push({key:'pending:'+JSON.stringify(e.path),fromPath:e.path,toPath:e.path,fromName:e.name,toName:e.name,fromPlaceId:e.to,toPlaceId:null,start:null,end:null,members:[],resources:[],memberIds:[],resourceIds:[],state:'PENDING',message:'시각·참여 연결 미정 · 빈 시간으로 이동을 만들지 않습니다.',existingPaths:[]});
 return out;
}
export function journeyConnectionInsertionIssues(c:JourneyMovementCandidate,e:BlockMovementEstimate,minutes:number){const issues:string[]=[];if(c.state!=='NEEDED'||c.start===null||c.end===null)issues.push(c.message);if(c.fromPlaceId!==e.fromPlaceId||c.toPlaceId!==e.toPlaceId)issues.push('출발·도착 장소와 경로 방향이 다릅니다.');if(!e.range||e.timeSource==='UNKNOWN'||!Number.isInteger(minutes)||minutes<Math.ceil(e.range.min)||minutes>Math.ceil(e.range.max))issues.push('확인한 예상 범위 안의 소요시간이 필요합니다.');if(c.start!==null&&c.end!==null&&c.start+minutes>c.end)issues.push('후속 고정 시각을 넘습니다. 일정을 자동으로 밀지 않습니다.');if(e.timeBasis==='MOVING'&&e.samples.some(s=>s.stopReviewRequired||s.stops.some(t=>t.separate)))issues.push('별도 정차가 있는 분리 이동시간은 정차 배치를 먼저 검토해주세요.');return issues;}
export function journeyConnectionReview(link:JourneyConnection,events:JourneyMovementEvent[]){const a=events.find(e=>JSON.stringify(e.path)===JSON.stringify(link.fromPath)),b=events.find(e=>JSON.stringify(e.path)===JSON.stringify(link.toPath)),move=events.find(e=>e.path[0]===link.fromPath[0]&&e.path[1]===link.placementKey),issues:string[]=[];if(!a||!b||!move)return ['앞뒤 블록·이동 실행이 제외 또는 교체됐습니다. 기존 연결을 검토해주세요.'];if(!move.movement)issues.push('연결 이동의 원본이 이동 요소가 아닙니다. 교체를 검토해주세요.');if(a.end===null||b.start===null||move.start===null||move.end===null||move.start<a.end||move.end>b.start)issues.push('연결 이동과 선후 시각 충돌 · 기존 수동 시각 유지');if(a.to!==link.estimate.fromPlaceId||b.from!==link.estimate.toPlaceId||move.from!==a.to||move.to!==b.from)issues.push('연결 이동의 출발·도착 장소가 바뀌었습니다.');const ids=link.members.map(p=>Object.keys(a.memberSlots).find(id=>a.memberSlots[id]===p.from)),targets=link.members.map(p=>Object.keys(b.memberSlots).find(id=>b.memberSlots[id]===p.to));if(ids.some((id,i)=>!id||id!==targets[i])||!same(move.members??[],ids.filter((id):id is string=>!!id)))issues.push('연결 이동의 실제 참여 범위가 바뀌었습니다.');for(const p of link.resources){const resource=Object.keys(a.resourceSlots).find(id=>a.resourceSlots[id]===p.from);if(!resource||b.resourceSlots[resource]!==p.to||!move.resources.includes(resource)||(a.resourceQuantities||b.resourceQuantities||move.resourceQuantities)&&(a.resourceQuantities?.[resource]==null||a.resourceQuantities[resource]!==b.resourceQuantities?.[resource]||a.resourceQuantities[resource]!==move.resourceQuantities?.[resource]))issues.push('연결 이동의 실제 차량·자원 범위가 바뀌었습니다.');}return [...new Set(issues)];}
