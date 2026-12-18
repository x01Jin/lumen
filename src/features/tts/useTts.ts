import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppStore } from '../../app/store';

export interface TtsController {
  supported: boolean;
  voices: SpeechSynthesisVoice[];
  state: 'idle' | 'playing' | 'paused';
  currentIndex: number;
  totalParagraphs: number;
  sleepRemainingSec: number | null;
  play: (startIdx?: number) => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  nextParagraph: () => void;
  prevParagraph: () => void;
}

const DIVIDER_REGEX = /^[\s\-–—*_~•·.=+]+$/;

function chunkText(text: string, maxLen = 240): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return [clean];
  const sentences = clean.match(/[^.!?。！？]+[.!?。！？]*/g) ?? [clean];
  const chunks: string[] = [];
  let current = '';

  for (const s of sentences) {
    const piece = s.trim();
    if (!piece) continue;
    if ((current + ' ' + piece).trim().length <= maxLen) {
      current = (current + ' ' + piece).trim();
    } else {
      if (current) chunks.push(current);
      if (piece.length <= maxLen) {
        current = piece;
      } else {
        // Hard wrap overly long sentences at word boundaries
        const words = piece.split(' ');
        let buf = '';
        for (const w of words) {
          if ((buf + ' ' + w).trim().length > maxLen) {
            if (buf) chunks.push(buf);
            buf = w;
          } else {
            buf = (buf + ' ' + w).trim();
          }
        }
        current = buf;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export function useTts(options: {
  getShadowRoot: () => ShadowRoot | null;
  chapterId: number;
  novelTitle: string;
  chapterTitle: string;
  onChapterFinished: () => void;
}): TtsController {
  const { getShadowRoot, chapterId, novelTitle, chapterTitle, onChapterFinished } = options;
  const ttsSettings = useAppStore((s) => s.settings.tts);
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [state, setState] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [totalParagraphs, setTotalParagraphs] = useState(0);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);

  const paragraphsRef = useRef<HTMLElement[]>([]);
  const indexRef = useRef(0);
  const stateRef = useRef<'idle' | 'playing' | 'paused'>('idle');
  const tokenRef = useRef(0);
  const chaptersSpokenRef = useRef(0);
  const sleepDeadlineRef = useRef<number | null>(null);

  // Load voices (including async late-loading browser voices)
  useEffect(() => {
    if (!supported) return;
    const syncVoices = () => {
      const list = window.speechSynthesis.getVoices();
      if (list.length > 0) setVoices(list);
    };
    syncVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', syncVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', syncVoices);
    };
  }, [supported]);

  const clearHighlight = useCallback(() => {
    const root = getShadowRoot();
    if (!root) return;
    root.querySelectorAll('.lumen-tts-active').forEach((el) => {
      el.classList.remove('lumen-tts-active');
    });
  }, [getShadowRoot]);

  const collectParagraphs = useCallback((): HTMLElement[] => {
    const root = getShadowRoot();
    if (!root) return [];
    const nodes = Array.from(
      root.querySelectorAll<HTMLElement>('p, h1, h2, h3, h4, blockquote, li')
    );
    const filtered = nodes.filter((el) => {
      const txt = (el.textContent || '').trim();
      if (!txt) return false;
      if (DIVIDER_REGEX.test(txt)) return false;
      return true;
    });
    paragraphsRef.current = filtered;
    setTotalParagraphs(filtered.length);
    return filtered;
  }, [getShadowRoot]);

  const stop = useCallback(() => {
    tokenRef.current++;
    if (supported) {
      window.speechSynthesis.cancel();
    }
    stateRef.current = 'idle';
    setState('idle');
    clearHighlight();
    sleepDeadlineRef.current = null;
    setSleepRemainingSec(null);
    useAppStore.getState().announce('Text to speech stopped');
  }, [supported, clearHighlight]);

  const speakParagraph = useCallback(
    (idx: number, runToken: number) => {
      if (!supported || tokenRef.current !== runToken) return;
      const list = paragraphsRef.current;
      if (idx >= list.length) {
        clearHighlight();
        chaptersSpokenRef.current++;
        const limit = useAppStore.getState().settings.tts.stopAfterChapters;
        if (limit > 0 && chaptersSpokenRef.current >= limit) {
          stop();
          useAppStore.getState().addToast({
            message: `TTS stopped after ${limit} chapter(s).`,
            variant: 'info',
          });
          return;
        }
        if (useAppStore.getState().settings.tts.autoAdvance) {
          stateRef.current = 'idle';
          setState('idle');
          onChapterFinished();
        } else {
          stop();
        }
        return;
      }

      indexRef.current = idx;
      setCurrentIndex(idx);
      clearHighlight();

      const el = list[idx];
      el.classList.add('lumen-tts-active');
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });

      const chunks = chunkText(el.textContent || '');
      const settingsNow = useAppStore.getState().settings.tts;
      const availableVoices = window.speechSynthesis.getVoices();
      const chosenVoice = availableVoices.find((v) => v.voiceURI === settingsNow.voiceURI);

      let chunkIdx = 0;
      const speakNextChunk = () => {
        if (tokenRef.current !== runToken) return;
        if (chunkIdx >= chunks.length) {
          speakParagraph(idx + 1, runToken);
          return;
        }
        const utter = new SpeechSynthesisUtterance(chunks[chunkIdx++]);
        if (chosenVoice) utter.voice = chosenVoice;
        utter.rate = settingsNow.rate;
        utter.pitch = settingsNow.pitch;
        utter.volume = settingsNow.volume;
        utter.onend = () => {
          if (tokenRef.current === runToken && stateRef.current === 'playing') {
            speakNextChunk();
          }
        };
        utter.onerror = (ev) => {
          if (ev.error === 'interrupted' || ev.error === 'canceled') return;
          if (tokenRef.current === runToken) {
            speakParagraph(idx + 1, runToken);
          }
        };
        window.speechSynthesis.speak(utter);
      };

      speakNextChunk();
    },
    [supported, clearHighlight, onChapterFinished, stop]
  );

  const play = useCallback(
    (startIdx?: number) => {
      if (!supported) {
        useAppStore.getState().addToast({
          message: 'Web Speech API is not supported in this browser.',
          variant: 'warning',
        });
        return;
      }
      const list = collectParagraphs();
      if (list.length === 0) return;

      tokenRef.current++;
      const runToken = tokenRef.current;
      window.speechSynthesis.cancel();

      const target = Math.max(0, Math.min(startIdx ?? indexRef.current, list.length - 1));
      stateRef.current = 'playing';
      setState('playing');

      if (ttsSettings.sleepMinutes > 0 && !sleepDeadlineRef.current) {
        sleepDeadlineRef.current = Date.now() + ttsSettings.sleepMinutes * 60_000;
      }

      useAppStore.getState().announce('Text to speech started');
      speakParagraph(target, runToken);
    },
    [supported, collectParagraphs, speakParagraph, ttsSettings.sleepMinutes]
  );

  const pause = useCallback(() => {
    if (!supported || stateRef.current !== 'playing') return;
    window.speechSynthesis.pause();
    stateRef.current = 'paused';
    setState('paused');
    useAppStore.getState().announce('Text to speech paused');
  }, [supported]);

  const resume = useCallback(() => {
    if (!supported || stateRef.current !== 'paused') return;
    window.speechSynthesis.resume();
    stateRef.current = 'playing';
    setState('playing');
    useAppStore.getState().announce('Text to speech resumed');
  }, [supported]);

  const nextParagraph = useCallback(() => {
    const next = Math.min(indexRef.current + 1, Math.max(0, paragraphsRef.current.length - 1));
    play(next);
  }, [play]);

  const prevParagraph = useCallback(() => {
    const prev = Math.max(0, indexRef.current - 1);
    play(prev);
  }, [play]);

  // Sleep timer tick
  useEffect(() => {
    if (state !== 'playing' || ttsSettings.sleepMinutes <= 0) {
      setSleepRemainingSec(null);
      return;
    }
    if (!sleepDeadlineRef.current) {
      sleepDeadlineRef.current = Date.now() + ttsSettings.sleepMinutes * 60_000;
    }
    const timer = setInterval(() => {
      if (!sleepDeadlineRef.current) return;
      const rem = Math.max(0, Math.ceil((sleepDeadlineRef.current - Date.now()) / 1000));
      setSleepRemainingSec(rem);
      if (rem <= 0) {
        stop();
        useAppStore.getState().addToast({ message: 'TTS sleep timer ended.', variant: 'info' });
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [state, ttsSettings.sleepMinutes, stop]);

  // Media Session integration
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: chapterTitle,
        artist: novelTitle,
        album: 'Lumen Reader',
      });
      navigator.mediaSession.setActionHandler('play', () =>
        stateRef.current === 'paused' ? resume() : play()
      );
      navigator.mediaSession.setActionHandler('pause', () => pause());
      navigator.mediaSession.setActionHandler('stop', () => stop());
      navigator.mediaSession.setActionHandler('nexttrack', () => nextParagraph());
      navigator.mediaSession.setActionHandler('previoustrack', () => prevParagraph());
    } catch {
      // MediaSession optional
    }
  }, [chapterTitle, novelTitle, play, pause, resume, stop, nextParagraph, prevParagraph]);

  // Reset paragraph pointer when chapter changes, cleanup on unmount
  useEffect(() => {
    indexRef.current = 0;
    setCurrentIndex(0);
    return () => {
      tokenRef.current++;
      if (supported) window.speechSynthesis.cancel();
    };
  }, [chapterId, supported]);

  return {
    supported,
    voices,
    state,
    currentIndex,
    totalParagraphs,
    sleepRemainingSec,
    play,
    pause,
    resume,
    stop,
    nextParagraph,
    prevParagraph,
  };
}
