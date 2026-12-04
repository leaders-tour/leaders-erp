import {Navigate,useSearchParams} from 'react-router-dom';

/** Existing references open the exact saved snapshot inside history. */
export function DatasetPinnedVersionPage() {
  const [params] = useSearchParams();
  const next = new URLSearchParams(params);
  if (next.has('id') || next.has('useId')) {
    next.set('view','snapshot');
    if (next.has('id') && !next.has('useId')) {
      if (!next.has('kind')) next.set('kind','ELEMENT');
      if (!next.has('version')) next.set('version','1');
    }
  } else {
    next.set('pick','1');
  }
  return <Navigate replace to={'/dataset/history?'+next}/>;
}
