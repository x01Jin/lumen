export function isTypingInInput(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  if (target.isContentEditable) return true;
  return false;
}

export function eventToShortcutString(e: KeyboardEvent): string {
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey && e.key.length > 1) parts.push('Shift');

  let key = e.key;
  if (key === ' ') key = 'Space';
  else if (key.length === 1) key = key.toLowerCase();

  if (key === 'control' || key === 'meta' || key === 'alt' || key === 'shift') {
    return parts.join('+');
  }
  parts.push(key);
  return parts.join('+');
}

export function matchesShortcut(e: KeyboardEvent, binding: string): boolean {
  if (!binding) return false;
  const normalized = binding.trim();

  // Special case for shifted single punctuation like "?"
  if (normalized === '?' && e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    return true;
  }

  const parts = normalized.split('+').map((p) => p.trim());
  const wantCtrl = parts.some((p) => p.toLowerCase() === 'ctrl' || p.toLowerCase() === 'cmd');
  const wantAlt = parts.some((p) => p.toLowerCase() === 'alt');
  const wantShift = parts.some((p) => p.toLowerCase() === 'shift');
  const mainKey = parts[parts.length - 1].toLowerCase();

  if ((e.ctrlKey || e.metaKey) !== wantCtrl) return false;
  if (e.altKey !== wantAlt) return false;
  if (wantShift && !e.shiftKey) return false;

  const pressed = e.key === ' ' ? 'space' : e.key.toLowerCase();
  return pressed === mainKey;
}
