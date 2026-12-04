import { useLayoutEffect, useRef, useState } from 'react';
import { allocateItineraryRowHeights, balancedItinerarySplit } from '../utils/itinerary-row-layout';

const CELL_SAFETY_PX = 2;

function number(value: string): number {
  return Number.parseFloat(value) || 0;
}

/** Measure the rendered font and wrapping, rather than counting newline characters. */
function measureRow(row: HTMLElement): number {
  const pairs = Array.from(row.querySelectorAll<HTMLElement>('.estimate-itinerary-cell--paired-lines'));
  pairs.forEach((cell) => cell.style.removeProperty('--itinerary-paired-grid-rows'));
  const lines = pairs.map((cell) => Array.from(cell.querySelectorAll<HTMLElement>(':scope > .estimate-itinerary-line')));
  const count = Math.max(0, ...lines.map((items) => items.length));
  if (count > 0) {
    // Time and schedule must use the same track when one sentence wraps.
    const tracks = Array.from({ length: count }, (_, index) => Math.ceil(Math.max(
      ...lines.map((items) => items[index] ? number(getComputedStyle(items[index]!).height) : 0),
      ...pairs.map((cell) => number(getComputedStyle(cell).lineHeight)),
    )));
    pairs.forEach((cell) => cell.style.setProperty('--itinerary-paired-grid-rows', tracks.map((height) => `${height}px`).join(' ')));
  }

  return Math.max(0, ...Array.from(row.children, (node) => {
    const cell = node as HTMLElement;
    const style = getComputedStyle(cell);
    const content = cell.querySelector<HTMLElement>('.estimate-itinerary-cell');
    return (content?.offsetHeight ?? cell.scrollHeight)
      + number(style.paddingTop) + number(style.paddingBottom)
      + number(style.borderTopWidth) + number(style.borderBottomWidth) + CELL_SAFETY_PX;
  }));
}

function hasClippedContent(root: HTMLElement): boolean {
  return Array.from(root.querySelectorAll<HTMLElement>('.estimate-itinerary-table-cell')).some((cell) => {
    const content = cell.querySelector<HTMLElement>('.estimate-itinerary-cell');
    if (!content) return false;
    const outer = cell.getBoundingClientRect();
    const inner = content.getBoundingClientRect();
    const tolerance = 0.75;
    return inner.top < outer.top - tolerance || inner.bottom > outer.bottom + tolerance
      || inner.left < outer.left - tolerance || inner.right > outer.right + tolerance
      || content.scrollHeight > content.clientHeight + 1 || content.scrollWidth > content.clientWidth + 1;
  });
}

export function useItineraryLayout<T>(initialPages: T[][], editable = false) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [pagination, setPagination] = useState({ source: initialPages, pages: initialPages });
  const [layoutError, setLayoutError] = useState<string | null>(null);
  const pages = pagination.source === initialPages ? pagination.pages : initialPages;

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let cancelled = false;
    let frame = 0;
    const fail = (message: string) => {
      root.dataset.estimatePage2LayoutReady = 'false';
      root.dataset.estimatePage2LayoutError = message;
      setLayoutError(message);
    };
    const measure = () => {
      if (cancelled || document.fonts.status !== 'loaded'
        || Array.from(root.querySelectorAll('img')).some((image) => !image.complete)) return;
      const sections = Array.from(root.querySelectorAll<HTMLElement>('.estimate-sheet-itinerary'));
      const nextPages: T[][] = [];
      let split = false;
      for (const [pageIndex, section] of sections.entries()) {
        const table = section.querySelector<HTMLElement>('.estimate-itinerary-table');
        if (!table || table.clientHeight === 0) return;
        const rows = Array.from(table.querySelectorAll<HTMLElement>('.estimate-itinerary-table-row'));
        const minimums = rows.map(measureRow);
        const available = table.clientHeight - number(getComputedStyle(table).getPropertyValue('--itinerary-table-head-height'));
        const heights = allocateItineraryRowHeights(minimums, available);
        const pageRows = pages[pageIndex] ?? [];
        if (!heights) {
          const at = balancedItinerarySplit(minimums);
          if (at === 0) {
            fail('한 날짜의 내용이 일정표 한 페이지를 초과합니다. 해당 날짜의 일정을 나누어 주세요.');
            return;
          }
          nextPages.push(pageRows.slice(0, at), pageRows.slice(at));
          split = true;
        } else {
          table.style.setProperty('--itinerary-body-grid-rows', heights.map((height) => `${height}px`).join(' '));
          nextPages.push(pageRows);
        }
      }
      if (split) {
        setPagination({ source: initialPages, pages: nextPages });
        return;
      }
      if (hasClippedContent(root)) {
        fail('일정표에 표시할 공간이 부족합니다. PDF 생성 전에 일정표 배치를 확인해 주세요.');
        return;
      }
      root.dataset.estimatePage2LayoutError = '';
      root.dataset.estimatePage2LayoutReady = 'true';
      setLayoutError(null);
    };
    const schedule = () => {
      if (cancelled) return;
      root.dataset.estimatePage2LayoutReady = 'false';
      root.dataset.estimatePage2LayoutError = '';
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(schedule);
    root.querySelectorAll('.estimate-itinerary-table').forEach((table) => observer.observe(table));
    window.addEventListener('resize', schedule);
    window.addEventListener('beforeprint', schedule);
    document.fonts.addEventListener('loadingdone', schedule);
    root.addEventListener('load', schedule, true);
    root.addEventListener('error', schedule, true);
    void document.fonts.ready.then(schedule);
    schedule();
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', schedule);
      window.removeEventListener('beforeprint', schedule);
      document.fonts.removeEventListener('loadingdone', schedule);
      root.removeEventListener('load', schedule, true);
      root.removeEventListener('error', schedule, true);
    };
  }, [initialPages, pages, editable]);

  return { rootRef, pages, layoutError };
}
