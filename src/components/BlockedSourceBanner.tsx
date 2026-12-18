import { useState } from 'react';
import { ExternalLink, Globe, Loader2, Save, ShieldAlert, ShieldCheck } from 'lucide-react';
import { db } from '../db';
import { platform } from '../platform';
import { pluginLoader } from '../plugins/loader';
import { useAppStore } from '../app/store';

interface BlockedSourceBannerProps {
  pluginId: string;
  targetUrl?: string;
  message?: string;
  onRetry: () => void;
}

export function BlockedSourceBanner({
  pluginId,
  targetUrl,
  message,
  onRetry,
}: BlockedSourceBannerProps) {
  const [cookie, setCookie] = useState('');
  const [userAgent, setUserAgent] = useState('');
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);

  const canVerifyInApp = platform.capabilities.inAppVerification;

  const resolveVerificationUrl = async (): Promise<string | undefined> => {
    if (targetUrl) return targetUrl;
    const plugin = await db.plugins.get(pluginId);
    return plugin?.meta.site || undefined;
  };

  const handleInAppVerify = async (interactive = false) => {
    const url = await resolveVerificationUrl();
    if (!url) {
      useAppStore.getState().addToast({
        message: 'No source URL is available to verify.',
        variant: 'warning',
      });
      return;
    }

    setVerifying(true);
    try {
      const result = await platform.verifySource(url, {
        silentFirst: !interactive,
        interactive,
      });

      if (result.cleared) {
        pluginLoader.terminate(pluginId);
        useAppStore.getState().addToast({
          message: 'Source verified. Reloading automatically...',
          variant: 'success',
        });
        onRetry();
      } else {
        useAppStore.getState().addToast({
          message: result.reason || 'Verification did not finish. Try opening the site interactively.',
          variant: 'warning',
        });
      }
    } catch (err) {
      useAppStore.getState().addToast({
        message: err instanceof Error ? err.message : 'In-app verification failed',
        variant: 'error',
      });
    } finally {
      setVerifying(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await db.plugins.update(pluginId, {
        customCookie: cookie.trim() || undefined,
        customUserAgent: userAgent.trim() || undefined,
        updatedAt: Date.now(),
      });
      pluginLoader.terminate(pluginId);
      useAppStore.getState().addToast({
        message: 'Saved source Cookie and User-Agent. Retrying...',
        variant: 'info',
      });
      onRetry();
    } finally {
      setSaving(false);
    }
  };

  const manualHeadersForm = (
    <>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="block text-xs">
          <span className="font-medium text-slate-700 dark:text-slate-300">
            Per-source Cookie header
          </span>
          <input
            type="text"
            value={cookie}
            onChange={(e) => setCookie(e.target.value)}
            placeholder="cf_clearance=...; session=..."
            className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </label>
        <label className="block text-xs">
          <span className="font-medium text-slate-700 dark:text-slate-300">
            Per-source User-Agent
          </span>
          <input
            type="text"
            value={userAgent}
            onChange={(e) => setUserAgent(e.target.value)}
            placeholder="Mozilla/5.0 ..."
            className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </label>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--lumen-accent)] px-3.5 text-xs font-medium text-[var(--lumen-accent-fg)] hover:opacity-90 disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" aria-hidden="true" />
          Save headers and retry
        </button>
        {!canVerifyInApp && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            Retry without changes
          </button>
        )}
      </div>
    </>
  );

  return (
    <div
      role="alert"
      className="rounded-xl border border-amber-300 bg-amber-50/70 p-5 text-slate-900 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-slate-100"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldAlert
            className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400"
            aria-hidden="true"
          />
          <div>
            <h3 className="text-sm font-semibold">This source blocked the request</h3>
            <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
              {canVerifyInApp
                ? message ||
                  'This site requires a quick security check or login. Verify it inside Lumen and your session will be saved and retried automatically.'
                : message ||
                  'The remote site returned a challenge or access block (403/503). In the Lumen desktop app this clears automatically in-app; in web preview you can optionally paste a Cookie and User-Agent below.'}
            </p>
          </div>
        </div>
        {targetUrl && (
          <button
            type="button"
            onClick={() => platform.openExternal(targetUrl)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-400/70 bg-white px-3 text-xs font-medium text-slate-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            Open in browser
          </button>
        )}
      </div>

      {canVerifyInApp ? (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={verifying}
              onClick={() => void handleInAppVerify(false)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--lumen-accent)] px-4 text-xs font-medium text-[var(--lumen-accent-fg)] hover:opacity-90 disabled:opacity-60"
            >
              {verifying ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {verifying ? 'Verifying source...' : 'Verify in App & Retry'}
            </button>
            <button
              type="button"
              disabled={verifying}
              onClick={() => void handleInAppVerify(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              Open in App Browser
            </button>
            <button
              type="button"
              disabled={verifying}
              onClick={onRetry}
              className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Retry
            </button>
          </div>

          <details className="rounded-lg border border-amber-200/80 bg-white/60 p-3 dark:border-amber-900/60 dark:bg-slate-950/40">
            <summary className="cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300">
              Advanced: manual Cookie &amp; User-Agent override
            </summary>
            {manualHeadersForm}
          </details>
        </div>
      ) : (
        manualHeadersForm
      )}
    </div>
  );
}
