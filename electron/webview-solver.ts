import { BrowserWindow, shell } from 'electron';
import { NetworkRequestError } from '../src/lib/network-errors';
import { assertHostSafe } from '../src/lib/http-safety';
import {
  isChallengeDocumentSnapshot,
  isCloudflareOriginErrorDocument,
} from '../src/lib/source-response';
import { validateProxyUrl } from '../src/lib/ssrf';
import type {
  VerifySourceOptions,
  VerifySourceResult,
  WebviewFetchOptions,
  WebviewFetchResult,
} from '../src/platform/types';
import { SOURCES_PARTITION } from './ipc-channels';
import { getSourcesSession, getSourcesUserAgent } from './network';

const DEFAULT_SILENT_TIMEOUT_MS = 6000;
const INTERACTIVE_TIMEOUT_MS = 120_000;
const DEFAULT_WEBVIEW_FETCH_TIMEOUT_MS = 30_000;
const DEFAULT_WEBVIEW_SETTLE_MS = 300;
const MAX_WEBVIEW_SETTLE_MS = 5000;
const PAGE_POLL_MS = 250;

const inflightVerifications = new Map<string, Promise<VerifySourceResult>>();

async function hasClearanceCookie(url: string): Promise<boolean> {
  const ses = getSourcesSession();
  try {
    const cookies = await ses.cookies.get({ url });
    return cookies.some(
      (c) =>
        c.name === 'cf_clearance' ||
        c.name === '__ddg1_' ||
        c.name === '__ddg2_' ||
        c.name === 'ddg_clearance'
    );
  } catch {
    return false;
  }
}

async function getCookieHeaderForUrl(url: string): Promise<string> {
  const ses = getSourcesSession();
  try {
    const cookies = await ses.cookies.get({ url });
    return cookies.map((c) => `${c.name}=${c.value}`).join('; ');
  } catch {
    return '';
  }
}

function createHardenedSolverWindow(
  parentWindow: BrowserWindow | null,
  show: boolean
): BrowserWindow {
  const win = new BrowserWindow({
    width: 960,
    height: 700,
    minWidth: 480,
    minHeight: 420,
    show,
    parent: parentWindow && !parentWindow.isDestroyed() ? parentWindow : undefined,
    title: 'Lumen | Verify Source (closes automatically)',
    autoHideMenuBar: true,
    backgroundColor: '#0f1219',
    webPreferences: {
      partition: SOURCES_PARTITION,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      allowRunningInsecureContent: false,
      webSecurity: true,
    },
  });

  // Block untrusted popups from ad-heavy novel sites; allow same-origin redirects in-place
  win.webContents.setWindowOpenHandler(({ url }) => {
    const check = validateProxyUrl(url);
    if (check.valid && check.url) {
      try {
        const currentOrigin = new URL(win.webContents.getURL() || check.url.origin).origin;
        if (check.url.origin === currentOrigin) {
          void win.loadURL(check.url.toString());
        }
      } catch {
        // Ignore malformed origin comparisons
      }
    }
    return { action: 'deny' };
  });

  return win;
}

type PageState = 'loading' | 'challenge' | 'origin-error' | 'cleared';

interface PageInspection {
  state: PageState;
  url: string;
  title: string;
  html?: string;
}

interface RawDocumentSnapshot {
  href: string;
  title: string;
  text: string;
  readyState: string;
  selectorReady: boolean | null;
  selectorInvalid: boolean;
  hasChallengeDom: boolean;
}

