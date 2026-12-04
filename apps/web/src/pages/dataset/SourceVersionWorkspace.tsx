import {gql,useQuery} from '@apollo/client';
import {useEffect,useRef} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import type {CatalogSourceKind} from '../../features/dataset/catalog-version-hooks';
import {DatasetSection} from '../../features/dataset/ui';
import {SourceVersionComparison} from './SourceVersionComparison';
import {SavedVersionContent} from './SavedVersionContent';
import {JourneyIcon} from './JourneyIcon';

interface VersionSource {
  kind:CatalogSourceKind; entityId:string; currentVersionNumber:number;
  versions:{number:number;recordedAt:string;reason:string}[];
}
const VERSION_WORK = gql`query VersionWork($kind:CatalogSourceKind!,$id:ID!,$number:Int!) {
  catalogVersionWork(kind:$kind,id:$id,number:$number)
}`;
function VersionAuthor({source,number}:{source:VersionSource;number:number}) {
  const {data,loading,error}=useQuery<{catalogVersionWork:{workId:string;actorLabel:string|null}|null}>(VERSION_WORK,{
    variables:{kind:source.kind,id:source.entityId,number},
  });
  if (loading) return null;
  const work=data?.catalogVersionWork;
  if (!work) return <span>{error?'작업자 조회 실패':'작업자 미기록'}</span>;
  const params=new URLSearchParams({kind:source.kind,id:source.entityId,version:String(number),work:work.workId});
  return <Link className="text-violet-700" to={'?'+params}>{work.actorLabel??'작업자 미기록'} · 작업 기록</Link>;
}

function SavedVersionList({source,number,href}: {source:VersionSource;number:number;href:(v:number)=>string}) {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const container = list.current;
    const row = container?.querySelector<HTMLElement>('[aria-current]');
    if (!container || !row) return;
    const bounds = container.getBoundingClientRect();
    const active = row.getBoundingClientRect();
    if (active.bottom > bounds.bottom) container.scrollTop += active.bottom - bounds.bottom;
    else if (active.top < bounds.top) container.scrollTop += active.top - bounds.top;
  }, [number, source]);

  return <DatasetSection compact title="저장 버전">
        {source.versions.length ? <ul ref={list} aria-label="저장된 버전" className="max-h-36 min-w-0 divide-y divide-slate-100 overflow-y-auto border-t border-slate-100 md:max-h-[65vh]">
            {source.versions.map(version => <li key={version.number}>
              <Link to={href(version.number)}
                aria-current={version.number === number ? 'page' : undefined}
                className="grid min-h-12 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 rounded-md px-3 py-2 text-sm hover:bg-slate-50 focus-visible:outline-violet-600 aria-[current=page]:bg-violet-50 aria-[current=page]:text-violet-800">
                <span className="flex flex-wrap items-center gap-2 font-semibold">버전 {version.number}
                  {version.number === source.currentVersionNumber && <span className="rounded bg-slate-100 px-1.5 text-xs font-medium text-slate-600">최신</span>}
                  {version.number === number && <span className="text-xs font-medium text-violet-700">조회 중</span>}
                </span>
                <JourneyIcon name="right" className="row-span-2 text-slate-500"/>
                <span className="flex flex-wrap gap-x-3 gap-y-1">
                  <time className="text-xs text-slate-500" dateTime={version.recordedAt}>{new Date(version.recordedAt).toLocaleString('ko-KR', {dateStyle:'medium', timeStyle:'short'})}</time>
                  {version.reason && <span className="min-w-0 break-words text-slate-700">{version.reason}</span>}
                </span>
              </Link>
            </li>)}
          </ul> : <p role="status">저장된 버전이 없습니다.</p>}
  </DatasetSection>;
}


export function SourceVersionWorkspace({source}: {source:VersionSource}) {
  const [params] = useSearchParams();
  const number = params.has('version') ? Number(params.get('version')) : source.currentVersionNumber;
  const selected = source.versions.find(v=>v.number===number);
  const first = !source.versions.some(v=>v.number<number);
  const snapshot = params.get('view')!=='changes' || first;
  function href(v:number,view?:'changes') {
    const next = new URLSearchParams({kind:source.kind,id:source.entityId,version:String(v)});
    if (view) next.set('view',view);
    return '?'+next;
  }
  const restore = new URLSearchParams({kind:source.kind,id:source.entityId,version:String(number),restore:'1'});
  return <div className="grid min-w-0 items-start gap-4 md:grid-cols-[minmax(12rem,17rem)_minmax(0,1fr)]">
    <SavedVersionList source={source} number={number} href={href}/>
    {!selected ? <p role="alert">저장된 버전 목록에서 조회할 버전을 선택해주세요.</p> :
    <article className="grid min-w-0 gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5" aria-label="선택한 버전 상세">
      <header className="grid gap-1">
        <h2 className="font-semibold">버전 {number} {number===source.currentVersionNumber && <small className="text-violet-700">최신</small>}</h2>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-slate-600">
          <time dateTime={selected.recordedAt}>{new Date(selected.recordedAt).toLocaleString('ko-KR',{dateStyle:'medium',timeStyle:'short'})}</time>
          <VersionAuthor source={source} number={number}/>
        </div>
        {selected.reason && <p className="text-sm">{selected.reason}</p>}
      </header>
      <nav className="dataset-tabs" aria-label="버전 상세 보기">
        <Link aria-current={snapshot?'page':undefined} to={href(number)}>기본정보</Link>
        {!first && <Link aria-current={!snapshot?'page':undefined} to={href(number,'changes')}>변경 내용</Link>}
      </nav>
      {snapshot ? <SavedVersionContent selected={{kind:source.kind,entityId:source.entityId,number}}/> :
        <SourceVersionComparison key={number} source={source} to={number}/>}
      {snapshot && number<source.currentVersionNumber && <Link className="justify-self-start text-sm font-semibold text-violet-700" to={'?'+restore}>이 버전에서 값 가져오기</Link>}
    </article>}
  </div>;
}
