import type {SVGProps} from 'react';
import {EditIcon} from '../../components/EditActionLabel';
const paths = {
 search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></>,
 refresh: <><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 7a7 7 0 0 1 12-1l2 3M4 15l2 3a7 7 0 0 0 12-1"/></>,
 reset: <><path d="M4 5v5h5M4 9a8 8 0 1 1 1 8"/><path d="M12 8v5l3 2"/></>,
 columns: <><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/></>,
 expand: <><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/></>,
 collapse: <><path d="M3 8h5V3m8 0v5h5M3 16h5v5m8 0v-5h5"/></>,
 sort: <><path d="M7 4v16m-4-4 4 4 4-4M13 5h8m-8 5h6m-6 5h4"/></>,
 left:<path d="m14 6-6 6 6 6"/>, right:<path d="m10 6 6 6-6 6"/>,
 down:<path d="m6 9 6 6 6-6"/>, close:<path d="m6 6 12 12M6 18 18 6"/>,
 more:<><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
 list:<><path d="M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1"/></>,
 usage:<><rect x="4" y="5" width="16" height="16" rx="2"/><path d="M8 3v4m8-4v4M4 10h16m-11 5 2 2 4-4"/></>,
} as const;
export function JourneyIcon({name,...props}:SVGProps<SVGSVGElement>&{name:keyof typeof paths|'edit'}) {
 if(name==='edit')return <EditIcon {...props}/>;
 return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...props}>{paths[name]}</svg>;
}
