import {useState} from 'react';
import {usageCompositionDifference, usageContentDifferences} from '@tour/validation';
import {AppSelect} from '../../components/AppSelect';
import {useCatalogContentVersion, type CatalogSourceKind} from '../../features/dataset/catalog-version-hooks';
import {usageDisplayValue, usageFieldLabel} from '../../features/dataset/usage-display';
import {DatasetReviewTable, datasetControlClass} from '../../features/dataset/ui';

interface Source {
  kind: CatalogSourceKind;
  entityId: string;
  currentVersionNumber: number;
  versions: {number:number}[];
}

export function SourceVersionComparison({source,to}: {source:Source;to:number}) {
  const numbers = source.versions.map(v => v.number).sort((a,b) => b-a);
  const [chosenFrom,setFrom] = useState<number|null>(null);
  const earlier = numbers.filter(n => n < to);
  const from = chosenFrom ?? earlier[0] ?? null;
  const before = useCatalogContentVersion(source.kind,source.entityId,from);
  const after = useCatalogContentVersion(source.kind,source.entityId,to);
  const old = before.data?.catalogContentVersion, next = after.data?.catalogContentVersion;
  const ready = old?.number === from && next?.number === to && old && next;
  const changes = ready ? usageContentDifferences(old.content,next.content) : [];
  const composition = ready && usageCompositionDifference(old.content.placementManifest,next.content.placementManifest).composition;

  return (
    <div className="grid min-w-0 gap-4">
      <div className="flex">
        <label className="grid gap-1 text-sm font-medium">이전 버전
          <AppSelect className={datasetControlClass} value={from ?? ''} disabled={!earlier.length} onChange={e=>setFrom(Number(e.target.value))}>
            {!earlier.length && <option value="">이전 버전 없음</option>}
            {earlier.map(n=><option key={n} value={n}>v{n}</option>)}
          </AppSelect>
        </label>
      </div>
      {from === null ? <p>처음 저장한 버전입니다.</p> :
        before.loading || after.loading ? <p role="status">변경 내용을 불러오는 중입니다.</p> :
        before.error || after.error || !ready ? <p role="alert">선택한 버전을 불러오지 못했습니다.</p> :
        <>
          {changes.length>0 && <DatasetReviewTable className="w-full table-fixed text-left">
            <caption className="sr-only">원본의 버전별 변경값</caption>
            <thead><tr><th>변경 항목</th><th>이전 v{from}</th><th>이후 v{to}</th></tr></thead>
            <tbody>{changes.map(field=><tr className="[overflow-wrap:anywhere]" key={field.path}>
              <th scope="row">{usageFieldLabel(field.path)}</th>
              <td>{usageDisplayValue(field.path,field.reference)}</td>
              <td>{usageDisplayValue(field.path,field.target)}</td>
            </tr>)}</tbody>
          </DatasetReviewTable>}
          {composition && <p>직접 배치 · 추가 {composition.added} · 제외 {composition.removed} · 변경 {composition.changed}</p>}
          {!composition && !changes.length && <p>비교할 항목의 값이 같습니다.</p>}
        </>}
    </div>
  );
}
