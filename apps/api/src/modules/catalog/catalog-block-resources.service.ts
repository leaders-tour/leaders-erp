import {newBlockResourceProfile,inspectBlockResources,blockResourceUsages,blockOperationContextsFromNodes,blockCommonCostOccurrences,resourceChecksBlocking,blockParticipationSlices,blockInstantAtMinute,type BlockTime,type BlockResourceCheck,type BlockResourceProfile} from '@tour/validation';
import type {PinnedNode} from './catalog-pinned.service';
import {DomainError} from '../../lib/errors';
export interface BoundResource{slotId:string;resourceId:string}
export interface UseResource{id:string;kind:string;profile?:BlockResourceProfile;memberId?:string|null}
export function buildBlockResourceContext(definition:BlockTime,bindings:BoundResource[],resources:UseResource[],memberBindings:{slotId:string;memberId:string}[],nodes:PinnedNode[],prefix:string[],basisDate:string,dayOffset:number,ready:boolean){
 const plan=definition.resources;if(!plan)return null;
 const required=plan.items.filter(r=>r.kind!=='COMMON_COST');
 if(bindings.length!==required.length||new Set(bindings.map(b=>b.slotId)).size!==bindings.length||new Set(bindings.map(b=>b.resourceId)).size!==bindings.length)throw new DomainError('VALIDATION_FAILED','자원 슬롯과 실제 자원을 중복·누락 없이 연결해주세요.');
 const actual=new Map<string,string>(),people=new Map(memberBindings.map(b=>[b.slotId,b.memberId]));
 const items=plan.items.map(r=>{if(r.kind==='COMMON_COST')return r;const binding=bindings.find(b=>b.slotId===r.id),resource=resources.find(a=>a.id===binding?.resourceId);if(!resource||resource.kind!==r.kind)throw new DomainError('VALIDATION_FAILED','현재 사용본에 없는 자원 또는 다른 종류의 자원입니다.');if(['GUIDE','DRIVER'].includes(r.kind)&&(!r.memberId||resource.memberId!==people.get(r.memberId)))throw new DomainError('VALIDATION_FAILED','직원 자원과 실제 가이드·기사 멤버 ID가 다릅니다.');actual.set(r.id,resource.id);const profile=resource.profile??newBlockResourceProfile();return {...r,profile:{...profile,availability:profile.availability.map(w=>({start:Math.max(0,w.start-dayOffset*1440),end:Math.min(43200,w.end-dayOffset*1440)})).filter(w=>w.end>w.start)}};});
 const date=new Date(Date.parse(basisDate+'T00:00:00Z')+dayOffset*86400000).toISOString().slice(0,10),effective={...definition,baseDate:date,resources:{...plan,items}},checks=inspectBlockResources(effective,blockOperationContextsFromNodes(effective,nodes,prefix));
 if(ready&&resourceChecksBlocking(checks).length)throw new DomainError('REVIEW_REQUIRED','실제 자원·예약·정원·이동·운영조건의 충돌과 미확인을 검토해주세요.');
 const result={placementPath:prefix,flows:blockParticipationSlices(effective).map(s=>({...s,start:blockInstantAtMinute(effective,s.start),end:blockInstantAtMinute(effective,s.end),memberIds:s.memberIds.map(id=>people.get(id)!),travelerIds:s.travelerIds.map(id=>people.get(id)!)})),checks:checks.map(c=>({...c,resourceIds:c.resourceIds.map(id=>actual.get(id)??id),memberIds:c.memberIds.map(id=>people.get(id)??id)})),usages:blockResourceUsages(effective).map(u=>({...u,resourceId:actual.get(u.resourceId)??u.resourceId,members:u.members?.map(id=>people.get(id)!)??null,resourceKind:items.find(r=>r.id===u.resourceId)!.kind,staffId:people.get(items.find(r=>r.id===u.resourceId)!.memberId??'')??null,profile:items.find(r=>r.id===u.resourceId)!.profile})),commonCosts:blockCommonCostOccurrences(plan)};
 return result;
}
export function crossBlockResourceChecks(contexts:NonNullable<ReturnType<typeof buildBlockResourceContext>>[]):BlockResourceCheck[]{
 const checks:BlockResourceCheck[]=[];const flows=contexts.flatMap((c,index)=>c.flows.map(f=>({...f,block:index}))).sort((a,b)=>a.start-b.start);for(let i=0;i<flows.length;i++)for(let j=i+1;j<flows.length;j++){const a=flows[i]!,b=flows[j]!;if(b.start>=a.end)break;if(a.block===b.block||a.end<=a.start||b.end<=b.start)continue;const people=a.memberIds.filter(id=>b.memberIds.includes(id));if(people.length)checks.push({status:'FAIL',code:'CROSS_BLOCK_MEMBER',message:'같은 실제 멤버가 여러 블록의 겹치는 실행에 참여합니다.',resourceIds:[],executionIds:[a.executionId,b.executionId],memberIds:people,category:'RESOURCE'});}
 const rows=contexts.flatMap((c,index)=>c.usages.map(u=>({...u,block:index}))).filter(u=>u.resourceKind!=='COMMON_COST'&&u.quantity!==0).sort((a,b)=>(a.start??Infinity)-(b.start??Infinity));
 for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){const a=rows[i]!,b=rows[j]!;if(a.block===b.block||a.resourceId!==b.resourceId&&(!a.staffId||a.staffId!==b.staffId))continue;
  const common={resourceIds:[...new Set([a.resourceId,b.resourceId])],executionIds:[a.executionId,b.executionId].filter((id):id is string=>id!==null),memberIds:a.staffId?[a.staffId]:[],category:'RESOURCE' as const};
  if(a.start===null||a.end===null||b.start===null||b.end===null){checks.push({...common,status:'UNKNOWN',code:'CROSS_BLOCK_TIME',message:'여러 블록에 연결된 동일 자원의 적용 시각 미확인'});continue;}
  if(a.start<b.end&&b.start<a.end){const share=a.profile.sharing==='SHARED'&&b.profile.sharing==='SHARED'&&a.sharingKey&&a.sharingKey===b.sharingKey&&a.start===b.start&&a.end===b.end&&a.from&&a.to&&a.from===b.from&&a.to===b.to;checks.push({...common,status:share?'UNKNOWN':'FAIL',code:'CROSS_BLOCK_RESOURCE',message:share?'여러 블록의 공동 자원은 통합 정원·예약 확인이 필요합니다.':'서로 다른 블록에서 같은 자원·직원을 동시에 사용합니다.'});}
  else if(a.end<=b.start&&(!a.to||!b.from||a.to!==b.from))checks.push({...common,status:'UNKNOWN',code:'CROSS_BLOCK_TRAVEL',message:'여러 블록 사이 동일 자원의 위치·이동 소요시간을 확인해주세요.',category:'TRAVEL'});
 }
 return checks;
}
