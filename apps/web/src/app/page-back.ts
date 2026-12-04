import type { Location, NavigateFunction, NavigationType } from 'react-router-dom';

const datasetLists: Record<string, string> = {
  PLACE: '/dataset/places', REGION: '/dataset/places?tab=regions',
  ROUTE: '/dataset/telemetry/routes', BLOCK: '/dataset/blocks', JOURNEY: '/dataset/templates',
};

const workspaces = new Set([
  '/', '/login', '/confirmed-trips', '/guides', '/drivers', '/accommodations',
  '/confirmation-builder', '/itinerary-templates', '/customers', '/deal-pipeline',
  '/contracts/review', '/contracts/payments', '/outreach/leads', '/todos/list',
  '/regions/list', '/settings', '/events/list', '/connections/list', '/multi-day-blocks/list',
  '/locations/list', '/location-guides', '/admin/employees', '/admin/pricing-policies',
  '/documents/confirmation/render', '/documents/estimate/render',
]);

/** A direct URL or a freshly opened tab must have a real, internal parent. */
export function parentPage(pathname: string, search = ''): string | null {
  const path = pathname.replace(/\/+$/, '') || '/';
  const q = new URLSearchParams(search);
  const named = (key: string) => encodeURIComponent(q.get(key) ?? '');
  if (workspaces.has(path)) return null;
  if (path === '/itinerary-builder') {
    if (q.get('confirmedTripId')) return '/confirmed-trips/' + named('confirmedTripId');
    if (q.get('planId')) return '/plans/' + named('planId');
    if (q.get('userId')) return '/customers/' + named('userId') + '/plans';
    if (q.get('templateId')) return '/itinerary-templates/' + named('templateId');
    return null;
  }
  if (path === '/documents/confirmation') return q.get('confirmedTripId') ? '/confirmed-trips/' + named('confirmedTripId') : '/confirmed-trips';
  if (path === '/documents/estimate') return '/itinerary-builder';
  if (path === '/dataset/places') return q.has('regionId') ? '/dataset/places?tab=regions' : null;
  if (['/dataset/blocks','/dataset/templates','/dataset/elements'].includes(path)) return q.has('editor') ? path : null;
  if (path === '/dataset/telemetry' || path === '/dataset/telemetry/routes') {
    return q.get('screen') === 'rules' ? '/dataset/telemetry?screen=visits' : null;
  }
  if (path.startsWith('/dataset/places/regions/')) return '/dataset/places?tab=regions';
  if (path.startsWith('/dataset/places/routes/')) return '/dataset/places/route-observations';
  if (path.startsWith('/dataset/places/')) return '/dataset/places';
  if (path.startsWith('/dataset/elements/')) return '/dataset/elements';
  if (path === '/dataset/jobs') return '/dataset/history';
  if (path === '/dataset/composition-import') return '/dataset/import?' + new URLSearchParams({kind:q.get('kind') || 'SET'});
  if (path === '/dataset/import') return '/dataset/bulk?' + new URLSearchParams({kind:q.get('kind') || 'ELEMENT'});
  if (path.startsWith('/dataset/')) return datasetLists[q.get('kind') ?? ''] ?? '/dataset/elements';
  if (path.startsWith('/confirmation-documents/')) return '/confirmation-builder';
  if (path.startsWith('/customers/')) return '/customers';
  if (path.startsWith('/plans/') && !path.includes('/versions/')) return '/customers';
  if (path.includes('/versions/') && !path.endsWith('/edit')) return path.slice(0,path.indexOf('/versions/'));
  if (path.startsWith('/admin/pricing-policies/')) return '/admin/pricing-policies';
  if (path.startsWith('/locations/stays/') && !path.endsWith('/edit')) return '/multi-day-blocks/list';
  if (path.endsWith('/edit')) return path.slice(0,-5);
  const parent = path.slice(0,path.lastIndexOf('/'));
  if (['/regions','/events','/connections','/multi-day-blocks','/locations'].includes(parent)) return parent + '/list';
  return parent || '/';
}

type Entry = Pick<Location,'pathname'|'search'|'hash'|'key'>;
type ReturnEntry = {index:number; href:string};
function screen(entry: Entry) {
  const q = new URLSearchParams(entry.search);
  return JSON.stringify([entry.pathname,...['editor','view','screen','raw','useId','jobId','id','regionId','userId','planId','confirmedTripId','templateId'].map(k=>q.get(k))]);
}

/** Remember the originating history entry, skipping pushes for filters on the same screen. */
export function trackPageReturns(initial: Entry) {
  let previous = initial;
  let index = Number(window.history.state?.idx ?? 0);
  let origin: ReturnEntry | undefined = window.history.state?.erpPageOrigin;
  return (next: Entry, action: NavigationType) => {
    if (next.key === previous.key) return;
    const state = window.history.state;
    const nextIndex = Number(state?.idx ?? 0);
    if (action === 'POP') origin = state?.erpPageOrigin;
    else if (previous.pathname === '/login' || previous.pathname === '/') origin = undefined;
    else if (action === 'PUSH' && screen(previous) !== screen(next)) {
      origin = {index, href:previous.pathname + previous.search + previous.hash};
    }
    if (action !== 'POP') window.history.replaceState({...state,erpPageOrigin:origin}, '');
    previous = next;
    index = nextIndex;
  };
}

export function pageOrigin(): ReturnEntry | undefined {
  const {idx,erpPageOrigin} = window.history.state ?? {};
  if (erpPageOrigin && Number.isInteger(erpPageOrigin.index) && erpPageOrigin.index >= 0 && erpPageOrigin.index < idx
      && typeof erpPageOrigin.href === 'string' && /^\/(?!\/)/.test(erpPageOrigin.href)) return erpPageOrigin;
}

export function returnToPage(navigate: NavigateFunction, fallback?: string) {
  const origin = pageOrigin();
  if (origin) navigate(origin.index - window.history.state.idx);
  else navigate(fallback ?? parentPage(window.location.pathname,window.location.search) ?? '/', {replace:true});
}
