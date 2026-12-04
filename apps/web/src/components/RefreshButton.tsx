import type { ButtonHTMLAttributes } from 'react';

export function RefreshIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M20 4v6h-6M4 20v-6h6"/><path d="M5 9a7 7 0 0 1 12-4l3 5M4 14l3 5a7 7 0 0 0 12-4"/>
  </svg>;
}

export function RefreshButton({ 'aria-label': label = '새로고침', title = label, ...props }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'>) {
  return <button type="button" aria-label={label} title={title} {...props} className="refresh-icon-button"><RefreshIcon/></button>;
}
