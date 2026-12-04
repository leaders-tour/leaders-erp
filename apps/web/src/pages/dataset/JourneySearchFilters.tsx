import { AppSelect } from '../../components/AppSelect';
import { RefreshButton } from '../../components/RefreshButton';
import {DatasetSearchSection, DatasetFilterChoices, DatasetSearchInput, DatasetSearchPicker} from '../../features/dataset/DatasetSearchSection';
import {useId, useMemo, useState, type ReactNode} from 'react';
import type {JourneyComparison, JourneyListState} from '@tour/validation';
import type {JourneyWorkspaceRow} from '../../features/dataset/journey-workspace';
import {datasetControlClass} from '../../features/dataset/ui';
import {JourneyIcon} from './JourneyIcon';

const control = datasetControlClass + ' !w-full !min-w-0';
const initialFilters = {
  search: '', country: '', region: '', minDays: '', maxDays: '', status: '', draftOnly: false,
  includeKind: '', includeId: '', relation: 'ANY', condition: '',
  minSaturation: '', maxSaturation: '', dayExcess: false,
} as const;
const statuses = [['', '전체'], ['ACTIVE', '사용 중'], ['INACTIVE', '사용 중지']] as const;
const kinds: Record<string, string> = {BLOCK: '블록', ELEMENT: '요소·세트', PLACE: '장소'};


function Field({label, children}: {label: string; children: ReactNode}) {
  return <label className="journey-filter-field">{label}{children}</label>;
}

function NumberRange({label, prefix, unit, min, max, low, high, changeLow, changeHigh}: {
  label: string; prefix: string; unit: string; min: number; max?: number; low: string; high: string;
  changeLow: (value: string) => void; changeHigh: (value: string) => void;
}) {
  const id = useId();
  const days = unit === '일';
  const invalid = [low, high].some(v => v && (Number(v) < min || (max !== undefined && Number(v) > max) || (days && !Number.isInteger(Number(v)))));
  const error = invalid ? (days ? '1~60 사이의 일수를 입력하세요.' : '0 이상의 값을 입력하세요.')
    : low && high && Number(low) > Number(high) ? '최대값을 최소값 이상으로 입력하세요.' : '';
  return <fieldset className="journey-period"><legend>{label}</legend><div>
    {(['최소', '최대'] as const).map((bound, i) => <span className="journey-range-part" key={bound}>
      {i === 1 && <span aria-hidden="true">–</span>}
      <input className={control} type="number" min={min} max={max} step={days ? 1 : 'any'}
        aria-label={days ? '여정 ' + bound + ' 일수' : prefix + ' ' + bound} placeholder={bound}
        aria-invalid={!!error} aria-describedby={error ? id : undefined} value={i ? high : low}
        onChange={e => (i ? changeHigh : changeLow)(e.target.value)}/>
    </span>)}<span>{unit}</span></div>
    {error && <p id={id} role="status" className="journey-range-error">{error}</p>}
  </fieldset>;
}

