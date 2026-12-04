import {Link} from 'react-router-dom';
import {bulkKindLabels,type BulkKind} from '@tour/validation';
export function BulkLink({kind,ids=[],label}:{kind:BulkKind;ids?:string[];label?:string}){return <Link className="inline-flex min-h-11 items-center rounded-xl border border-violet-200 bg-white px-4 text-sm font-semibold text-violet-700 hover:bg-violet-50 focus-visible:outline-violet-500" to={'/dataset/bulk?'+new URLSearchParams({kind,...(ids.length?{ids:JSON.stringify(ids)}:{})})}>{label ?? `${bulkKindLabels[kind]} 대량 관리${ids.length ? ` · 선택 ${ids.length}개` : ''}`}</Link>;}
