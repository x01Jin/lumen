import { Modal } from './Modal';
import { useAppStore } from '../app/store';

export function ShortcutsModal() {
  const open = useAppStore((s) => s.shortcutsModalOpen);
  const setOpen = useAppStore((s) => s.setShortcutsModalOpen);
  const shortcuts = useAppStore((s) => s.settings.shortcuts);
  const enabled = useAppStore((s) => s.settings.shortcutsEnabled);

  const rows: Array<{ keys: string; label: string; scope: string }> = [
    { keys: shortcuts.commandPalette, label: 'Open Command Palette', scope: 'Global' },
    { keys: shortcuts.help, label: 'Open Keyboard Shortcuts Help', scope: 'Global' },
    { keys: 'G then L', label: 'Go to Library', scope: 'Global' },
    { keys: 'G then U', label: 'Go to Updates', scope: 'Global' },
    { keys: 'G then H', label: 'Go to History', scope: 'Global' },
    { keys: 'G then B', label: 'Go to Browse & Sources', scope: 'Global' },
    { keys: 'G then D', label: 'Go to Downloads', scope: 'Global' },
    { keys: 'J / K or ↑ / ↓', label: 'Move selection in lists', scope: 'Lists' },
    { keys: 'Enter', label: 'Open selected item', scope: 'Lists' },
    { keys: 'Esc', label: 'Close dialog / show reader controls', scope: 'Global' },
    { keys: shortcuts.readerSettings, label: 'Toggle Reader Settings drawer', scope: 'Reader' },
    { keys: 'C', label: 'Toggle Stealth Code Editor mode', scope: 'Reader' },
    { keys: 'Ctrl + / -', label: 'Increase / Decrease reader font size', scope: 'Reader' },
    { keys: shortcuts.fullscreen, label: 'Toggle Fullscreen', scope: 'Reader' },
    { keys: `${shortcuts.prevChapter} / ${shortcuts.nextChapter}`, label: 'Previous / Next chapter', scope: 'Reader' },
    { keys: shortcuts.autoScroll, label: 'Toggle Auto-scroll', scope: 'Reader' },
    { keys: shortcuts.bookmark, label: 'Toggle chapter Bookmark', scope: 'Reader' },
    { keys: shortcuts.tts, label: 'Toggle Text-to-Speech (TTS)', scope: 'Reader' },
    { keys: 'Ctrl+F', label: 'Find inside current chapter', scope: 'Reader' },
  ];

  return (
    <Modal
      open={open}
      onClose={() => setOpen(false)}
      title="Keyboard Shortcuts"
      description={
        enabled
          ? 'Single-key shortcuts are active outside text fields and can be remapped or disabled in Settings.'
          : 'Single-key shortcuts are currently turned off in Settings.'
      }
      maxWidthClass="max-w-xl"
    >
      <div className="divide-y divide-slate-200 dark:divide-slate-800">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-4 py-2.5 text-sm">
            <div>
              <span className="font-medium text-slate-900 dark:text-slate-100">{row.label}</span>
              <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">· {row.scope}</span>
            </div>
            <kbd className="rounded border border-slate-300 bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
              {row.keys}
            </kbd>
          </div>
        ))}
      </div>
    </Modal>
  );
}
