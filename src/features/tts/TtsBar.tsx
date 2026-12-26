import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { useAppStore } from '../../app/store';
import type { TtsController } from './useTts';

interface TtsBarProps {
  tts: TtsController;
  onClose: () => void;
  isCodeTheme?: boolean;
}

export function TtsBar({ tts, onClose, isCodeTheme = false }: TtsBarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const ttsSettings = useAppStore((s) => s.settings.tts);
  const updateSettings = useAppStore((s) => s.updateSettings);

  const patchTts = (patch: Partial<typeof ttsSettings>) => {
    void updateSettings((s) => ({ ...s, tts: { ...s.tts, ...patch } }));
  };

  return (
    <div
      role="region"
      aria-label="Text-to-speech controls"
      style={
        isCodeTheme
          ? { backgroundColor: '#181818', borderColor: '#2b2b2b', color: '#cccccc' }
          : undefined
      }
      className={`fixed bottom-8 left-1/2 z-40 w-[min(680px,calc(100vw-2rem))] -translate-x-1/2 rounded-xl border shadow-2xl backdrop-blur ${
        isCodeTheme
          ? 'font-mono'
          : 'border-slate-200 bg-white/95 dark:border-slate-700 dark:bg-[#161b22]/95'
      }`}
    >
      <div className="flex items-center justify-between gap-3 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Volume2 className="h-4 w-4 text-[var(--lumen-accent)]" aria-hidden="true" />
          <span className="text-xs font-semibold text-slate-900 dark:text-white">Read Aloud</span>
          {tts.totalParagraphs > 0 && (
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              · {tts.currentIndex + 1}/{tts.totalParagraphs}
            </span>
          )}
          {tts.sleepRemainingSec !== null && (
            <span className="font-mono text-xs text-amber-600 tabular-nums dark:text-amber-400">
              · Sleep {Math.floor(tts.sleepRemainingSec / 60)}:
              {String(tts.sleepRemainingSec % 60).padStart(2, '0')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={tts.prevParagraph}
            aria-label="Previous paragraph"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <SkipBack className="h-4 w-4" />
          </button>

          {tts.state === 'playing' ? (
            <button
              type="button"
              onClick={tts.pause}
              aria-label="Pause reading aloud"
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--lumen-accent)] text-[var(--lumen-accent-fg)]"
            >
              <Pause className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => (tts.state === 'paused' ? tts.resume() : tts.play())}
              aria-label="Play reading aloud"
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--lumen-accent)] text-[var(--lumen-accent-fg)]"
            >
              <Play className="h-4 w-4 fill-current" />
            </button>
          )}

          <button
            type="button"
            onClick={tts.stop}
            aria-label="Stop reading aloud"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Square className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={tts.nextParagraph}
            aria-label="Next paragraph"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <SkipForward className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? 'Expand TTS options' : 'Collapse TTS options'}
            className="ml-1 flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {collapsed ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => {
              tts.stop();
              onClose();
            }}
            aria-label="Close TTS bar"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="grid gap-3 border-t border-slate-200 px-4 py-3 text-xs dark:border-slate-800 sm:grid-cols-3">
          <label className="sm:col-span-3">
            <span className="font-medium text-slate-700 dark:text-slate-300">Voice</span>
            <select
              value={ttsSettings.voiceURI}
              onChange={(e) => patchTts({ voiceURI: e.target.value })}
              className="mt-1 h-8 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">System default voice</option>
              {tts.voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </label>

          <label>
            <span className="flex justify-between font-medium">
              <span>Speed</span>
              <span className="font-mono tabular-nums">{ttsSettings.rate.toFixed(1)}×</span>
            </span>
            <input
              type="range"
              min={0.5}
              max={2.2}
              step={0.1}
              value={ttsSettings.rate}
              onChange={(e) => patchTts({ rate: Number(e.target.value) })}
              className="mt-1 w-full accent-[var(--lumen-accent)]"
            />
          </label>

          <label>
            <span className="flex justify-between font-medium">
              <span>Pitch</span>
              <span className="font-mono tabular-nums">{ttsSettings.pitch.toFixed(1)}</span>
            </span>
            <input
              type="range"
              min={0.5}
              max={1.8}
              step={0.1}
              value={ttsSettings.pitch}
              onChange={(e) => patchTts({ pitch: Number(e.target.value) })}
              className="mt-1 w-full accent-[var(--lumen-accent)]"
            />
          </label>

          <label>
            <span className="flex justify-between font-medium">
              <span>Volume</span>
              <span className="font-mono tabular-nums">{Math.round(ttsSettings.volume * 100)}%</span>
            </span>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={ttsSettings.volume}
              onChange={(e) => patchTts({ volume: Number(e.target.value) })}
              className="mt-1 w-full accent-[var(--lumen-accent)]"
            />
          </label>

          <label>
            <span className="font-medium">Sleep timer (min)</span>
            <select
              value={ttsSettings.sleepMinutes}
              onChange={(e) => patchTts({ sleepMinutes: Number(e.target.value) })}
              className="mt-1 h-8 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value={0}>Off</option>
              <option value={10}>10 minutes</option>
              <option value={15}>15 minutes</option>
              <option value={30}>30 minutes</option>
              <option value={60}>60 minutes</option>
            </select>
          </label>

          <label>
            <span className="font-medium">Stop after chapters</span>
            <select
              value={ttsSettings.stopAfterChapters}
              onChange={(e) => patchTts({ stopAfterChapters: Number(e.target.value) })}
              className="mt-1 h-8 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value={0}>Continuous</option>
              <option value={1}>1 chapter</option>
              <option value={2}>2 chapters</option>
              <option value={3}>3 chapters</option>
              <option value={5}>5 chapters</option>
            </select>
          </label>

          <label className="flex items-center gap-2 self-end pb-1">
            <input
              type="checkbox"
              checked={ttsSettings.autoAdvance}
              onChange={(e) => patchTts({ autoAdvance: e.target.checked })}
              className="h-4 w-4 accent-[var(--lumen-accent)]"
            />
            <span>Auto-advance chapter</span>
          </label>
        </div>
      )}
    </div>
  );
}