async function inspectDocumentState(
  win: BrowserWindow,
  waitForSelector?: string
): Promise<PageInspection> {
  if (win.isDestroyed()) return { state: 'loading', url: '', title: '' };
  try {
    const selector = waitForSelector ? JSON.stringify(waitForSelector) : 'null';
    const snapshot = (await win.webContents.executeJavaScript(
      `(() => {
        const selector = ${selector};
        let selectorReady = null;
        let selectorInvalid = false;
        if (selector) {
          try {
            selectorReady = Array.from(document.querySelectorAll(selector)).some(
              (el) => (el.textContent || '').trim().length > 0
            );
          } catch {
            selectorInvalid = true;
          }
        }
        return {
          href: window.location.href || '',
          title: document.title || '',
          text: document.body ? document.body.innerText.slice(0, 6000) : '',
          readyState: document.readyState || '',
          selectorReady,
          selectorInvalid,
          hasChallengeDom: Boolean(document.querySelector('#challenge-running, #cf-challenge-running, #challenge-stage, iframe[src*="challenges.cloudflare.com"]')),
        };
      })()`,
      true
    )) as RawDocumentSnapshot;

    const currentUrl = snapshot.href || win.webContents.getURL();
    if (!currentUrl || currentUrl === 'about:blank' || snapshot.readyState === 'loading') {
      return { state: 'loading', url: currentUrl, title: snapshot.title };
    }

    if (isCloudflareOriginErrorDocument(snapshot.title, snapshot.text)) {
      return { state: 'origin-error', url: currentUrl, title: snapshot.title };
    }

    if (
      isChallengeDocumentSnapshot(
        snapshot.title,
        snapshot.text,
        snapshot.hasChallengeDom
      )
    ) {
      return { state: 'challenge', url: currentUrl, title: snapshot.title };
    }

    if (snapshot.selectorInvalid) {
      throw new Error(`Invalid waitForSelector: ${waitForSelector || ''}`);
    }
    if (waitForSelector ? !snapshot.selectorReady : snapshot.readyState !== 'complete') {
      return { state: 'loading', url: currentUrl, title: snapshot.title };
    }

    return { state: 'cleared', url: currentUrl, title: snapshot.title };
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Invalid waitForSelector:')) throw err;
    return { state: 'loading', url: '', title: '' };
  }
}

/**
 * Two-stage in-app source verification:
 * 1. Hidden pass: loads the target URL inside Electron's shared Chromium session. Many JS
 *    challenges pass automatically within a few seconds without showing a window.
 * 2. Interactive fallback: if a Turnstile / captcha / login screen remains, reveals the window
 *    centered on Lumen and closes it automatically as soon as verification completes.
 */
export async function verifySourceInApp(
  parentWindow: BrowserWindow | null,
  rawUrl: string,
  options: VerifySourceOptions = {}
): Promise<VerifySourceResult> {
  const check = validateProxyUrl(rawUrl);
  if (!check.valid || !check.url) {
    return { cleared: false, url: rawUrl, reason: check.reason || 'Invalid or blocked URL.' };
  }
  const parsed = check.url;
  await assertHostSafe(parsed);

  const dedupeKey = parsed.origin;
  const existing = inflightVerifications.get(dedupeKey);
  if (existing) {
    return existing;
  }

  const run = (async (): Promise<VerifySourceResult> => {
    const ses = getSourcesSession();
    const userAgent = getSourcesUserAgent();
    const silentFirst = options.interactive ? false : (options.silentFirst ?? true);
    const silentTimeoutMs = Math.min(
      15_000,
      Math.max(2000, options.silentTimeoutMs ?? DEFAULT_SILENT_TIMEOUT_MS)
    );

    const win = createHardenedSolverWindow(parentWindow, !silentFirst);
    let settled = false;
    let sawChallenge = false;
    let loadCount = 0;

    return new Promise<VerifySourceResult>((resolve) => {
      let silentTimer: ReturnType<typeof setTimeout> | null = null;
      let hardTimer: ReturnType<typeof setTimeout> | null = null;
      let pollTimer: ReturnType<typeof setInterval> | null = null;

      const finish = (result: VerifySourceResult) => {
        if (settled) return;
        settled = true;
        if (silentTimer) clearTimeout(silentTimer);
        if (hardTimer) clearTimeout(hardTimer);
        if (pollTimer) clearInterval(pollTimer);
        ses.cookies.removeListener('changed', onCookieChanged);
        if (!win.isDestroyed()) {
          win.destroy();
        }
        resolve(result);
      };

      const checkCleared = async (delayMs = 0) => {
        if (settled || win.isDestroyed()) return;
        if (delayMs > 0) {
          await new Promise((r) => setTimeout(r, delayMs));
        }
        if (settled || win.isDestroyed()) return;

        const inspection = await inspectDocumentState(win);
        const currentUrl = inspection.url || win.webContents.getURL() || parsed.toString();
        if (inspection.state === 'origin-error') {
          finish({
            cleared: false,
            url: currentUrl,
            userAgent,
            reason: 'The source is unavailable right now. Its server did not respond successfully.',
          });
          return;
        }
        if (inspection.state !== 'cleared') {
          if (inspection.state === 'challenge') sawChallenge = true;
          return;
        }

        const hasCf = await hasClearanceCookie(currentUrl);
        if (
          hasCf ||
          (!options.interactive && loadCount > 0) ||
          (options.interactive && sawChallenge)
        ) {
          finish({ cleared: true, url: currentUrl, userAgent });
        }
      };

      const onCookieChanged = (
        _event: Electron.Event,
        cookie: Electron.Cookie,
        _cause: string,
        removed: boolean
      ) => {
        if (removed || settled) return;
        if (
          cookie.name === 'cf_clearance' ||
          cookie.name === '__ddg1_' ||
          cookie.name === '__ddg2_'
        ) {
          void checkCleared(700);
        }
      };

      ses.cookies.on('changed', onCookieChanged);

      win.webContents.on('did-finish-load', () => {
        loadCount += 1;
        void checkCleared(450);
      });

      win.webContents.on('page-title-updated', (_ev, _title) => {
        if (loadCount > 0) void checkCleared(500);
      });

      win.on('closed', async () => {
        if (settled) return;
        const hasCf = await hasClearanceCookie(parsed.toString());
        finish({
          cleared: hasCf,
          url: parsed.toString(),
          userAgent,
          reason: hasCf ? undefined : 'Verification window closed before completion.',
        });
      });

      if (silentFirst) {
        silentTimer = setTimeout(() => {
          if (settled || win.isDestroyed()) return;
          if (!win.isVisible()) {
            win.center();
            win.show();
            win.focus();
          }
        }, silentTimeoutMs);
      }

      pollTimer = setInterval(() => {
        if (loadCount > 0 && !settled) {
          void checkCleared(0);
        }
      }, 1500);

      hardTimer = setTimeout(() => {
        finish({
          cleared: false,
          url: win.isDestroyed()
            ? parsed.toString()
            : win.webContents.getURL() || parsed.toString(),
          userAgent,
          reason: 'Verification timed out before the source cleared.',
        });
      }, INTERACTIVE_TIMEOUT_MS);

      void win.loadURL(parsed.toString(), { userAgent }).catch((err) => {
        // ERR_ABORTED (-3) happens normally during Cloudflare meta/JS redirects
        const msg = err instanceof Error ? err.message : String(err);
        if (!/ERR_ABORTED|-3\b/i.test(msg)) {
          finish({
            cleared: false,
            url: parsed.toString(),
            userAgent,
            reason: msg,
          });
        }
      });
    });
  })();

  inflightVerifications.set(dedupeKey, run);
  try {
    return await run;
  } finally {
    if (inflightVerifications.get(dedupeKey) === run) {
      inflightVerifications.delete(dedupeKey);
    }
  }
}

