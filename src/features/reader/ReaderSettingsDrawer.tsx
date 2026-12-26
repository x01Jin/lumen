import { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Code2,
  Eye,
  Moon,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAppStore } from '../../app/store';
import { DEFAULT_SETTINGS, READER_FONTS, READER_THEMES } from '../../db/defaults';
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
  const isCodeTheme = !r.followSystemTheme && r.theme === 'code-editor';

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

  const applyPreset = (id: 'classic' | 'night' | 'dyslexia' | 'stealth-code') => {
    if (id === 'classic') {
      patchReader({
        theme: 'sepia',
        followSystemTheme: false,
        fontFamily: 'Literata',
        fontSize: 19,
        fontWeight: 400,
        lineHeight: 1.75,
        paragraphSpacing: 1.0,
        letterSpacing: 0,
        wordSpacing: 0,
        maxWidthCh: 66,
        textAlign: 'left',
        dimOverlay: 0,
        readingRulerEnabled: false,
      });
      useAppStore.getState().addToast({ message: 'Applied Book Classic preset.', variant: 'info' });
    } else if (id === 'night') {
      patchReader({
        theme: 'dark',
        followSystemTheme: false,
        fontFamily: 'Source Serif 4',
        fontSize: 19,
        fontWeight: 400,
        lineHeight: 1.8,
        paragraphSpacing: 1.05,
        letterSpacing: 0.01,
        wordSpacing: 0,
        maxWidthCh: 66,
        dimOverlay: 0.1,
      });
      useAppStore.getState().addToast({ message: 'Applied Night Comfort preset.', variant: 'info' });
    } else if (id === 'dyslexia') {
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
      useAppStore.getState().addToast({ message: 'Applied Dyslexia-Friendly preset.', variant: 'info' });
    } else {
      patchReader({
        theme: 'code-editor',
        followSystemTheme: false,
        fontSize: 17,
        lineHeight: 1.65,
        maxWidthCh: 74,
        dimOverlay: 0,
      });
      useAppStore.getState().addToast({ message: 'Switched to Stealth Code Editor mode.', variant: 'info' });
    }
  };

  const handleResetReader = () => {
    void updateSettings((s) => ({
      ...s,
      reader: {
        ...structuredClone(DEFAULT_SETTINGS.reader),
        customCss: s.reader.customCss,
        customJs: s.reader.customJs,
        customJsEnabled: s.reader.customJsEnabled,
      },
    }));
    useAppStore.getState().addToast({ message: 'Reset reader look and layout to defaults.', variant: 'info' });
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
      style={
        isCodeTheme
          ? {
              backgroundColor: '#181818',
              borderColor: '#2b2b2b',
              color: '#cccccc',
            }
          : undefined
      }
      className={`fixed top-0 right-0 z-50 flex h-screen w-[min(420px,100vw)] flex-col border-l shadow-2xl ${
        isCodeTheme
          ? 'font-mono'
          : 'border-slate-200 bg-white text-slate-900 dark:border-slate-800 dark:bg-[#161b22] dark:text-slate-100'
      }`}
    >
      <div
        style={isCodeTheme ? { borderColor: '#2b2b2b' } : undefined}
        className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800"
      >
        <div>
          <h2 className="text-sm font-semibold">
            {isCodeTheme ? 'Editor Preferences' : 'Reader Settings'}
          </h2>
          <p className="text-[11px] opacity-65">Changes apply live as you read</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close reader settings"
          className={`flex h-8 w-8 items-center justify-center rounded-lg ${
            isCodeTheme ? 'hover:bg-white/10' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div
        role="tablist"
        aria-label="Reader settings sections"
        style={isCodeTheme ? { borderColor: '#2b2b2b' } : undefined}
        className="grid grid-cols-4 border-b border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
      >
        {(
          [
            { id: 'typography', label: 'Type' },
            { id: 'layout', label: 'Theme' },
            { id: 'behavior', label: 'Reading' },
            { id: 'advanced', label: 'Tools' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`h-8 rounded-md font-medium transition-colors ${
              tab === t.id
                ? 'bg-[var(--lumen-accent-soft)] text-[var(--lumen-accent)]'
                : isCodeTheme
                  ? 'text-[#9d9d9d] hover:text-white'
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
            {/* One-Click Presets for Effortless Setup */}
            <div className="space-y-2">
              <div className="font-semibold">Quick presets</div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    {
                      id: 'classic',
                      label: 'Book Classic',
                      desc: 'Warm sepia, serif',
                      icon: BookOpen,
                    },
                    {
                      id: 'night',
                      label: 'Night Comfort',
                      desc: 'Soft dark, gentle dim',
                      icon: Moon,
                    },
                    {
                      id: 'dyslexia',
                      label: 'Easy Focus',
                      desc: 'Wide spacing + ruler',
                      icon: Eye,
                    },
                    {
                      id: 'stealth-code',
                      label: 'Stealth Code',
                      desc: 'VS Code IDE disguise',
                      icon: Code2,
                    },
                  ] as const
                ).map((preset) => {
                  const Icon = preset.icon;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyPreset(preset.id)}
                      style={
                        isCodeTheme
                          ? { borderColor: '#2b2b2b', backgroundColor: '#1f1f1f' }
                          : undefined
                      }
                      className={`flex items-start gap-2 rounded-lg border p-2.5 text-left transition-colors ${
                        isCodeTheme
                          ? 'hover:border-[#0078d4]'
                          : 'border-slate-200 bg-slate-50/70 hover:border-[var(--lumen-accent)] hover:bg-[var(--lumen-accent-soft)]/50 dark:border-slate-800 dark:bg-slate-900/60'
                      }`}
                    >
                      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--lumen-accent)]" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="truncate font-semibold">{preset.label}</div>
                        <div className="truncate text-[10px] opacity-65">{preset.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {!isCodeTheme && (
              <div className="space-y-1.5">
                <label htmlFor="reader-font-select" className="font-semibold">
                  Font family
                </label>
                <p className="text-[11px] opacity-70">
                  Pick a book serif, clean sans, dyslexia-friendly font, or load your own font file.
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
            )}

            {isCodeTheme && (
              <div
                style={{ borderColor: '#2b2b2b', backgroundColor: '#1f1f1f' }}
                className="rounded-lg border p-3 text-[11px] text-[#9d9d9d]"
              >
                Code Editor uses JetBrains Mono / Cascadia Code for an authentic IDE look. Font size,
                line height, and line width below still adjust your reading comfort.
              </div>
            )}

            <SliderRow
              label="Font size"
              desc="Text size in pixels (also adjustable with Ctrl + / -)."
              value={`${r.fontSize}px`}
              min={13}
              max={34}
              step={1}
              numValue={r.fontSize}
              onChange={(v) => patchReader({ fontSize: v })}
            />
            {!isCodeTheme && (
              <SliderRow
                label="Font weight"
                desc="Stroke thickness for light or dark backgrounds."
                value={String(r.fontWeight)}
                min={300}
                max={700}
                step={100}
                numValue={r.fontWeight}
                onChange={(v) => patchReader({ fontWeight: v })}
              />
            )}
            <SliderRow
              label="Line height"
              desc="Vertical breathing room between lines of text."
              value={r.lineHeight.toFixed(2)}
              min={1.2}
              max={2.4}
              step={0.05}
              numValue={r.lineHeight}
              onChange={(v) => patchReader({ lineHeight: v })}
            />
            {!isCodeTheme && (
              <>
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
                  desc="Horizontal space between characters."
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
                  desc="Book-style indent at the start of each paragraph."
                  value={`${r.firstLineIndent.toFixed(1)}em`}
                  min={0}
                  max={3}
                  step={0.5}
                  numValue={r.firstLineIndent}
                  onChange={(v) => patchReader({ firstLineIndent: v })}
                />

                <div className="space-y-1.5">
                  <div className="font-semibold">Text alignment</div>
                  <p className="text-[11px] opacity-70">
                    Left alignment reads most comfortably; justify mimics printed books.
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
          </>
        )}

        {tab === 'layout' && (
          <>
            <div className="space-y-2">
              <div className="font-semibold">Reader theme</div>
              <p className="text-[11px] opacity-70">
                Built-in palettes meet WCAG AA 4.5:1 contrast for comfortable long sessions.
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

              <div className="space-y-1.5 pt-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold">Stealth Code Editor theme</span>
                  <span className="text-[10px] opacity-65">Shortcut: C</span>
                </div>
                <button
                  type="button"
                  aria-pressed={isCodeTheme}
                  onClick={() => patchReader({ theme: 'code-editor', followSystemTheme: false })}
                  style={{
                    backgroundColor: codeTheme.bg,
                    color: codeTheme.fg,
                    borderColor: isCodeTheme ? '#0078d4' : codeTheme.border,
                  }}
                  className={`flex w-full items-stretch gap-3 rounded-lg border px-3 py-2.5 text-left ${
                    isCodeTheme ? 'ring-2 ring-[#0078d4] ring-offset-1 ring-offset-[#181818]' : ''
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="flex shrink-0 flex-col items-end justify-center font-mono text-[10px] leading-[1.75] text-[#6e7681] select-none"
                  >
                    <span>1</span>
                    <span>2</span>
                    <span>3</span>
                  </span>
                  <span className="min-w-0 flex-1 font-mono">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#e6edf3]">{codeTheme.label}</span>
                      <span className="rounded bg-[#0078d4]/20 px-1.5 py-0.5 text-[9px] uppercase tracking-[0.14em] text-[#4daafc]">
                        Stealth IDE
                      </span>
                    </span>
                    <span className="mt-1 block truncate text-[10px] leading-4" aria-hidden="true">
                      <span style={{ color: '#c586c0' }}>export</span>{' '}
                      <span style={{ color: '#569cd6' }}>async function</span>{' '}
                      <span style={{ color: '#dcdcaa' }}>renderChapter</span>
                      <span style={{ color: '#ffd700' }}>(</span>
                      <span style={{ color: '#9cdcfe' }}>ctx</span>
                      <span style={{ color: '#ffd700' }}>)</span>
                    </span>
                    <span className="block truncate text-[10px] leading-4" aria-hidden="true">
                      {'  '}
                      <span style={{ color: '#ce9178' }}>"Looks like TypeScript at a glance"</span>
                      <span style={{ color: '#6e7681' }}>;</span>
                    </span>
                  </span>
                </button>
                <p className="text-[11px] opacity-70">
                  Full VS Code Dark Modern workspace with tabs, file explorer, minimap, syntax-highlighted
                  prose, and collapsible illustrations. Press <kbd className="font-mono">C</kbd> anytime to toggle.
                </p>
                <div className="pt-1">
                  <ToggleRow
                    label="Auto-show illustrations in Code mode"
                    desc="Hidden by default so chapter art stays collapsed as <Asset /> stubs until clicked."
                    checked={r.codeModeAutoShowImages}
                    onChange={(v) => patchReader({ codeModeAutoShowImages: v })}
                  />
                </div>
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

            <div
              style={isCodeTheme ? { borderColor: '#2b2b2b' } : undefined}
              className="space-y-4 border-t border-slate-200 pt-4 dark:border-slate-800"
            >
              <div className="space-y-1.5">
                <div className="font-semibold">Reading mode</div>
                <p className="text-[11px] opacity-70">
                  Scroll smoothly down the page or flip horizontally like a physical book.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {(['scroll', 'paged'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={r.mode === m}
                      onClick={() => patchReader({ mode: m })}
                      style={
                        isCodeTheme && r.mode !== m
                          ? { borderColor: '#2b2b2b' }
                          : undefined
                      }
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
                label={isCodeTheme ? 'Code wrap width' : 'Line width'}
                desc="Maximum characters per line for comfortable eye sweep."
                value={`${r.maxWidthCh}ch`}
                min={45}
                max={100}
                step={2}
                numValue={r.maxWidthCh}
                onChange={(v) => patchReader({ maxWidthCh: v })}
              />
              {!isCodeTheme && (
                <>
                  <SliderRow
                    label="Side margins"
                    desc="Horizontal breathing room along screen edges."
                    value={`${r.sideMarginPx}px`}
                    min={12}
                    max={120}
                    step={4}
                    numValue={r.sideMarginPx}
                    onChange={(v) => patchReader({ sideMarginPx: v })}
                  />
                  <SliderRow
                    label="Vertical padding"
                    desc="Top and bottom space around the chapter."
                    value={`${r.verticalPaddingPx}px`}
                    min={16}
                    max={112}
                    step={8}
                    numValue={r.verticalPaddingPx}
                    onChange={(v) => patchReader({ verticalPaddingPx: v })}
                  />
                </>
              )}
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
              desc="How far through a chapter counts as finished."
              value={`${r.autoMarkReadPercent}%`}
              min={50}
              max={100}
              step={5}
              numValue={r.autoMarkReadPercent}
              onChange={(v) => patchReader({ autoMarkReadPercent: v })}
            />
            <SliderRow
              label="Keyboard scroll step"
              desc="Distance moved per arrow or J/K key press."
              value={`${r.keyScrollStep}px`}
              min={60}
              max={480}
              step={20}
              numValue={r.keyScrollStep}
              onChange={(v) => patchReader({ keyScrollStep: v })}
            />
            <SliderRow
              label="Mouse wheel step"
              desc="Wheel sensitivity when turning pages."
              value={`${r.wheelScrollStep}px`}
              min={40}
              max={320}
              step={20}
              numValue={r.wheelScrollStep}
              onChange={(v) => patchReader({ wheelScrollStep: v })}
            />

            <ToggleRow
              label="Keep screen awake"
              desc="Prevent your display from sleeping while reading."
              checked={r.keepAwake}
              onChange={(v) => patchReader({ keepAwake: v })}
            />
            <ToggleRow
              label="Hide toolbars while reading"
              desc="Fade top and bottom bars on scroll in standard themes (move mouse to top or press Esc to show)."
              checked={r.hideChromeWhileReading}
              onChange={(v) => patchReader({ hideChromeWhileReading: v })}
            />
            <ToggleRow
              label="Show progress bar"
              desc="Interactive reading progress bar along the bottom edge."
              checked={r.showProgressBar}
              onChange={(v) => patchReader({ showProgressBar: v })}
            />
            <ToggleRow
              label="Show title header"
              desc="Display novel and chapter name in the top bar."
              checked={r.showTitleHeader}
              onChange={(v) => patchReader({ showTitleHeader: v })}
            />
            <ToggleRow
              label="Show clock & percentage"
              desc="Display current time and chapter progress in the status footer."
              checked={r.showClock}
              onChange={(v) => patchReader({ showClock: v, showPercent: v })}
            />
            <ToggleRow
              label="Paged click zones"
              desc="Click left/right sides to turn pages and center to show controls."
              checked={r.pagedClickZones}
              onChange={(v) => patchReader({ pagedClickZones: v })}
            />
            <ToggleRow
              label="Pre-fetch next chapter"
              desc="Quietly load the next chapter ahead of time for instant page turns."
              checked={r.prefetchNextChapter}
              onChange={(v) => patchReader({ prefetchNextChapter: v })}
            />
            <ToggleRow
              label="Auto-advance at chapter end"
              desc="Open the next chapter automatically after a short countdown."
              checked={r.autoAdvanceChapter}
              onChange={(v) => patchReader({ autoAdvanceChapter: v })}
            />
          </>
        )}

        {tab === 'advanced' && (
          <>
            <ToggleRow
              label="Bionic reading"
              desc="Bold the beginning of each word to help guide your eyes faster."
              checked={r.bionicEnabled}
              onChange={(v) => patchReader({ bionicEnabled: v })}
            />
            {r.bionicEnabled && (
              <SliderRow
                label="Bionic fixation strength"
                desc="How much of each word is highlighted in bold."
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
              desc="Soft horizontal highlight bar that follows your cursor line by line."
              checked={r.readingRulerEnabled}
              onChange={(v) => patchReader({ readingRulerEnabled: v })}
            />
            {r.readingRulerEnabled && (
              <>
                <SliderRow
                  label="Ruler height"
                  desc="Height of the focus band."
                  value={`${r.readingRulerHeight}px`}
                  min={28}
                  max={120}
                  step={4}
                  numValue={r.readingRulerHeight}
                  onChange={(v) => patchReader({ readingRulerHeight: v })}
                />
                <SliderRow
                  label="Ruler tint opacity"
                  desc="How noticeable the reading ruler shading is."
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
            <div
              style={isCodeTheme ? { borderColor: '#2b2b2b' } : undefined}
              className="space-y-2.5 border-t border-slate-200 pt-4 dark:border-slate-800"
            >
              <div>
                <div className="font-semibold">Text replace rules</div>
                <p className="text-[11px] opacity-70">
                  Automatically fix recurring typos or character name spellings while reading.
                </p>
              </div>
              <div className="space-y-2">
                <input
                  type="text"
                  value={newPattern}
                  onChange={(e) => setNewPattern(e.target.value)}
                  placeholder="Text to find..."
                  aria-label="Replace rule pattern"
                  style={isCodeTheme ? { borderColor: '#3c3c3c', backgroundColor: '#1f1f1f' } : undefined}
                  className="h-8 w-full rounded-lg border border-slate-300 bg-transparent px-2.5 dark:border-slate-700"
                />
                <input
                  type="text"
                  value={newReplacement}
                  onChange={(e) => setNewReplacement(e.target.value)}
                  placeholder="Replace with..."
                  aria-label="Replace rule replacement"
                  style={isCodeTheme ? { borderColor: '#3c3c3c', backgroundColor: '#1f1f1f' } : undefined}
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
                      Pattern (Regex)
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
                {ruleError && <p className="text-rose-500">{ruleError}</p>}
              </div>

              {settings.replaceRules.length > 0 && (
                <div
                  style={isCodeTheme ? { borderColor: '#2b2b2b' } : undefined}
                  className="divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800"
                >
                  {settings.replaceRules.map((rule) => (
                    <div key={rule.id} className="flex items-center justify-between gap-2 px-2.5 py-2">
                      <div className="min-w-0">
                        <div className="truncate font-mono text-[11px]">
                          {rule.pattern} → {rule.replacement || '""'}
                        </div>
                        <div className="text-[10px] opacity-65">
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
                        className="flex h-7 w-7 items-center justify-center rounded text-rose-500 hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Custom CSS & Custom JS */}
            <div
              style={isCodeTheme ? { borderColor: '#2b2b2b' } : undefined}
              className="space-y-2 border-t border-slate-200 pt-4 dark:border-slate-800"
            >
              <label className="block space-y-1">
                <span className="font-semibold">Custom Reader CSS</span>
                <p className="text-[11px] opacity-70">
                  Advanced: extra CSS rules applied only to chapter text.
                </p>
                <textarea
                  rows={3}
                  value={r.customCss}
                  onChange={(e) => patchReader({ customCss: e.target.value })}
                  placeholder="p { text-align: justify; }"
                  style={isCodeTheme ? { borderColor: '#3c3c3c', backgroundColor: '#1f1f1f' } : undefined}
                  className="w-full rounded-lg border border-slate-300 bg-transparent p-2 font-mono text-[11px] dark:border-slate-700"
                />
              </label>

              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                  <div className="space-y-1.5">
                    <div className="font-semibold">Custom Reader JavaScript</div>
                    <p className="text-[11px] opacity-80">
                      Off by default. Only enable if you trust the script you paste below.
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
                    className="mt-2 w-full rounded-lg border border-amber-400/60 bg-black/20 p-2 font-mono text-[11px]"
                  />
                )}
              </div>
            </div>
          </>
        )}
      </div>

      <div
        style={isCodeTheme ? { borderColor: '#2b2b2b' } : undefined}
        className="flex items-center justify-between border-t border-slate-200 px-5 py-2.5 text-xs dark:border-slate-800"
      >
        <button
          type="button"
          onClick={handleResetReader}
          className="inline-flex items-center gap-1.5 text-[11px] opacity-75 hover:opacity-100"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Reset defaults
        </button>
        <button
          type="button"
          onClick={onClose}
          className="h-7 rounded-md bg-[var(--lumen-accent)] px-3 font-medium text-[var(--lumen-accent-fg)]"
        >
          Done
        </button>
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
      <p className="text-[11px] opacity-70">{desc}</p>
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
        <p className="text-[11px] opacity-70">{desc}</p>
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
