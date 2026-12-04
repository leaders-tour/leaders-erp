import { forwardRef, type SelectHTMLAttributes } from 'react';

/** Shared single-choice picker. Native listboxes keep their multiple/size semantics. */
export const AppSelect = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function AppSelect({ className, multiple, size, ...props }, ref) {
    const dropdown = !multiple && (size ?? 1) <= 1;
    return <select ref={ref} multiple={multiple} size={size} {...props}
      className={[dropdown && 'app-select', className].filter(Boolean).join(' ')}/>;
  },
);
