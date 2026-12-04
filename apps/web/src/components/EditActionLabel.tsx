import type {ReactNode, SVGProps} from 'react';

export function EditIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...props}>
      <path d="m15 4 5 5M4 20l5-1L20 8a2 2 0 0 0-5-5L4 15z"/>
    </svg>
  );
}

export function EditActionLabel({children}: {children: ReactNode}) {
  return <span className="inline-flex items-center gap-[6px] align-middle"><EditIcon className="shrink-0"/><span>{children}</span></span>;
}
