import {calculateSet,setPathKey,type CatalogSetApplication,type SetCalculationNode} from '@tour/validation';
import {useCatalogPinnedVersion} from '../../features/dataset/catalog-pinned-hooks';
import {setApplicationAdjusted,type SetItem} from '../../features/dataset/element-set';
export function ElementSetTree({item,parentName,onSelect,nodes=[],applications={}}:{item:SetItem;parentName:string;onSelect?:(path:string[])=>void;nodes?:SetCalculationNode[];applications?:Record<string,CatalogSetApplication>}){
 const query=useCatalogPinnedVersion({kind:'ELEMENT',entityId:item.childEntityId,number:item.childVersionNumber});
 if(query.loading)return <p role="status" className="p-4 text-sm text-slate-500">하위 고정 구성을 읽고 있습니다…</p>;
 if(query.error)return <p role="alert" className="p-4 text-sm text-rose-700">하위 구성을 확인하지 못했습니다. 기준 버전을 바꾸지 않고 다시 조회해주세요.</p>;
 const tree=query.data?.catalogPinnedVersion;
 return <div className="mx-4 mb-3 grid min-w-0 gap-1 border-l-2 border-violet-100 pl-3">
 {tree?.nodes.filter(n=>n.placementPath.length>0).map(n=>{const path=[item.clientKey,...n.placementPath],key=setPathKey(path),calculationNodes=nodes.filter(v=>v.path.length>=path.length&&setPathKey(v.path.slice(0,path.length))===key).map(v=>({...v,path:v.path.slice(path.length-1)})),relative=Object.fromEntries(Object.entries(applications).flatMap(([k,v])=>{const p=JSON.parse(k)as string[];return setPathKey(p.slice(0,path.length))===key?[[setPathKey(p.slice(path.length-1)),v]]:[]})),minutes=calculateSet(calculationNodes,relative).minutes;
 return <div key={n.nodeKey} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg border-b border-slate-100 px-2 py-1" style={{marginLeft:Math.min(n.placementPath.length-1,4)*10}}>
 <div className="min-w-0"><button type="button" disabled={!onSelect} aria-label={`이 세트 적용값 · ${String(n.content.name??n.entityId)}`} className="min-h-11 break-words text-left text-sm font-medium text-violet-700 hover:underline" onClick={()=>onSelect?.(n.placementPath)}>{String(n.content.name??n.entityId)}</button><p className="pb-2 text-xs text-slate-500">참조 v{n.versionNumber} · {n.content.composition==='SET'?'하위 세트':'단일'}{setApplicationAdjusted(applications[key])?' · 이 경로 값 조정':''}</p></div>
 <span className="text-sm text-slate-600">{calculationNodes.length?minutes===null?'미정':`${minutes}분`:'확인 중'}</span></div>;})}
 {tree?.nodes.length===1&&<p className="text-sm text-slate-500">하위 구성 없음</p>}
 {tree&&!tree.complete&&<p className="text-xs text-amber-800">고정 조회에 확인할 항목이 {tree.issues.length}개 있습니다. 저장·준비 전 확인해주세요.</p>}
 <p className="mt-2 text-xs leading-5 text-slate-500">하위 행을 누르면 현재 부모의 해당 경로 값만 조정합니다. 직접 구성 개수에는 더하지 않습니다.</p>
 <details className="text-xs text-slate-500"><summary className="min-h-11 cursor-pointer py-3">하위 배치 식별 경로</summary>{tree?.nodes.filter(n=>n.placementPath.length>0).map(n=><p key={n.nodeKey} className="my-2 break-all leading-5">{parentName||'현재 세트'} / {String(n.content.name)}: {item.placementId??item.clientKey} / {n.placementPath.join(' / ')}</p>)}</details></div>;
}
