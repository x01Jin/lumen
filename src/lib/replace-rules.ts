import type { ReplaceRule } from '../types';

export function validateReplaceRule(rule: Pick<ReplaceRule, 'pattern' | 'isRegex' | 'caseSensitive'>): string | null {
  if (!rule.pattern) return 'Pattern cannot be empty';
  if (rule.isRegex) {
    try {
      new RegExp(rule.pattern, rule.caseSensitive ? 'g' : 'gi');
    } catch (err) {
      return err instanceof Error ? err.message : 'Invalid regular expression';
    }
  }
  return null;
}

/**
 * Applies enabled global and novel-scoped replace rules only to text outside HTML tags,
 * preventing broken markup or attribute injection.
 */
export function applyReplaceRules(html: string, rules: ReplaceRule[], novelId?: number): string {
  const active = rules.filter(
    (r) => r.enabled && r.pattern.length > 0 && (r.novelId === undefined || r.novelId === novelId)
  );
  if (active.length === 0) return html;

  const compiled: Array<{ regex: RegExp; replacement: string }> = [];
  for (const rule of active) {
    try {
      const escaped = rule.isRegex
        ? rule.pattern
        : rule.pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const flags = rule.caseSensitive ? 'g' : 'gi';
      compiled.push({ regex: new RegExp(escaped, flags), replacement: rule.replacement });
    } catch {
      // Skip invalid user regex without crashing the reader
    }
  }
  if (compiled.length === 0) return html;

  const tokens = html.split(/(<[^>]+>)/g);
  return tokens
    .map((token) => {
      if (token.startsWith('<')) return token;
      let text = token;
      for (const item of compiled) {
        text = text.replace(item.regex, item.replacement);
      }
      return text;
    })
    .join('');
}
