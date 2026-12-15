/** Schedule shortcuts should leave text entry and open dialogs to their own controls. */
export function canUseScheduleShortcut(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return false;
  const target = event.target;
  if (!(target instanceof Element)) return false;
  return !target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="dialog"], [role="grid"]');
}
