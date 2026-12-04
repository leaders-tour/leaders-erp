import { AppSelect } from '../../components/AppSelect';
import {PlaceUsageControl} from './PlaceUsageControl';
import {PlaceAddressSearch} from './PlaceAddressSearch';
import {PlaceLodgingRates} from './PlaceLodgingRates';
import {useEffect, useMemo, useRef, useState} from 'react';
import {Link} from 'react-router-dom';
import { DatasetSection,DatasetButton, datasetControlClass} from '../../features/dataset/ui';
import {CATALOG_PLACE_TYPES, PLACE_TYPE_LABEL} from '../../features/dataset/labels';
import {useParentPlacePreview, type PlaceWorkspace} from '../../features/dataset/place-workspace-hooks';
import {placeValues, placeCoordinateState, parsePlaceCoordinatePair, type WorkspaceSource} from '../../features/dataset/place-workspace';
import type {CatalogPlaceRow} from '../../features/dataset/hooks';
import {DatasetPlaceFormMap, type PlaceFormMapFocus} from './DatasetPlaceFormMap';

export interface PlaceEditorDraft {version: number; baseVersion: number | null; content: ReturnType<typeof placeValues>}
export interface ParentChoice {expectedParentVersion: number; apply: string[]}
interface ParentPreview {parentVersion: number; candidates: Record<string, {before: unknown; after: unknown}>}
const roles: Record<string,string> = {REPRESENTATIVE:'대표 위치',ENTRANCE:'출입구',PICKUP:'픽업 지점',MEETING:'미팅 장소',RESTAURANT:'식당',OTHER:'기타'};
const origins: Record<string,string> = {UNKNOWN:'미확인',MAP:'지도 지정',MANUAL:'직접 입력',PASTE:'좌표 붙여넣기',IMPORT:'가져오기',SAMPLE:'표본',VISIT:'방문 기록',CATALOG:'기존 장소'};
const field = 'grid min-w-0 gap-2 text-sm font-medium text-slate-600';
const control = datasetControlClass + ' !block !h-11 !w-full !min-w-0 !rounded-lg !text-sm';
export function PlaceWorkspaceEditor({source,data,draftKey,reason,onReason,loading,preview,onPlan,onConfirm,onDiscard,onCancel,onReload,allowContinue,onStatusChanged}: {
    source:WorkspaceSource|null; data:PlaceWorkspace; draftKey:string; reason:string; onReason:(value:string)=>void; loading:boolean;
    preview:boolean; onPlan:(draft:PlaceEditorDraft,choice:ParentChoice|null,next:boolean)=>void; onConfirm:()=>void; onDiscard:()=>void; onCancel:()=>void; onReload:()=>void; allowContinue:boolean; onStatusChanged:()=>Promise<unknown>;
}) {
    const [draft,setDraft]=useState<PlaceEditorDraft>(()=>{try {const saved=JSON.parse(sessionStorage.getItem(draftKey)??'null');if(saved?.version===1 && typeof saved.content?.name==='string')return saved;}catch{/* Keep editing available when storage is blocked. */}return {version:1,baseVersion:source?.version??null,content:placeValues(source)};});
    const v=draft.content;
    const [readParent,parentState]=useParentPlacePreview();
    const parentRequest=useRef(0);
    const [candidate,setCandidate]=useState<ParentPreview|null>(null),[applied,setApplied]=useState<string[]>([]);
    const [pasted,setPasted]=useState(''),[pasteError,setPasteError]=useState(''),[picking,setPicking]=useState(false),[mapSearch,setMapSearch]=useState(''),[focus,setFocus]=useState<PlaceFormMapFocus|null>(null);
    const [prepared,setPrepared]=useState(''),[attempted,setAttempted]=useState(false),[next,setNext]=useState(false);
    useEffect(()=>{try{sessionStorage.setItem(draftKey,JSON.stringify(draft));}catch{/* Draft remains in memory. */}},[draft,draftKey]);
    const patch=(values:Partial<typeof v>)=>{if(Object.hasOwn(values,'latitude')||Object.hasOwn(values,'longitude'))setFocus(null);setDraft(old=>({...old,content:{...old.content,...values}}));};
    const effective=(key:string,fallback:unknown)=>applied.includes(key)?candidate?.candidates[key]?.after:fallback;
    const accommodationId=effective('accommodationId',v.accommodationId) as string|null;
    const regionIds=effective('regionIds',v.regionIds) as string[];


    const linked=useMemo(()=>data.places.filter(row=>row.id!==source?.id && accommodationId && row.content.accommodationId===accommodationId),[data.places,source?.id,accommodationId]);
    const relatedPlaces=useMemo(()=>data.places.filter(row=>row.id!==source?.id && (row.id===v.parentPlaceId || accommodationId && row.content.accommodationId===accommodationId)).filter(row=>placeCoordinateState(row.content)==='PRESENT').map(row=>({...row.content,id:row.id,code:row.content.code??''}) as CatalogPlaceRow),[data.places,source?.id,v.parentPlaceId,accommodationId]);
    const mapResults=mapSearch.trim()?data.places.filter(row=>row.id!==source?.id && row.content.name.toLocaleLowerCase().includes(mapSearch.trim().toLocaleLowerCase())).slice(0,6):[];
    const [regionSearch,setRegionSearch] = useState('');
    const visibleRegions = data.regions.filter(row => row.content.name.toLocaleLowerCase().includes(regionSearch.trim().toLocaleLowerCase()));
    const coordinateState=placeCoordinateState(v);
    const coordinateError=coordinateState==='INVALID'?'위도는 -90~90, 경도는 -180~180 범위로 입력해주세요.':(v.latitude==null)!==(v.longitude==null)?'위도와 경도를 함께 입력하거나 둘 다 비워주세요.':'';
    const nameError=!v.name.trim()?'장소 이름을 입력해주세요.':v.name.length>120?'장소 이름은 120자 이내로 입력해주세요.':'';
    const countryError=!String(effective('country',v.country) ?? '').trim()?'국가를 입력해주세요.':'';
    const otherError=v.placeType==='OTHER'&&!v.otherTypeLabel?.trim()?'기타 유형의 이름을 입력해주세요.':'';
    const roleError=accommodationId&&!v.lodgingRole?'숙소와의 연결 용도를 선택해주세요.':'';
    const invalid=!!(coordinateError||nameError||countryError||otherError||roleError||(source&&!reason.trim()));
    const stamp=JSON.stringify([draft,reason,candidate,applied,source?.revision]);
    const choiceLabel=(key:string,value:unknown):string=>key==='regionIds'?(Array.isArray(value)?value.map(id=>data.regions.find(row=>row.id===id)?.content.name??'이름 확인 필요').join(', ')||'없음':'없음'):key==='accommodationId'?(data.accommodations.find(row=>row.id===value)?.name??'연결 없음'):String(value??'없음');
    function reviewFields(values: typeof v, inherited: string[]) {
        const has = (key: string) => inherited.includes(key);
        const parentVersion = candidate?.parentVersion;
        const parentSource = (id: string | null, version?: number | null) =>
            id ? `${data.places.find(row => row.id === id)?.content.name ?? id}${version != null ? ` · v${version}` : ''}` : '';
        const provenance = values.coordinateProvenance;
        const placeType = PLACE_TYPE_LABEL[values.placeType as keyof typeof PLACE_TYPE_LABEL];
        const classification = values.classification;
        const regions = has('regionIds') ? regionIds : values.regionIds;
        const hotelId = has('accommodationId') ? accommodationId : values.accommodationId;
        return {
            '장소명': values.name,
            '장소 유형': values.placeType === 'OTHER' ? `${placeType} · ${values.otherTypeLabel ?? ''}` : placeType,
            '고객 표시명': values.displayName,
            '위치': values.latitude == null && values.longitude == null ? '위치 미등록' : `${values.latitude}, ${values.longitude}`,
            '좌표 출처': [origins[provenance.origin] ?? provenance.origin, provenance.sourceId, provenance.note].filter(Boolean).join(' · '),
            '상위 장소': parentSource(values.parentPlaceId),
            '국가': has('country') ? String(effective('country', v.country)) : values.country,
            '지역 · 권역': choiceLabel('regionIds',regions),
            '연결 숙소': choiceLabel('accommodationId',hotelId),
            '숙소 연결 용도': hotelId ? roles[values.lodgingRole] : '',
            '국가 기준': has('country') ? parentSource(values.parentPlaceId,parentVersion) : parentSource(values.countryParent?.id,values.countryParent?.version) || ({DIRECT:'직접 지정',UNKNOWN:'미확인'}[String(values.countryOrigin)] ?? values.countryOrigin),
            '지역 기준': has('regionIds') ? parentSource(values.parentPlaceId,parentVersion) : parentSource(classification.parentId,classification.parentVersion) || ({DIRECT:'직접 지정',EXCEPTION:'개별 지정',CLEARED:'분류 해제',UNKNOWN:'미확인'}[String(classification.mode)] ?? classification.mode),
            '숙소 기준': has('accommodationId') && hotelId ? parentSource(values.parentPlaceId,parentVersion) : has('accommodationId') ? '' : parentSource(values.accommodationParent?.id,values.accommodationParent?.version),
            '내부 메모': values.internalNote,
        };
    }
    const [reviewRows,setReviewRows] = useState<{label:string;before:string;after:string}[]>([]);
    function plan(continueAfter:boolean){setAttempted(true);if(invalid)return;
        const before = reviewFields(placeValues(source), []);
        const after = reviewFields(v, applied);
        setReviewRows((Object.keys(after) as (keyof typeof after)[]).filter(key =>
            source ? before[key] !== after[key] : ['장소명','장소 유형','국가','위치'].includes(key) || before[key] !== after[key]
        ).map(label => ({label, before:before[label] || '없음', after:after[label] || '없음'})));
        setPrepared(stamp);setNext(continueAfter);onPlan(draft,candidate&&applied.length?{expectedParentVersion:candidate.parentVersion,apply:applied}:null,continueAfter);}
    return <div className="grid min-w-0 gap-5">
      <div className="place-editor-fields">
          <DatasetSection compact className="place-panel" title="기본정보" actions={source && <span className="text-xs text-slate-500">저장 기준 버전 {draft.baseVersion}</span>}>
            <div className="grid gap-4">
              <label className={field}>장소명 <span className="sr-only">필수</span><input aria-label="장소명" aria-required="true" aria-invalid={attempted&&!!nameError} aria-describedby={attempted&&nameError?'place-name-error':undefined} className={control} maxLength={120} value={v.name} placeholder="예: A캠프 추가 픽업 지점" onChange={e=>patch({name:e.target.value})}/></label>{attempted&&nameError&&<p id="place-name-error" role="alert" className="text-sm text-rose-700">{nameError}</p>}
              <div className="grid gap-4 sm:grid-cols-2"><label className={field}>장소 유형<AppSelect aria-label="장소 유형" className={control} value={v.placeType} onChange={e=>patch({placeType:e.target.value})}>{CATALOG_PLACE_TYPES.map(t=><option key={t} value={t}>{PLACE_TYPE_LABEL[t]}</option>)}</AppSelect></label><PlaceUsageControl key={source?.id??'new'} source={source} onChanged={onStatusChanged}/></div>
              {v.placeType==='OTHER'&&<label className={field}>기타 유형명<input aria-label="기타 유형명" className={control} maxLength={40} value={v.otherTypeLabel??''} onChange={e=>patch({otherTypeLabel:e.target.value||null})}/>{attempted&&otherError&&<span role="alert" className="text-rose-700">{otherError}</span>}</label>}
              <label className={field}>고객 표시명<input aria-label="표시명" className={control} maxLength={120} value={v.displayName??''} placeholder="비우면 장소 이름을 참고합니다" onChange={e=>patch({displayName:e.target.value||null})}/></label>
            </div>
          </DatasetSection>
          <DatasetSection compact className="place-panel" title="위치 지정" actions={<span className="text-xs text-slate-500">{coordinateState==='PRESENT'?'좌표 등록':coordinateError?'좌표 검토 필요':'좌표 미등록'}</span>}>
            <div className="grid gap-4"><PlaceAddressSearch onView={value=>{setPicking(false);setFocus(value);}}/><label className={field}>기존 장소로 지도 이동<input aria-label="지도에서 기존 장소 찾기" className={control} placeholder="기존 장소 이름 검색 · 좌표는 자동 입력하지 않습니다" value={mapSearch} onChange={e=>setMapSearch(e.target.value)}/></label>{mapSearch.trim()&&<div className="grid gap-2">{mapResults.length?mapResults.map(row=><DatasetButton key={row.id} disabled={placeCoordinateState(row.content)!=='PRESENT'} onClick={()=>setFocus({lat:row.content.latitude,lng:row.content.longitude,zoom:16,at:Date.now()})}>{row.content.name}{placeCoordinateState(row.content)!=='PRESENT'?' · 좌표 없음':''}</DatasetButton>):<p className="text-sm text-slate-500">이름이 일치하는 기존 장소가 없습니다.</p>}</div>}
            <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-slate-500">{picking?'지도를 눌러 새 위치를 지정하세요.':focus?'검색 위치를 보는 중입니다.':'회색 핀은 기존 장소입니다.'}</p><DatasetButton className="!h-11" variant={picking?'primary':'outline'} aria-pressed={picking} onClick={()=>setPicking(value=>!value)}>{picking?'위치 지정 중 · 완료':'지도에서 위치 지정'}</DatasetButton></div>
            <div role="region" aria-label="장소 위치 지도" className="h-[320px] overflow-hidden rounded-lg border border-slate-200 sm:h-[380px]"><DatasetPlaceFormMap relatedPlaces={relatedPlaces} latitude={coordinateState==='PRESENT'?v.latitude:null} longitude={coordinateState==='PRESENT'?v.longitude:null} focus={focus} clickableIcons={false} pickEnabled={picking} onPick={(latitude,longitude)=>{if(picking)patch({latitude,longitude,coordinateProvenance:{origin:'MAP',sourceId:null,note:'지도 지정'}});}}/></div>
            <div className="grid gap-4 sm:grid-cols-2"><label className={field}>위도 · 십진수<input aria-label="위도" aria-invalid={!!coordinateError} aria-describedby={coordinateError?'place-coordinates-error':undefined} type="number" step="any" className={control} value={v.latitude??''} onChange={e=>patch({latitude:e.target.value===''?null:Number(e.target.value),coordinateProvenance:{origin:'MANUAL',sourceId:null,note:'직접 입력'}})}/></label><label className={field}>경도 · 십진수<input aria-label="경도" aria-invalid={!!coordinateError} aria-describedby={coordinateError?'place-coordinates-error':undefined} type="number" step="any" className={control} value={v.longitude??''} onChange={e=>patch({longitude:e.target.value===''?null:Number(e.target.value),coordinateProvenance:{origin:'MANUAL',sourceId:null,note:'직접 입력'}})}/></label></div>{coordinateError&&<p id="place-coordinates-error" role="alert" className="text-sm text-rose-700">{coordinateError}</p>}
            <details className="border-t border-slate-100 pt-3"><summary className="cursor-pointer py-2 text-sm font-medium text-slate-600">좌표 붙여넣기</summary><div className="mt-3 flex flex-wrap gap-2"><label className={field+' flex-1'}><span className="sr-only">위도, 경도 쌍</span><input aria-label="좌표 쌍" className={control} placeholder="47.8512, 106.912" value={pasted} onChange={e=>setPasted(e.target.value)}/></label><DatasetButton className="!h-11" onClick={()=>{const pair=parsePlaceCoordinatePair(pasted);if(!pair){setPasteError('유효한 위도, 경도 두 값을 입력해주세요.');return;}patch({...pair,coordinateProvenance:{origin:'PASTE',sourceId:null,note:'좌표 쌍 붙여넣기'}});setPasteError('');}}>좌표 쌍 적용</DatasetButton></div>{pasteError&&<p role="alert" className="mt-2 text-sm text-rose-700">{pasteError}</p>}</details>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3"><p className="text-xs text-slate-500">입력 출처 · {origins[v.coordinateProvenance.origin]??'미확인'}</p><DatasetButton variant="ghost" onClick={()=>patch({latitude:null,longitude:null,coordinateProvenance:{origin:'MANUAL',sourceId:null,note:'좌표 명시 해제'}})}>좌표 해제</DatasetButton></div></div>
          </DatasetSection>
          <DatasetSection compact className="place-panel" title="소속 장소와 지역">
            <div className="grid gap-3">
              <label className={field}>상위 목적지 · 장소<AppSelect aria-label="부모 장소" className={control} value={v.parentPlaceId??''} onChange={e=>{parentRequest.current++;patch({parentPlaceId:e.target.value||null});setCandidate(null);setApplied([]);}}><option value="">상위 장소 없음 · 독립 장소</option>{data.places.filter(row=>row.id!==source?.id).map(row=><option key={row.id} value={row.id}>{row.content.name}</option>)}</AppSelect></label>
              <label className={field}>국가<input aria-label="장소 국가" className={control} maxLength={60} value={String(effective('country',v.country))} onChange={e=>{setApplied(old=>old.filter(key=>key!=='country'));patch({country:e.target.value,countryOrigin:'DIRECT',countryParent:null});}}/>{attempted&&countryError&&<span role="alert" className="text-rose-700">{countryError}</span>}</label>
              <fieldset className="min-w-0"><legend className="mb-2 text-sm font-medium text-slate-600">지역 · 권역{regionIds.length > 0 && ` · ${regionIds.length}개 선택`}</legend>
                {data.regions.length > 8 && <input className={control} aria-label="지역 찾기" placeholder="지역 이름 검색" value={regionSearch} onChange={e=>setRegionSearch(e.target.value)}/>}
                <div className="mt-1 flex max-h-40 flex-wrap gap-x-3 overflow-y-auto">{!visibleRegions.length && <p className="py-2 text-sm text-slate-500">{data.regions.length ? '검색 결과 없음' : '등록된 지역 없음'}</p>}{visibleRegions.map(row=><label key={row.id} className="flex min-h-11 items-center gap-2 px-1 text-sm"><input aria-label={`분류 ${row.content.name}`} type="checkbox" checked={regionIds.includes(row.id)} onChange={e=>{setApplied(old=>old.filter(key=>key!=='regionIds'));patch({regionIds:e.target.checked?[...regionIds,row.id]:regionIds.filter(id=>id!==row.id),classification:{mode:v.parentPlaceId?'EXCEPTION':'DIRECT',parentId:null,parentVersion:null}});}}/>{row.content.name}</label>)}</div></fieldset>

              {v.parentPlaceId&&<><DatasetButton className="!h-11" disabled={parentState.loading||loading} onClick={()=>{const request=++parentRequest.current;void readParent({variables:{parentId:v.parentPlaceId,current:v}}).then(result=>{if(request!==parentRequest.current)return;setCandidate(result.data?.catalogParentPlacePreview??null);setApplied([]);}).catch(()=>undefined);}}>{parentState.loading?'상위 정보 조회 중…':'상위 장소 정보 비교'}</DatasetButton>{parentState.error&&<p role="alert" className="text-sm text-rose-700">상위 장소 정보를 불러오지 못했습니다. 다시 비교해주세요.</p>}{candidate&&<fieldset className="grid gap-3 rounded-lg border border-violet-200 bg-violet-50 p-3"><legend className="text-sm font-semibold text-violet-800">선택한 상위 정보만 적용</legend>{[['country','국가'],['regionIds','지역 · 권역'],['accommodationId','연결 숙소']].map(([key,label])=><label key={key} className="flex min-h-11 items-start gap-2 text-sm"><input className="mt-1" aria-label={`부모 ${key} 적용`} type="checkbox" checked={applied.includes(key!)} onChange={e=>setApplied(old=>e.target.checked?[...old,key!]:old.filter(value=>value!==key))}/><span><b>{label}</b><span className="block text-xs leading-5 text-slate-600">{choiceLabel(key!,candidate.candidates[key!]!.before)} → {choiceLabel(key!,candidate.candidates[key!]!.after)}</span></span></label>)}</fieldset>}</>}
            </div>
          </DatasetSection>
          <DatasetSection compact className="place-panel" title="연결 숙소" >
            <div className="grid gap-4"><label className={field}>기존 숙소 선택<AppSelect aria-label="숙소 원본" className={control} value={accommodationId??''} onChange={e=>{setApplied(old=>old.filter(key=>key!=='accommodationId'));patch({accommodationId:e.target.value||null,accommodationParent:null,lodgingRole:e.target.value?(v.lodgingRole??'REPRESENTATIVE'):null});}}><option value="">숙소 연결 없음</option>{data.accommodations.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</AppSelect></label>
            {accommodationId?<><label className={field}>숙소와의 연결 용도<AppSelect aria-label="숙소 연결 용도" className={control} value={v.lodgingRole??''} onChange={e=>patch({lodgingRole:e.target.value||null})}><option value="">용도 선택</option>{Object.entries(roles).map(([key,label])=><option key={key} value={key}>{label}</option>)}</AppSelect></label>{attempted&&roleError&&<p role="alert" className="text-sm text-rose-700">{roleError}</p>}<PlaceLodgingRates key={accommodationId} id={accommodationId}/><p className="text-xs text-slate-500">조회는 숙소 원본을 변경하지 않습니다.</p><Link className="inline-block py-3 text-sm font-medium text-violet-700 underline" to={`/accommodations/${accommodationId}?${new URLSearchParams({returnTo:source?`/dataset/places/${source.id}/edit`:'/dataset/places/new'})}`}>숙소 상세 보기</Link><div className="border-t border-slate-100 pt-4"><h3 className="mb-2 text-sm font-semibold text-slate-900">같은 숙소의 다른 장소 {linked.length}건</h3>{linked.map(row=><p key={row.id} className="flex flex-wrap justify-between gap-2 border-b border-slate-100 py-3 text-sm"><Link className="text-violet-700 underline" to={`/dataset/places/${row.id}/edit`}>{row.content.name}</Link><span className="text-slate-500">{roles[row.content.lodgingRole]??'용도 미확인'}</span></p>)}<p className="mt-3 text-xs leading-5 text-slate-500">{source?'현재 장소를 제외한 목록입니다. 다른 장소와 자동 병합하지 않습니다.':'현재 초안은 저장 후 추가됩니다. 기존 대표 위치와 다른 장소는 유지합니다.'}</p></div></>:null}</div>
          </DatasetSection>
          <details className="rounded-xl border border-slate-200 bg-white p-5"><summary className="cursor-pointer text-sm font-semibold text-slate-700">메모 · 출처 · 편집 기준</summary><div className="mt-4 grid gap-4"><label className={field}>내부 메모<textarea aria-label="장소 메모" maxLength={2000} className={control+' !h-24'} value={v.internalNote??''} onChange={e=>patch({internalNote:e.target.value||null})}/></label><label className={field}>좌표 입력 출처<AppSelect aria-label="좌표 출처" className={control} value={v.coordinateProvenance.origin} onChange={e=>patch({coordinateProvenance:{...v.coordinateProvenance,origin:e.target.value}})}>{Object.entries(origins).map(([key,label])=><option key={key} value={key}>{label}</option>)}</AppSelect></label><label className={field}>좌표 원천 ID<input aria-label="좌표 원천 ID" className={control} value={v.coordinateProvenance.sourceId??''} onChange={e=>patch({coordinateProvenance:{...v.coordinateProvenance,sourceId:e.target.value||null}})}/></label><p className="break-all text-xs leading-5 text-slate-500">장소 ID {source?.id??'저장 시 생성'} · 기준 버전 {draft.baseVersion??'신규'}</p><DatasetButton onClick={()=>{setCandidate(null);setApplied([]);patch({countryOrigin:'DIRECT',countryParent:null,classification:{mode:v.parentPlaceId?'EXCEPTION':'DIRECT',parentId:null,parentVersion:null},accommodationParent:null});}}>상위 정보와 별도로 관리</DatasetButton><DatasetButton onClick={()=>{setApplied(keys=>keys.filter(key=>key!=='regionIds'));patch({regionIds:[],classification:{mode:'CLEARED',parentId:null,parentVersion:null}});}}>지역 분류 비우기</DatasetButton><DatasetButton onClick={onReload}>저장된 내용 다시 불러오기</DatasetButton></div></details>
      </div>
      <section className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4">
        {source && <label className={field}>변경 사유<input aria-label="변경 사유" className={control} value={reason} maxLength={500} placeholder="변경 이유를 입력해주세요" onChange={e=>onReason(e.target.value)}/></label>}{source&&attempted&&!reason.trim()&&<p role="alert" className="mt-2 text-sm text-rose-700">변경 사유를 입력해주세요.</p>}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {source && <DatasetButton data-page-back onClick={onCancel}>목록으로 · 초안 유지</DatasetButton>}
          {allowContinue && <DatasetButton disabled={loading} onClick={()=>plan(true)}>저장 후 새 장소 등록</DatasetButton>}
          <DatasetButton variant="primary" disabled={loading} onClick={()=>plan(false)}>{loading?'처리 중…':'장소 저장 미리보기'}</DatasetButton>
        </div>
      </section>
      {preview&&<section aria-label="장소 저장 확인" className="rounded-xl border border-violet-200 bg-violet-50 p-5"><h2 className="text-lg font-semibold text-slate-900">저장 내용 확인</h2><p className="mt-2 text-sm text-slate-600">{v.name} · {next?'저장 성공 후 새 장소 등록':'현재 장소 저장'}</p><dl className="mt-3 divide-y divide-violet-100">{reviewRows.map(row => <div key={row.label} className="grid gap-1 py-2 text-sm sm:grid-cols-[8rem_1fr]"><dt className="text-slate-600">{row.label}</dt><dd className="break-words">{source && <span className="text-slate-500">{row.before} → </span>}<strong>{row.after}</strong></dd></div>)}</dl>{!reviewRows.length && <p>변경된 값이 없습니다.</p>}{prepared!==stamp&&<p role="alert" className="mt-3 text-sm text-rose-700">미리보기 후 입력이 바뀌었습니다. 다시 미리보기를 만들어주세요.</p>}<div className="mt-4 flex gap-3"><DatasetButton disabled={loading} onClick={onDiscard}>계속 편집</DatasetButton><DatasetButton variant="primary" disabled={loading||prepared!==stamp} onClick={onConfirm}>{loading?'저장 중…':'변경 내용 저장'}</DatasetButton></div></section>}
    </div>;
}
