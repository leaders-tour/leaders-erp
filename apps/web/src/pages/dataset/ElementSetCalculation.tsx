import {useEffect,useState} from 'react';
import {calculateSet,effectiveSetApplications,type CatalogSetApplication,type SetCalculationNode} from '@tour/validation';
import {useCatalogPinnedVersion} from '../../features/dataset/catalog-pinned-hooks';
import type {CatalogPinnedNode} from '../../features/dataset/catalog-pinned-hooks';
import type {SetItem} from '../../features/dataset/element-set';
function Loader({item,onLoad}:{item:SetItem;onLoad:(key:string,nodes:SetCalculationNode[])=>void}){
 const q=useCatalogPinnedVersion({kind:'ELEMENT',entityId:item.childEntityId,number:item.childVersionNumber});const tree=q.data?.catalogPinnedVersion;
 useEffect(()=>{if(tree&&tree.entityId===item.childEntityId&&tree.versionNumber===item.childVersionNumber)onLoad(item.clientKey,tree.nodes.map(n=>({path:[item.clientKey,...n.placementPath],content:n.content,fields:n.fields,version:n.versionNumber,entityId:n.entityId})));},[tree,item.clientKey,item.childEntityId,item.childVersionNumber,onLoad]);
 return q.error?<p role="alert" className="text-xs text-rose-700">고정 구성 조회 실패 · 합계 확인 필요</p>:null;
}
export function ElementSetCalculation({items,applications,onNodes,retainedNodes}:{retainedNodes:CatalogPinnedNode[];items:SetItem[];applications:Record<string,CatalogSetApplication>;onNodes:(nodes:SetCalculationNode[])=>void}){
 const [loaded,setLoaded]=useState<Record<string,SetCalculationNode[]>>({});
 // Stable callback prevents loader effects from repeating on presentation-only updates.
 const [load]=useState(()=>(key:string,nodes:SetCalculationNode[])=>setLoaded(old=>({...old,[key]:nodes})));
 const nodes=items.flatMap(i=>(loaded[i.clientKey]??[]).map(n=>n.path.length===1?{...n,fields:retainedNodes.find(p=>p.placementId===i.placementId&&p.placementPath.length===1)?.fields??n.fields}:n)),complete=items.every(i=>loaded[i.clientKey]);const stamp=JSON.stringify(nodes);
 useEffect(()=>{onNodes(complete?JSON.parse(stamp)as SetCalculationNode[]:[]);},[stamp,complete,onNodes]);
 const effective=effectiveSetApplications(nodes,applications),result=calculateSet(nodes,effective);
 return <div className="grid gap-3 rounded-xl bg-slate-50 p-4">{items.map(i=><Loader key={i.clientKey+':'+i.childVersionNumber} item={i} onLoad={load}/>)}<p className="text-sm font-semibold">구성 시간 합계</p><strong className="text-3xl text-slate-900">{!complete?'확인 중':result.minutes===null?'미정':`${result.minutes.toLocaleString()}분`}</strong><p className="text-xs text-slate-600">하위 단일 {result.leaves}건 · 고객 숨김 {result.hidden}건 · 이동시간 제외</p><p className="text-xs text-slate-600">관계 반영 소요시간: {!complete||result.elapsed===null?'확인 필요':`${result.elapsed}분`} · 동시 그룹은 최대시간, 동일 실행은 한 번</p><p className="text-xs text-slate-500">이동·대기·실제 시작 시각이 없는 구성 계산입니다. 완성 일정의 실제 경과시간은 아닙니다.</p><p className="text-sm">확인된 원가: {Object.entries(result.costs).map(([currency,amount])=>`${amount.toLocaleString()} ${currency}`).join(' / ')||'자료 없음'}{!result.costComplete&&' · 미정 비용 있음 · 총액 미확정'}</p>{result.issues.map(i=><p role="alert" className="text-xs text-amber-900" key={i}>{i}</p>)}</div>;
}
