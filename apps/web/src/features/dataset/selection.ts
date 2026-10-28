export function allVisibleSelected(selected: ReadonlySet<string>, visibleIds: readonly string[]): boolean {
  return visibleIds.length > 0 && visibleIds.every(id => selected.has(id));
}

export function toggleVisibleSelection(selected: ReadonlySet<string>, visibleIds: readonly string[]): Set<string> {
  const next = new Set(selected);
  const remove = allVisibleSelected(selected, visibleIds);
  for (const id of visibleIds) {
    if (remove) next.delete(id);
    else next.add(id);
  }
  return next;
}
