import { useLayoutEffect, useId, useRef, type ReactNode } from 'react';
import { JourneyIcon } from './JourneyIcon';

export function JourneyDialog({ title, onClose, busy = false, wide = false, children }: {
  title: string;
  onClose: () => void;
  busy?: boolean;
  wide?: boolean;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const element = dialog.current!;
    const opener = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  return <dialog ref={dialog} aria-labelledby={titleId}
    className={'journey-dialog' + (wide ? ' journey-dialog-wide' : '')}
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <header className="journey-dialog-heading">
      <h2 id={titleId}>{title}</h2>
      <button type="button" className="journey-icon-button" aria-label="닫기" title="닫기"
        disabled={busy} onClick={onClose}><JourneyIcon name="close"/></button>
    </header>
    <div className="journey-dialog-body">{children}</div>
  </dialog>;
}