/**
 * Real desktop implementation of LNReader's `fetchViaWebview(url, options)`.
 *
 * It starts hidden in the shared source session. A challenge page is given a
 * short silent grace period to clear on its own; if it remains, the same
 * window is revealed so the person can complete it. Once the requested
 * content is present, HTML and cookies are returned from that session.
 */
export async function webviewFetchInApp(
  parentWindow: BrowserWindow | null,
  rawUrl: string,
  options: WebviewFetchOptions = {}
): Promise<WebviewFetchResult> {
  const check = validateProxyUrl(rawUrl);
  if (!check.valid || !check.url) {
    throw new Error(check.reason || 'Blocked or invalid URL for webview fetch.');
  }
  const parsed = check.url;
  await assertHostSafe(parsed);

  const requestedUa = typeof options.userAgent === 'string' ? options.userAgent.trim() : '';
  const userAgent = requestedUa || getSourcesUserAgent();
  const timeoutMs = Math.min(
    INTERACTIVE_TIMEOUT_MS,
    Math.max(1000, Number(options.timeoutMs) || DEFAULT_WEBVIEW_FETCH_TIMEOUT_MS)
  );
  const rawSilent = Number(options.silentTimeoutMs);
  const silentTimeoutMs = Math.min(
    30_000,
    Math.max(
      0,
      Number.isFinite(rawSilent) && options.silentTimeoutMs !== undefined
        ? rawSilent
        : DEFAULT_SILENT_TIMEOUT_MS
    )
  );
  const rawSettle = Number(options.settleMs);
  const settleMs = Math.min(
    MAX_WEBVIEW_SETTLE_MS,
    Math.max(
      0,
      Number.isFinite(rawSettle) && options.settleMs !== undefined
        ? rawSettle
        : DEFAULT_WEBVIEW_SETTLE_MS
    )
  );
  const waitForSelector =
    typeof options.waitForSelector === 'string' && options.waitForSelector.trim()
      ? options.waitForSelector.trim()
      : undefined;

  const win = createHardenedSolverWindow(parentWindow, false);
  const startedAt = Date.now();

  try {
    return await new Promise<WebviewFetchResult>((resolve, reject) => {
      let done = false;
      let revealed = false;
      let polling = false;
      let challengeSince: number | null = null;
      let settledAt: number | null = null;

      const pollTimer = setInterval(() => {
        void pollPage();
      }, PAGE_POLL_MS);
      let hardTimer: ReturnType<typeof setTimeout> | null = null;

      const stopTimers = () => {
        clearInterval(pollTimer);
        if (hardTimer) clearTimeout(hardTimer);
        hardTimer = null;
      };

      const succeed = (result: WebviewFetchResult) => {
        if (done) return;
        done = true;
        stopTimers();
        resolve(result);
      };

      const fail = (error: unknown) => {
        if (done) return;
        done = true;
        stopTimers();
        const normalized =
          error instanceof Error
            ? error
            : new NetworkRequestError({
                kind: 'network',
                message: String(error || 'WebView fetch failed.'),
                url: parsed.toString(),
              });
        reject(normalized);
      };

      const armDeadline = (ms: number, message: string) => {
        if (hardTimer) clearTimeout(hardTimer);
        hardTimer = setTimeout(() => {
          fail(
            new NetworkRequestError({
              kind: 'timeout',
              message,
              url: win.isDestroyed() ? parsed.toString() : win.webContents.getURL() || parsed.toString(),
              timeoutMs: ms,
              elapsedMs: Date.now() - startedAt,
            })
          );
        }, ms);
      };

      const revealForInteraction = () => {
        if (done || revealed || win.isDestroyed()) return;
        revealed = true;
        settledAt = null;
        win.center();
        win.show();
        win.focus();
        armDeadline(
          INTERACTIVE_TIMEOUT_MS,
          'Verification timed out before the source page became available. Try again.'
        );
      };

      armDeadline(
        timeoutMs,
        `The source page took too long to load (limit ${Math.round(timeoutMs / 1000)} seconds). Try again.`
      );

      async function pollPage(): Promise<void> {
        if (done || polling || win.isDestroyed()) return;
        polling = true;
        try {
          const inspection = await inspectDocumentState(win, waitForSelector);
          if (done) return;

          if (inspection.state === 'origin-error') {
            const statusMatch = inspection.title.match(/\b(5\d\d)\b/);
            fail(
              new NetworkRequestError({
                kind: 'upstream-http',
                ...(statusMatch ? { status: Number(statusMatch[1]) } : {}),
                message: statusMatch
                  ? undefined
                  : 'The source is unavailable right now. Its server did not respond successfully.',
                url: inspection.url || parsed.toString(),
                elapsedMs: Date.now() - startedAt,
              })
            );
            return;
          }

          if (inspection.state === 'challenge') {
            settledAt = null;
            if (challengeSince === null) challengeSince = Date.now();
            if (!revealed && Date.now() - challengeSince >= silentTimeoutMs) {
              revealForInteraction();
            }
            return;
          }

          if (inspection.state !== 'cleared') return;

          challengeSince = null;
          if (settledAt === null) settledAt = Date.now() + settleMs;
          if (Date.now() < settledAt) return;

          const html = (await win.webContents.executeJavaScript(
            'document.documentElement ? document.documentElement.outerHTML : ""',
            true
          )) as string;
          if (done || win.isDestroyed()) return;
          const finalUrl = inspection.url || win.webContents.getURL() || parsed.toString();
          const cookies = await getCookieHeaderForUrl(finalUrl);
          succeed({
            ok: true,
            title: inspection.title,
            html,
            url: finalUrl,
            cookies,
          });
        } catch (err) {
          if (err instanceof Error && err.message.startsWith('Invalid waitForSelector:')) {
            fail(err);
          }
          // Navigation can invalidate an executeJavaScript call mid-page.
          // The next poll retries until the deadline or a real load error.
        } finally {
          polling = false;
        }
      }

      win.webContents.on(
        'did-fail-load',
        (_ev, errorCode, errorDesc, _validatedURL, isMainFrame) => {
          if (!isMainFrame || errorCode === -3 || done) return;
          // Subframes and cancelled redirects are not the top-level page result.
          fail(
            new NetworkRequestError({
              kind: 'network',
              message: `Could not load the source page (${errorDesc || `error ${errorCode}`}).`,
              url: parsed.toString(),
              elapsedMs: Date.now() - startedAt,
            })
          );
        }
      );

      win.on('closed', () => {
        if (!done) {
          fail(
            new NetworkRequestError({
              kind: 'network',
              message: 'The source window was closed before the page was ready.',
              url: parsed.toString(),
            })
          );
        }
      });

      void win.loadURL(parsed.toString(), { userAgent }).catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        if (!/ERR_ABORTED|-3\b/i.test(msg)) fail(err);
      });
    });
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
}

export function openSafeExternalUrl(rawUrl: string): void {
  const check = validateProxyUrl(rawUrl);
  if (!check.valid || !check.url) return;
  void shell.openExternal(check.url.toString());
}
