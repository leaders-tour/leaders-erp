import {gql,useQuery} from '@apollo/client';
import type {ElementAnalysis,ElementFields} from '@tour/validation';
import {DatasetButton} from '../../features/dataset/ui';

const QUERY=gql`query ElementLocaleSummary($input:JSON!){catalogElementValueAnalysis(input:$input)}`;
export function ElementLocaleSummary({type,action,fields,entityId,version}:{type:string;action:string;fields:ElementFields;entityId:string|null;version:number|null}){
  // Only locale dependencies trigger this read. The API uses the saved place version,
  // so a later edit to the place cannot silently alter an existing element's summary.
  const localeFields=Object.fromEntries(['startLocation','regionCondition','countryRule','timezoneRule'].filter(key=>Object.hasOwn(fields,key)).map(key=>[key,fields[key]]));
  const query=useQuery<{catalogElementValueAnalysis:ElementAnalysis}>(QUERY,{variables:{input:{entityId,expectedVersionNumber:version,definition:{schemaVersion:1,type,action,participation:'INHERIT',note:'',fields:localeFields}}},fetchPolicy:'network-only',notifyOnNetworkStatusChange:true});
  const rows=query.data?.catalogElementValueAnalysis.rows;
  return <section aria-label="국가와 시간대" className="element-locale-summary sm:col-span-2">
    <div className="element-locale-heading"><h3>국가·시간대</h3><span>장소에서 확인 · 기존 설정 유지</span></div>
    <div className="element-locale-values" aria-live="polite">{(['countryRule','timezoneRule'] as const).map(key=>{
      const row=rows?.find(r=>r.key===key),loading=query.loading;
      return <div key={key}><span>{key==='countryRule'?'국가':'시간대'}</span><strong>{loading?'확인 중…':query.error?'조회하지 못함':row?.textValue??'미정'}</strong><p>{loading?'연결 장소의 정보를 확인하고 있습니다.':query.error?'다시 조회해 주세요. 기존 설정은 유지됩니다.':row?.message??'장소 정보가 확인되면 표시합니다.'}</p></div>;
    })}</div>
    {query.error&&<DatasetButton onClick={()=>void query.refetch()}>다시 조회</DatasetButton>}
    {type==='MOVEMENT'&&<p className="element-locale-footnote">출발 장소 기준입니다. 도착지의 시간대로 자동 변경하지 않습니다.</p>}
  </section>;
}