interface Props {
  state: JourneyListState; rows: JourneyWorkspaceRow[]; filter: (patch: Partial<JourneyListState>) => void;
  comparison: JourneyComparison; onComparison: (patch: Partial<JourneyComparison>) => void;
  loading: boolean; refresh: () => void;
}
export function JourneySearchFilters({state, rows, filter, comparison, onComparison, loading, refresh}: Props) {
  const [advanced, setAdvanced] = useState(false);
  const advancedId = useId();
  const countries = [...new Set(rows.flatMap(r => r.countries))].sort((a,b) => a.localeCompare(b, 'ko'));
  const regions = [...new Map(rows.flatMap(r => r.regions).map(r => [r.id, r])).values()].sort((a,b) => a.name.localeCompare(b.name, 'ko'));
  const options = useMemo(() => [...new Map(rows.flatMap(r => r.includes)
    .filter(i => !state.includeKind || i.kind === state.includeKind).map(i => [i.kind + ':' + i.id, i])).values()]
    .sort((a,b) => a.name.localeCompare(b.name, 'ko')), [rows, state.includeKind]);
  const active = (Object.keys(initialFilters) as (keyof typeof initialFilters)[]).some(k => state[k] !== initialFilters[k]);
  const advancedCount = [state.includeId, state.includeId && state.relation !== 'ANY', state.condition,
    state.minSaturation || state.maxSaturation, state.dayExcess].filter(Boolean).length;

  return <DatasetSearchSection title="여정 검색" label="여정 검색과 비교 조건" className="journey-search" onReset={() => filter(initialFilters)} resetDisabled={!active}
    actions={<RefreshButton aria-label="자료 새로고침" title="자료 새로고침" disabled={loading} onClick={refresh}/>}>
    <div className="journey-search-fields">
      <Field label="여정 이름·ID"><DatasetSearchInput className={control} aria-label="여정 검색" placeholder="이름 또는 ID 검색" value={state.search} maxLength={500} onChange={e => filter({search:e.target.value})}/></Field>
      <Field label="국가"><AppSelect className={control} aria-label="여정 국가 필터" value={state.country} onChange={e => filter({country:e.target.value})}><option value="">전체 국가</option>{countries.map(c => <option key={c}>{c}</option>)}</AppSelect></Field>
      <Field label="권역"><AppSelect className={control} aria-label="여정 권역 필터" value={state.region} onChange={e => filter({region:e.target.value})}><option value="">전체 권역</option>{regions.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</AppSelect></Field>
      <NumberRange label="여행 기간" prefix="여정" unit="일" min={1} max={60} low={state.minDays} high={state.maxDays}
        changeLow={minDays => filter({minDays})} changeHigh={maxDays => filter({maxDays})}/>
    </div>
    <div className="dataset-search-footer">
      <div className="search-independent-filters"><DatasetFilterChoices label="사용 상태" value={state.status} options={statuses} onChange={status => filter({status})}/>
        <label><input type="checkbox" checked={state.draftOnly} onChange={e => filter({draftOnly: e.target.checked})}/>작성 중만 보기</label></div>
      <button className="journey-advanced-button" type="button" aria-controls={advancedId} aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}>
        상세 조건{advancedCount > 0 && <b>{advancedCount}</b>}<JourneyIcon name="down"/></button>
    </div>
    <div id={advancedId} hidden={!advanced} className="journey-advanced-panel">
      <div className="journey-inclusion-fields">
        <Field label="포함 항목 종류"><AppSelect aria-label="포함 항목 종류" className={control} value={state.includeKind}
          onChange={e => filter({includeKind:e.target.value as JourneyListState['includeKind'], includeId:''})}>
          <option value="">전체 종류</option>{Object.entries(kinds).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</AppSelect></Field>
        <DatasetSearchPicker key={state.includeKind} label="포함 항목" ariaLabel="여정 포함 원본" options={options.map(o=>({id:o.id,label:o.name+' · '+(kinds[o.kind]??o.kind),key:o.kind+o.id}))} value={state.includeId} onChange={includeId => filter({includeId})}/>
        <Field label="포함 관계"><AppSelect aria-label="여정 포함 관계" className={control} disabled={!state.includeId} value={state.relation} onChange={e => filter({relation:e.target.value as JourneyListState['relation']})}>
          <option value="ANY">직접·하위 모두</option><option value="DIRECT">직접 포함</option><option value="NESTED">하위 구성을 통해 포함</option></AppSelect></Field>
      </div>
      <div className="journey-condition-fields">
        <Field label="일정 조건"><AppSelect aria-label="여정 상세 조건" className={control} value={state.condition} onChange={e => filter({condition:e.target.value as JourneyListState['condition']})}>
          <option value="">전체 조건</option><option value="GROUPS">조별 구간 있음</option><option value="RESERVATION">예약 필요 요소 포함</option><option value="OVERRIDES">개별 조정값 있음</option><option value="DIFFERENCE">최신 참조 버전 차이</option><option value="TEMPORARY">현재 임시 검토 원본 포함</option><option value="PENDING">계산·기준 확인 필요</option></AppSelect></Field>
        <NumberRange label="평균 포화도" prefix="평균 포화도" unit="%" min={0} low={state.minSaturation} high={state.maxSaturation}
          changeLow={minSaturation => filter({minSaturation})} changeHigh={maxSaturation => filter({maxSaturation})}/>
        <label className="journey-excess-check"><input type="checkbox" checked={state.dayExcess} onChange={e => filter({dayExcess:e.target.checked})}/>100% 초과 일차 있음</label>
      </div>
      <details className="journey-comparison-settings"><summary><JourneyIcon name="down"/>평균 계산 기준</summary><div className="grid gap-3 sm:grid-cols-2">
        <Field label="포화도 집계 방식"><AppSelect aria-label="여정 포화도 집계 방식" className={control} value={comparison.saturation} onChange={e => onComparison({saturation:e.target.value as JourneyComparison['saturation']})}>
          <option value="UNSET">집계 방식 미설정</option><option value="NEEDED_OVER_AVAILABLE">필요시간 합계 ÷ 가용시간 합계</option><option value="DAILY_MEAN">일차별 값 동일 가중 평균</option></AppSelect></Field>
        <Field label="피로도 집계 방식"><AppSelect aria-label="여정 피로도 집계 방식" className={control} value={comparison.fatigue} onChange={e => onComparison({fatigue:e.target.value as JourneyComparison['fatigue']})}>
          <option value="UNSET">집계 방식 미설정</option><option value="DAILY_MEAN">같은 모델의 일차별 동일 가중 평균</option></AppSelect></Field></div>
        <p>목록 비교에만 적용합니다. 계산에 필요한 값이 없으면 계산 대기로 표시합니다.</p></details>
    </div>
  </DatasetSearchSection>;
}
