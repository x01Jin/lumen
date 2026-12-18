import { platform } from '../platform';
import { compareVersions } from '../lib/chapter-utils';
import type { PluginManifestItem, PluginRepo } from '../types';

export const DEFAULT_LNREADER_REPO_ID = 'lnreader-official';
export const DEFAULT_LNREADER_GITHUB = 'LNReader/lnreader-plugins';

export interface DiscoveredRepo {
  tag: string;
  url: string;
}

/**
 * Discovers the highest version branch (e.g. `plugins/v3.0.0`) or legacy version
 * folder on an LNReader plugins GitHub repository (e.g. LNReader/lnreader-plugins).
 */
export async function discoverGitHubPluginsRepo(
  ownerRepo = DEFAULT_LNREADER_GITHUB,
  proxyBaseUrl = '',
  timeout = 30000
): Promise<DiscoveredRepo> {
  const cleanRepo = ownerRepo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '');
  const ghHeaders = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Lumen-Reader/1.0',
  };

  // 1) Current LNReader layout: branches named `plugins/v3.0.0`, `plugins/v3.1.0`, etc.
  try {
    const refsRes = await platform.proxyFetch(
      {
        url: `https://api.github.com/repos/${cleanRepo}/git/matching-refs/heads/plugins`,
        method: 'GET',
        headers: ghHeaders,
        timeout,
      },
      proxyBaseUrl
    );
    if (refsRes.ok) {
      const refs = JSON.parse(refsRes.body) as Array<{ ref?: string }>;
      if (Array.isArray(refs)) {
        const branchTags = refs
          .map((r) => {
            const m = typeof r.ref === 'string' ? r.ref.match(/^refs\/heads\/plugins\/(v?\d+\.\d+.*)$/i) : null;
            return m ? m[1] : null;
          })
          .filter((v): v is string => Boolean(v))
          .sort((a, b) => compareVersions(b, a));

        if (branchTags.length > 0) {
          const tag = branchTags[0];
          const url = `https://raw.githubusercontent.com/${cleanRepo}/plugins/${tag}/.dist/plugins.min.json`;
          return { tag, url };
        }
      }
    }
  } catch {
    // Fall through to legacy layout / direct raw probe
  }

  // 2) Legacy/fork layout: version folders inside a `plugins` branch
  try {
    const contentsRes = await platform.proxyFetch(
      {
        url: `https://api.github.com/repos/${cleanRepo}/contents?ref=plugins`,
        method: 'GET',
        headers: ghHeaders,
        timeout,
      },
      proxyBaseUrl
    );
    if (contentsRes.ok) {
      const entries = JSON.parse(contentsRes.body) as Array<{ name?: string; type?: string }>;
      if (Array.isArray(entries)) {
        const versionFolders = entries
          .filter((e) => e.type === 'dir' && typeof e.name === 'string' && /^v?\d+\.\d+/i.test(e.name))
          .map((e) => e.name as string)
          .sort((a, b) => compareVersions(b, a));
        if (versionFolders.length > 0) {
          const tag = versionFolders[0];
          const url = `https://raw.githubusercontent.com/${cleanRepo}/plugins/${tag}/.dist/plugins.min.json`;
          return { tag, url };
        }
      }
    }
  } catch {
    // Fall through to direct raw probe
  }

  // 3) Direct raw fallback (works even if GitHub API is rate-limited)
  for (const candidateTag of ['v3.0.0', 'v3.1.0', 'v2.0.0']) {
    const candidateUrl = `https://raw.githubusercontent.com/${cleanRepo}/plugins/${candidateTag}/.dist/plugins.min.json`;
    try {
      const probe = await platform.proxyFetch(
        { url: candidateUrl, method: 'GET', headers: { Accept: 'application/json' }, timeout },
        proxyBaseUrl
      );
      if (probe.ok && probe.body.trim().startsWith('[')) {
        return { tag: candidateTag, url: candidateUrl };
      }
    } catch {
      // Try next candidate
    }
  }

  throw new Error(
    `Could not discover a plugins.min.json manifest on github.com/${cleanRepo}. Enter a direct plugins.min.json URL manually.`
  );
}

export function validateAndNormalizeManifest(
  raw: unknown,
  repoId?: string
): PluginManifestItem[] {
  if (!Array.isArray(raw)) {
    throw new Error('Manifest must be a JSON array of plugins');
  }

  const out: PluginManifestItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim() : '';
    const name = typeof obj.name === 'string' ? obj.name.trim() : id;
    const url = typeof obj.url === 'string' ? obj.url.trim() : '';
    if (!id || !url) continue;

    // Basic URL safety check
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
    } catch {
      continue;
    }

    const rawLang =
      typeof obj.lang === 'string'
        ? obj.lang.replace(/[\u200e\u200f\u202a-\u202e]/g, '').trim()
        : '';

    out.push({
      id,
      name: name || id,
      site: typeof obj.site === 'string' ? obj.site.trim() : '',
      lang: rawLang || 'Unknown',
      version: typeof obj.version === 'string' && obj.version.trim() ? obj.version.trim() : '1.0.0',
      url,
      iconUrl: typeof obj.iconUrl === 'string' ? obj.iconUrl.trim() : undefined,
      customJS: typeof obj.customJS === 'string' ? obj.customJS : undefined,
      customCSS: typeof obj.customCSS === 'string' ? obj.customCSS : undefined,
      repoId,
    });
  }

  return out;
}

export async function fetchRepoManifest(
  repo: PluginRepo,
  proxyBaseUrl = '',
  timeout = 30000
): Promise<PluginManifestItem[]> {
  const res = await platform.proxyFetch(
    {
      url: repo.url,
      method: 'GET',
      headers: { Accept: 'application/json' },
      timeout,
    },
    proxyBaseUrl
  );

  if (!res.ok) {
    throw new Error(`Failed to fetch repository "${repo.name}" (HTTP ${res.status})`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(res.body);
  } catch {
    throw new Error(`Repository "${repo.name}" did not return valid JSON`);
  }

  const items = validateAndNormalizeManifest(parsed, repo.id);
  if (items.length === 0) {
    throw new Error(`Repository "${repo.name}" returned 0 valid plugins`);
  }
  return items;
}
