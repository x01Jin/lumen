import { useState } from 'react';
import { AlertTriangle, Plus, Trash2, Upload, X } from 'lucide-react';
import { useAppStore } from '../../app/store';
import { READER_FONTS, READER_THEMES } from '../../db/defaults';
import { platform } from '../../platform';
import { validateReplaceRule } from '../../lib/replace-rules';
import type { ReaderSettings, ReaderThemeId, ReplaceRule } from '../../types';

interface ReaderSettingsDrawerProps {
  open: boolean;
  novelId: number;
  onClose: () => void;
}

export function ReaderSettingsDrawer({ open, novelId, onClose }: ReaderSettingsDrawerProps) {
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const r = settings.reader;
  const codeTheme = READER_THEMES['code-editor'];

  const [tab, setTab] = useState<'typography' | 'layout' | 'behavior' | 'advanced'>('typography');
  const [newPattern, setNewPattern] = useState('');
  const [newReplacement, setNewReplacement] = useState('');
  const [newIsRegex, setNewIsRegex] = useState(false);
  const [newScopeNovel, setNewScopeNovel] = useState(false);
  const [ruleError, setRuleError] = useState<string | null>(null);

  if (!open) return null;

  const patchReader = (patch: Partial<ReaderSettings>) => {
    void updateSettings((s) => ({ ...s, reader: { ...s.reader, ...patch } }));
  };

  const handleImportLocalFont = async () => {
    const files = await platform.openFile('.ttf,.otf,.woff,.woff2', false);
    const file = files[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const familyName = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9 _-]/g, '') || 'LocalFont';
      const face = new FontFace(familyName, buf);
      await face.load();
      document.fonts.add(face);
      patchReader({ fontFamily: 'local-custom', localFontName: familyName });
      useAppStore.getState().addToast({ message: `Loaded local font "${familyName}".`, variant: 'success' });
    } catch (err) {
      useAppStore.getState().addToast({
        message: err instanceof Error ? err.message : 'Failed to load font file',
        variant: 'error',
      });
    }
  };

  const applyDyslexiaPreset = () => {
    patchReader({
      fontFamily: 'Atkinson Hyperlegible',
      fontSize: 20,
      lineHeight: 2.0,
      paragraphSpacing: 1.35,
      letterSpacing: 0.05,
      wordSpacing: 0.14,
      textAlign: 'left',
      hyphenation: false,
      readingRulerEnabled: true,
    });
    useAppStore.getState().addToast({ message: 'Applied dyslexia-friendly wide-spacing preset.', variant: 'info' });
  };

  const handleAddReplaceRule = () => {
    const err = validateReplaceRule({
      pattern: newPattern,
      isRegex: newIsRegex,
      caseSensitive: false,
    });
    if (err) {
      setRuleError(err);
      return;
    }
    setRuleError(null);
    const rule: ReplaceRule = {
      id: `rr-${Date.now()}`,
      pattern: newPattern,
      replacement: newReplacement,
      isRegex: newIsRegex,
      caseSensitive: false,
      enabled: true,
      novelId: newScopeNovel ? novelId : undefined,
    };
    void updateSettings((s) => ({ ...s, replaceRules: [...s.replaceRules, rule] }));
    setNewPattern('');
    setNewReplacement('');
  };

  return (
    <aside
      role="dialog"
      aria-label="Reader settings"
      className="fixed top-0 right-0 z-50 flex h-screen w-[min(420px,100vw)] flex-col border-l border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-slate-800 dark:bg-[#161b22] dark:text-slate-100"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
        <h2 className="text-sm font-semibold">Reader Settings</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close reader settings"
          className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div role="tablist" aria-label="Reader settings sections" className="grid grid-cols-4 border-b border-slate-200 px-3 py-2 text-xs dark:border-slate-800">
        {(
          [
            { id: 'typography', label: 'Type' },
            { id: 'layout', label: 'Layout' },
            { id: 'behavior', label: 'Behavior' },
            { id: 'advanced', label: 'Tools' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`h-8 rounded-md font-medium ${
              tab === t.id
                ? 'bg-[var(--lumen-accent-soft)] text-[var(--lumen-accent)]'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4 text-xs">
        {tab === 'typography' && (
          <>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/60">
              <div>
                <div className="font-semibold">Dyslexia-friendly preset</div>
                <p className="text-[11px] text-slate-500">
                  Atkinson Hyperlegible, wide spacing, left align, and reading ruler.
                </p>
              </div>
              <button
                type="button"
                onClick={applyDyslexiaPreset}
                className="h-8 shrink-0 rounded-lg bg-[var(--lumen-accent)] px-3 font-medium text-[var(--lumen-accent-fg)]"
              >
                Apply
              </button>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="reader-font-select" className="font-semibold">
                Font family
              </label>
              <p className="text-[11px] text-slate-500">
                Choose a serif, sans, dyslexia-optimized typeface, or import a local font file.
              </p>
              <div className="flex gap-2">
                <select
                  id="reader-font-select"
                  value={r.fontFamily}
                  onChange={(e) => patchReader({ fontFamily: e.target.value })}
                  className="h-9 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  {READER_FONTS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                  {r.localFontName && (
                    <option value="local-custom">{r.localFontName} (Local)</option>
                  )}
                </select>
                <button
                  type="button"
                  onClick={() => void handleImportLocalFont()}
                  aria-label="Import local font file"
                  className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 px-2.5 font-medium dark:border-slate-700"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Font
                </button>
              </div>
            </div>

            <SliderRow
              label="Font size"
              desc="Base prose size in pixels."
              value={`${r.fontSize}px`}
              min={13}
              max={34}
              step={1}
              numValue={r.fontSize}
              onChange={(v) => patchReader({ fontSize: v })}
            />
            <SliderRow
              label="Font weight"
              desc="Adjust stroke thickness for light or dark backgrounds."
              value={String(r.fontWeight)}
              min={300}
              max={700}
              step={100}
              numValue={r.fontWeight}
              onChange={(v) => patchReader({ fontWeight: v })}
            />
            <SliderRow
              label="Line height"
              desc="Vertical rhythm between lines of text."
              value={r.lineHeight.toFixed(2)}
              min={1.2}
              max={2.4}
              step={0.05}
              numValue={r.lineHeight}
              onChange={(v) => patchReader({ lineHeight: v })}
            />
            <SliderRow
              label="Paragraph spacing"
              desc="Gap separating consecutive paragraphs."
              value={`${r.paragraphSpacing.toFixed(2)}em`}
              min={0.3}
              max={2.2}
              step={0.1}
              numValue={r.paragraphSpacing}
              onChange={(v) => patchReader({ paragraphSpacing: v })}
            />
            <SliderRow
              label="Letter spacing"
              desc="Horizontal tracking between characters."
              value={`${r.letterSpacing.toFixed(2)}em`}
              min={-0.02}
              max={0.15}
              step={0.01}
              numValue={r.letterSpacing}
              onChange={(v) => patchReader({ letterSpacing: v })}
            />
            <SliderRow
              label="Word spacing"
              desc="Extra space between words for easier scanning."
              value={`${r.wordSpacing.toFixed(2)}em`}
              min={0}
              max={0.4}
              step={0.02}
              numValue={r.wordSpacing}
              onChange={(v) => patchReader({ wordSpacing: v })}
            />
            <SliderRow
              label="First-line indent"
              desc="Book-style indentation on the first line of each paragraph."
              value={`${r.firstLineIndent.toFixed(1)}em`}
              min={0}
              max={3}
              step={0.5}
              numValue={r.firstLineIndent}
              onChange={(v) => patchReader({ firstLineIndent: v })}
            />

            <div className="space-y-1.5">
              <div className="font-semibold">Text alignment</div>
              <p className="text-[11px] text-slate-500">
                Left alignment avoids uneven rivers of whitespace; justify mimics print pages.
              </p>
              <div className="grid grid-cols-2 gap-2">
                {(['left', 'justify'] as const).map((al) => (
                  <button
                    key={al}
                    type="button"
                    aria-pressed={r.textAlign === al}
                    onClick={() => patchReader({ textAlign: al })}
                    className={`h-8 rounded-lg border font-medium capitalize ${
                      r.textAlign === al
                        ? 'border-[var(--lumen-accent)] bg-[var(--lumen-accent-soft)] text-[var(--lumen-accent)]'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {al}
                  </button>
                ))}
              </div>
            </div>

            <ToggleRow
              label="Automatic hyphenation"
              desc="Softly break long words at line endings when supported."
              checked={r.hyphenation}
              onChange={(v) => patchReader({ hyphenation: v })}
            />
          </>
        )}

        {tab === 'layout' && (
          <>
            <div className="space-y-1.5">
              <div className="font-semibold">Reading mode</div>
              <p className="text-[11px] text-slate-500">
                Scroll vertically through the chapter or paginate horizontally in CSS columns.
              </p>
              <div className="grid grid-cols-2 gap-2">
                {(['scroll', 'paged'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={r.mode === m}
                    onClick={() => patchReader({ mode: m })}
                    className={`h-9 rounded-lg border font-medium capitalize ${
                      r.mode === m
                        ? 'border-[var(--lumen-accent)] bg-[var(--lumen-accent-soft)] text-[var(--lumen-accent)]'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {m} mode
                  </button>
                ))}
              </div>
            </div>

            <SliderRow
              label="Max measure"
              desc="Maximum line width in characters for comfortable eye sweep."
              value={`${r.maxWidthCh}ch`}
              min={45}
              max={100}
              step={2}
              numValue={r.maxWidthCh}
              onChange={(v) => patchReader({ maxWidthCh: v })}
            />
            <SliderRow
              label="Side margins"
              desc="Horizontal breathing room along viewport edges."
              value={`${r.sideMarginPx}px`}
              min={12}
              max={120}
              step={4}
              numValue={r.sideMarginPx}
              onChange={(v) => patchReader({ sideMarginPx: v })}
            />
            <SliderRow
              label="Vertical padding"
              desc="Top and bottom inset around chapter prose."
              value={`${r.verticalPaddingPx}px`}
              min={16}
              max={112}
              step={8}
              numValue={r.verticalPaddingPx}
              onChange={(v) => patchReader({ verticalPaddingPx: v })}
            />

            <div className="space-y-2 border-t border-slate-200 pt-4 dark:border-slate-800">
              <div className="font-semibold">Reader theme</div>
              <p className="text-[11px] text-slate-500">
                Built-in palettes meet WCAG AA 4.5:1 contrast.
              </p>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(READER_THEMES) as Array<Exclude<ReaderThemeId, 'custom'>>)
                  .filter((id) => id !== 'code-editor')
                  .map((id) => {
                    const p = READER_THEMES[id];
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={!r.followSystemTheme && r.theme === id}
                        onClick={() => patchReader({ theme: id, followSystemTheme: false })}
                        style={{ backgroundColor: p.bg, color: p.fg, borderColor: p.border }}
                        className={`flex h-10 items-center justify-between rounded-lg border px-3 text-left text-xs font-medium ${
                          !r.followSystemTheme && r.theme === id
                            ? 'ring-2 ring-[var(--lumen-accent)] ring-offset-1'
                            : ''
                        }`}
                      >
                        <span className="truncate">{p.label}</span>
                      </button>
                    );
                  })}
                <button
                  type="button"
                  aria-pressed={!r.followSystemTheme && r.theme === 'custom'}
                  onClick={() => patchReader({ theme: 'custom', followSystemTheme: false })}
                  className={`flex h-10 items-center justify-between rounded-lg border border-slate-300 px-3 text-xs font-medium dark:border-slate-700 ${
                    !r.followSystemTheme && r.theme === 'custom'
                      ? 'ring-2 ring-[var(--lumen-accent)]'
                      : ''
                  }`}
                >
                  Custom colors
                </button>
              </div>

              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold">Editor theme</span>
                  <span className="text-[10px] text-slate-500">Separate from reading palettes</span>
                </div>
                <button
                  type="button"
                  aria-pressed={!r.followSystemTheme && r.theme === 'code-editor'}
                  onClick={() => patchReader({ theme: 'code-editor', followSystemTheme: false })}
                  style={{
                    backgroundColor: codeTheme.bg,
                    color: codeTheme.fg,
                    borderColor: codeTheme.border,
                  }}
                  className={`flex w-full items-stretch gap-3 rounded-lg border px-3 py-2 text-left ${
                    !r.followSystemTheme && r.theme === 'code-editor'
                      ? 'ring-2 ring-[var(--lumen-accent)] ring-offset-1'
                      : ''
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="flex shrink-0 flex-col items-end justify-center font-mono text-[10px] leading-[1.75] text-[#8f8f8f] select-none"
                  >
                    <span>1</span>
                    <span>2</span>
                  </span>
                  <span className="min-w-0 flex-1 font-mono">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">{codeTheme.label}</span>
                      <span className="text-[9px] uppercase tracking-[0.16em] text-[#9d9d9d]">
                        IDE
                      </span>
                    </span>
                    <span className="mt-0.5 block truncate text-[10px] leading-4" aria-hidden="true">
                      <span style={{ color: '#569cd6' }}>const</span>{' '}
                      <span style={{ color: '#9cdcfe' }}>reading</span>{' '}
                      <span style={{ color: '#d4d4d4' }}>=</span>{' '}
                      <span style={{ color: '#dcdcaa' }}>read</span>
                      <span style={{ color: '#d4d4d4' }}>(</span>
                      <span style={{ color: '#ce9178' }}>"editor"</span>
                      <span style={{ color: '#d4d4d4' }}>);</span>
                    </span>
                  </span>
                </button>
                <p className="text-[11px] text-slate-500">
                  Full-width IDE editor: code layout, syntax colors and a line number for every line.
                </p>
              </div>

              <ToggleRow
                label="Follow system color scheme"
                desc="Automatically switch between Paper Light and Slate Dark."
                checked={r.followSystemTheme}
                onChange={(v) => patchReader({ followSystemTheme: v })}
              />

              {r.theme === 'custom' && !r.followSystemTheme && (
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <label className="space-y-1">
                    <span>Background</span>
                    <input
                      type="color"
                      value={r.customBg}
                      onChange={(e) => patchReader({ customBg: e.target.value })}
                      className="h-8 w-full cursor-pointer rounded border"
                    />
                  </label>
                  <label className="space-y-1">
                    <span>Text</span>
                    <input
                      type="color"
                      value={r.customFg}
                      onChange={(e) => patchReader({ customFg: e.target.value })}
                      className="h-8 w-full cursor-pointer rounded border"
                    />
                  </label>
                  <label className="space-y-1">
                    <span>Accent</span>
                    <input
                      type="color"
                      value={r.customAccent}
                      onChange={(e) => patchReader({ customAccent: e.target.value })}
                      className="h-8 w-full cursor-pointer rounded border"
                    />
                  </label>
                </div>
              )}

              <SliderRow
                label="Dim overlay"
                desc="Softly lower screen brightness for late-night reading."
                value={`${Math.round(r.dimOverlay * 100)}%`}
                min={0}
                max={0.65}
                step={0.05}
                numValue={r.dimOverlay}
                onChange={(v) => patchReader({ dimOverlay: v })}
              />
            </div>
          </>
        )}

        {tab === 'behavior' && (
          <>
            <SliderRow
              label="Auto-scroll speed"
              desc="Pixels per second when auto-scroll (Space) is running."
              value={`${r.autoScrollSpeed} px/s`}
              min={10}
              max={160}
              step={4}
              numValue={r.autoScrollSpeed}
              onChange={(v) => patchReader({ autoScrollSpeed: v })}
            />
            <SliderRow
              label="Auto-mark read threshold"
              desc="Progress percentage at which the chapter is marked read."
              value={`${r.autoMarkReadPercent}%`}
              min={50}
              max={100}
              step={5}
              numValue={r.autoMarkReadPercent}
              onChange={(v) => patchReader({ autoMarkReadPercent: v })}
            />
            <SliderRow
              label="Keyboard scroll step"
              desc="Pixels scrolled per arrow or J/K key press in scroll mode."
              value={`${r.keyScrollStep}px`}
              min={60}
              max={480}
              step={20}
              numValue={r.keyScrollStep}
              onChange={(v) => patchReader({ keyScrollStep: v })}
            />
            <SliderRow
              label="Mouse wheel step"
              desc="Wheel sensitivity used when turning pages or custom scrolling."
              value={`${r.wheelScrollStep}px`}
              min={40}
              max={320}
              step={20}
              numValue={r.wheelScrollStep}
              onChange={(v) => patchReader({ wheelScrollStep: v })}
            />

            <ToggleRow
              label="Keep screen awake"
              desc="Uses the Screen Wake Lock API while the reader is active."
              checked={r.keepAwake}
              onChange={(v) => patchReader({ keepAwake: v })}
            />
            <ToggleRow
              label="Hide chrome while reading"
              desc="Fade top and bottom bars when scrolling; move mouse or press Esc to show."
              checked={r.hideChromeWhileReading}
              onChange={(v) => patchReader({ hideChromeWhileReading: v })}
            />
            <ToggleRow
              label="Show progress bar"
              desc="Thin reading progress indicator along the bottom edge."
              checked={r.showProgressBar}
              onChange={(v) => patchReader({ showProgressBar: v })}
            />
            <ToggleRow
              label="Show title header"
              desc="Display novel and chapter name in the minimal top bar."
              checked={r.showTitleHeader}
              onChange={(v) => patchReader({ showTitleHeader: v })}
            />
            <ToggleRow
              label="Show clock & percentage"
              desc="Display current time and chapter completion percent in the status footer."
              checked={r.showClock}
              onChange={(v) => patchReader({ showClock: v, showPercent: v })}
            />
            <ToggleRow
              label="Paged click zones"
              desc="Click left/right thirds to flip pages and center third to toggle controls."
              checked={r.pagedClickZones}
              onChange={(v) => patchReader({ pagedClickZones: v })}
            />
            <ToggleRow
              label="Pre-fetch next chapter"
              desc="Quietly load the next chapter in the background for instant transitions."
              checked={r.prefetchNextChapter}
              onChange={(v) => patchReader({ prefetchNextChapter: v })}
            />
            <ToggleRow
              label="Auto-advance at chapter end"
              desc="Automatically open the next chapter after a brief countdown."
              checked={r.autoAdvanceChapter}
              onChange={(v) => patchReader({ autoAdvanceChapter: v })}
            />
          </>
        )}

        {tab === 'advanced' && (
          <>
            <ToggleRow
              label="Bionic reading"
              desc="Bold-weight the leading fixation characters of each word."
              checked={r.bionicEnabled}
              onChange={(v) => patchReader({ bionicEnabled: v })}
            />
            {r.bionicEnabled && (
              <SliderRow
                label="Bionic fixation strength"
                desc="Proportion of each word highlighted in bold."
                value={`${Math.round(r.bionicStrength * 100)}%`}
                min={0.3}
                max={0.7}
                step={0.05}
                numValue={r.bionicStrength}
                onChange={(v) => patchReader({ bionicStrength: v })}
              />
            )}

            <ToggleRow
              label="Reading ruler"
              desc="Horizontal focus band that follows your cursor to aid line tracking."
              checked={r.readingRulerEnabled}
              onChange={(v) => patchReader({ readingRulerEnabled: v })}
            />
            {r.readingRulerEnabled && (
              <>
                <SliderRow
                  label="Ruler height"
                  desc="Height of the highlighted reading line band."
                  value={`${r.readingRulerHeight}px`}
                  min={28}
                  max={120}
                  step={4}
                  numValue={r.readingRulerHeight}
                  onChange={(v) => patchReader({ readingRulerHeight: v })}
                />
                <SliderRow
                  label="Ruler tint opacity"
                  desc="Subtlety of the reading ruler overlay."
                  value={`${Math.round(r.readingRulerOpacity * 100)}%`}
                  min={0.05}
                  max={0.35}
                  step={0.03}
                  numValue={r.readingRulerOpacity}
                  onChange={(v) => patchReader({ readingRulerOpacity: v })}
                />
              </>
            )}

            {/* Text Replace Rules */}
            <div className="space-y-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
              <div>
                <div className="font-semibold">Text replace rules</div>
                <p className="text-[11px] text-slate-500">
                  Fix recurring typos or translator notes globally or for this novel only.
                </p>
              </div>
              <div className="space-y-2">
                <input
                  type="text"
                  value={newPattern}
                  onChange={(e) => setNewPattern(e.target.value)}
                  placeholder="Find text or regex..."
                  aria-label="Replace rule pattern"
                  className="h-8 w-full rounded-lg border border-slate-300 bg-transparent px-2.5 dark:border-slate-700"
                />
                <input
                  type="text"
                  value={newReplacement}
                  onChange={(e) => setNewReplacement(e.target.value)}
                  placeholder="Replace with..."
                  aria-label="Replace rule replacement"
                  className="h-8 w-full rounded-lg border border-slate-300 bg-transparent px-2.5 dark:border-slate-700"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={newIsRegex}
                        onChange={(e) => setNewIsRegex(e.target.checked)}
                        className="accent-[var(--lumen-accent)]"
                      />
                      Regex
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={newScopeNovel}
                        onChange={(e) => setNewScopeNovel(e.target.checked)}
                        className="accent-[var(--lumen-accent)]"
                      />
                      This novel only
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddReplaceRule}
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--lumen-accent)] px-3 font-medium text-[var(--lumen-accent-fg)]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add rule
                  </button>
                </div>
                {ruleError && <p className="text-rose-600">{ruleError}</p>}
              </div>

              {settings.replaceRules.length > 0 && (
                <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {settings.replaceRules.map((rule) => (
                    <div key={rule.id} className="flex items-center justify-between gap-2 px-2.5 py-2">
                      <div className="min-w-0">
                        <div className="truncate font-mono text-[11px]">
                          {rule.pattern} → {rule.replacement || '""'}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {rule.isRegex ? 'Regex' : 'Plain'} · {rule.novelId ? 'Novel' : 'Global'}
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Delete replace rule ${rule.pattern}`}
                        onClick={() =>
                          void updateSettings((s) => ({
                            ...s,
                            replaceRules: s.replaceRules.filter((x) => x.id !== rule.id),
                          }))
                        }
                        className="flex h-7 w-7 items-center justify-center rounded text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Custom CSS & Custom JS */}
            <div className="space-y-2 border-t border-slate-200 pt-4 dark:border-slate-800">
              <label className="block space-y-1">
                <span className="font-semibold">Custom Reader CSS</span>
                <p className="text-[11px] text-slate-500">
                  Scoped safely inside the reader Shadow DOM.
                </p>
                <textarea
                  rows={3}
                  value={r.customCss}
                  onChange={(e) => patchReader({ customCss: e.target.value })}
                  placeholder="p { text-align: justify; }"
                  className="w-full rounded-lg border border-slate-300 bg-transparent p-2 font-mono text-[11px] dark:border-slate-700"
                />
              </label>

              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/30">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
                  <div className="space-y-1.5">
                    <div className="font-semibold">Custom Reader JavaScript</div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      Disabled by default. Only enable if you trust the script you paste below.
                    </p>
                    <label className="flex items-center gap-2 font-medium">
                      <input
                        type="checkbox"
                        checked={r.customJsEnabled}
                        onChange={(e) => patchReader({ customJsEnabled: e.target.checked })}
                        className="accent-[var(--lumen-accent)]"
                      />
                      Enable user custom JS
                    </label>
                  </div>
                </div>
                {r.customJsEnabled && (
                  <textarea
                    rows={3}
                    value={r.customJs}
                    onChange={(e) => patchReader({ customJs: e.target.value })}
                    placeholder="// Runs with (shadowRoot) argument"
                    className="mt-2 w-full rounded-lg border border-amber-400/60 bg-white p-2 font-mono text-[11px] dark:bg-slate-950"
                  />
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}

function SliderRow({
  label,
  desc,
  value,
  min,
  max,
  step,
  numValue,
  onChange,
}: {
  label: string;
  desc: string;
  value: string;
  min: number;
  max: number;
  step: number;
  numValue: number;
  onChange: (val: number) => void;
}) {
  return (
    <label className="block space-y-1">
      <span className="flex items-center justify-between font-semibold">
        <span>{label}</span>
        <span className="font-mono text-[11px] tabular-nums text-[var(--lumen-accent)]">
          {value}
        </span>
      </span>
      <p className="text-[11px] text-slate-500">{desc}</p>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={numValue}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[var(--lumen-accent)]"
      />
    </label>
  );
}

function ToggleRow({
  label,
  desc,
  checked,
  onChange,
}: {
  label: string;
  desc: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}) {
  return (
    <label className="flex items-start justify-between gap-3 py-1">
      <div>
        <div className="font-semibold">{label}</div>
        <p className="text-[11px] text-slate-500">{desc}</p>
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--lumen-accent)]"
      />
    </label>
  );
}
