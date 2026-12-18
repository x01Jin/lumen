# Lumen: one-shot build prompt (LNReader-style reader for PC)

Paste everything below the line into Google AI Studio (Build mode, highest reasoning setting).

---

## Task

Build **Lumen**, a desktop-first light novel reader modeled on the LNReader Android app: library, plugin sources, offline downloads. It runs LNReader's existing community plugins unchanged, so no scrapers are written by hand.

Plan the architecture and file tree in a few lines, then write all files in dependency order (types, db, platform, plugins, features, UI). Write real code only: no stubs, no TODOs, no "implement later". After writing, check the acceptance list at the end and fix gaps.

## Priorities (output may hit a length limit)

- **P0, must be complete and working:** server proxy, plugin loader, Browse, Library, Novel page, Reader (scroll mode, core settings, progress), Downloads, demo plugin.
- **P1:** paged mode, TTS, EPUB export/import, backup, Updates, History, global search, command palette, full accessibility pass.
- **P2:** statistics, bionic reading, reading ruler, replace rules, custom CSS/JS, auto-update timer.

Never leave a P0 or P1 item half-built to fit more P2 in. If something must be cut, cut P2 and list it in a final "Not built" note. Do not silently skip anything.

## Stack

- React 18, TypeScript strict, Vite, Tailwind, React Router (HashRouter), Zustand (UI state only), Dexie (all persistence; settings live in Dexie and are mirrored to Zustand).
- `server.ts`: Express that runs Vite in middleware mode, so `npm run dev` starts server and client on one port. If the host cannot run Node, the client must still start; the proxy base URL is then configurable in Advanced settings.
- Proxy endpoints: `/api/proxy` (fetch a URL with custom method, headers, body; return status, final URL, headers, body) and `/api/image?url=...&h=<base64 JSON headers>` (binary, so `<img>` tags can use it). Proxy rules: http/https only; block localhost, private and link-local IP ranges (including after redirects); bind to 127.0.0.1; 15 s default timeout; cap response size.
- `platform/` interface for network, file save/open, wake lock, notifications, with a `WebPlatform` implementation, so a Tauri or Electron build can be added later without touching UI code.
- Libraries: dexie, zustand, cheerio, htmlparser2, dayjs, urlencode, qs, @noble/ciphers, dompurify, jszip, lucide-react, @tanstack/react-virtual, react-router-dom, @fontsource packages for reader fonts, express, tsx, concurrently. Nothing else unless required.

## Plugin compatibility (core feature)

LNReader plugins are compiled CommonJS files with a default-exported plugin instance. Load and run them as-is.

**Repositories.** A repo URL points to `plugins.min.json`, an array of `{ id, name, site, lang, version, url, iconUrl }` (optional `customJS`, `customCSS`). Tolerate missing fields; validate before saving. URL pattern: `https://raw.githubusercontent.com/<user>/<repo>/plugins/<tag>/.dist/plugins.min.json`, where `plugins` is a branch and `<tag>` is a folder in it. Default repo: `LNReader/lnreader-plugins`. Discover the tag by listing the branch root through the GitHub contents API (`/repos/LNReader/lnreader-plugins/contents?ref=plugins`) and picking the highest version folder; if that fails, fall back to a manual field. Support multiple repos.

**Loader.** One lazily created Web Worker per active plugin, terminated when idle. Fetch the plugin `url` via proxy, run it with `new Function('require','exports','module', code)`, read `module.exports.default ?? exports.default`. Calls are RPC with timeout and cancel (terminate and recreate the worker on timeout). If eval is blocked, show an error naming CSP as the cause. For plugins with `webStorageUtilized`, give the worker in-memory `localStorage` and `sessionStorage` shims.

**`require` shim:** `cheerio`, `htmlparser2`, `dayjs`, `urlencode`, `qs`, `@noble/ciphers`, `@libs/fetch` (`fetchApi`, `fetchFile`), `@libs/filterInputs` (`FilterTypes`), `@libs/novelStatus` (`NovelStatus`), `@libs/defaultCover`, `@libs/storage` (per-plugin key/value in Dexie). Any other module resolves to a stub that throws an error naming the module and plugin when used. `fetchApi(url, init)` returns a Response-like object (`ok, status, url, headers, text(), json(), arrayBuffer()`) via the proxy, honoring `headers`, `method`, `body`.

**Plugin interface** (treat every field and method beyond the four core ones as optional):
- Fields: `id, name, icon, site, version, filters, pluginSettings, imageRequestInit, webStorageUtilized, resolveUrl(path, isNovel)`.
- `popularNovels(pageNo, { showLatestNovels, filters })` and `searchNovels(term, pageNo)` return `{ name, path, cover }[]`.
- `parseNovel(path)` returns `{ path, name, cover, author, artist, genres, summary, status, rating, chapters: { name, path, releaseTime, chapterNumber, page }[], totalPages }`. `status` is a string; normalize unknown values to "Unknown". `chapterNumber` may be missing: derive it from the name when possible, else use list position. If `parsePage(novelPath, page)` exists, load chapter pages through it and merge in numeric page order.
- `parseChapter(path)` returns a string that is usually HTML but can be plain text. If it contains no tags, split on newlines into `<p>` elements.
- Filters: `{ label, type, value, options }` with types `Picker`, `TextInput`, `Checkbox`, `Switch`, `ExcludableCheckboxGroup`. Build the filter sheet generically; show an unknown type as a disabled row with a note, never crash.
- `pluginSettings` render as a per-plugin form; the plugin reads them via `@libs/storage`.
- Use `resolveUrl` for "open original page" and "copy link", falling back to `site + path`.
- Cover and chapter images load through `/api/image` with `imageRequestInit.headers` (Referer is common).

**Plugin manager UI:** Installed and Available tabs, language filter, search by name or id, install, update (version compare, Update all), uninstall, plugin settings, alphabetical order, pin favorites. Plugin-supplied `customJS` never runs unless the user enables it for that plugin after a warning; `customCSS` is allowed.

**Demo plugin.** A built-in `demo` plugin with a few fake novels and chapters from static data, so the whole app works with no network.

**Blocked sources.** On 403/503 or a challenge page, show "This source blocked the request" with an Open in browser button and a per-source Cookie and User-Agent field. Never fake success.

## Data model (Dexie, versioned migrations, never drop user data)

- `repos`; `plugins` (id, meta, code, enabled, settings); `pluginStore`
- `novels` (id, pluginId, path, unique pluginId+path; name, cover, author, artist, genres, summary, status, inLibrary, isLocal, addedAt, lastUpdatedAt, lastReadChapterId, customTitle, customCover, customSummary, totalPages). Local EPUB novels use `pluginId: "local"`.
- `chapters` (id, novelId, path, name, number, position, releaseTime, foundAt, read, readAt, progress 0-1, bookmarked, downloaded)
- `chapterContent` (chapterId, html), `images` (key, blob)
- `categories`, `novelCategories`, `history` (chapterId, novelId, readAt), `downloadQueue` (chapterId, state, attempts, error), `stats` (day, seconds, chapters), `settings`

Chapter HTML is never loaded by list queries.

## Screens

Collapsible left nav rail: Library, Updates, History, Browse, Downloads, Statistics, Settings. Command palette (`Ctrl+K`) for novels, sources, settings, actions.

**Library:** category tabs (add, rename, reorder, delete; remember last tab; default category or always ask on add); display modes (comfortable, compact, cover-only, list) with cover size slider; toggleable badges (unread, downloaded, source); sort (title, last read, last updated, date added, unread, chapter count) asc/desc; filters (downloaded, unread, started, completed); search; multi-select (click, shift, Ctrl) with batch download, mark read/unread, change category, remove; optional continue-reading button on cards; global update with category selection, smart-skip filters (completed, not started, has unread), parallel updates with concurrency limit and progress banner; EPUB import by button or drag-and-drop.

**Novel page:** cover, title, author, artist, status, genres, rating, expandable summary, source, open original, copy link; add/remove library, categories, local edit of title/cover/summary, refresh; primary button "Start" / "Continue chapter N" / first unread when no last read; virtualized chapter list with sort, filters (unread, downloaded, bookmarked), search by name or number, jump to chapter, per-row state, shift-click range select; actions: mark read/unread, mark all previous read, bookmark, download, delete download; download menu: next 1/5/10/N, all, unread, range; gap marker for missing chapter numbers.

**Browse:** source list; per source: Popular/Latest toggle, filter sheet, search, infinite scroll, "in library" badge, grid/list. Global search across installed sources in parallel with a concurrency limit, grouped per source, each group failing independently. Open by URL: paste a novel URL, match an installed plugin by `site`, strip the site to get the path, open it.

**Updates:** chapters by `foundAt` date, inline read and download. **History:** by day, resume, remove, clear. **Downloads:** live queue, per-task cancel, pause all, clear completed, storage per novel with delete. **Statistics:** reading time per day chart, chapters read, library size, most read, storage; time tracking pauses after a configurable inactivity timeout.

## Reader

Modes: **scroll** and **paged** (CSS columns). Position survives setting changes. Chapter HTML goes through DOMPurify, then relative URL resolution, then user transforms, then render inside a Shadow DOM root so site styles cannot leak.

Settings panel (`S`), live, each with a one-line description:
- Typography: font family (Literata, Merriweather, Source Serif 4, Inter, Atkinson Hyperlegible, Lexend, system serif, system sans, local font import), size, weight, line height, paragraph spacing, letter and word spacing, align (left/justify), hyphenation, first-line indent.
- Layout: max width in characters, side margins, vertical padding.
- Themes: light, dark, sepia, AMOLED, high contrast light/dark, custom colors; dim overlay; follow system.
- Behavior: auto-scroll with speed (`Space`), keep awake (Wake Lock), fullscreen (Fullscreen API), hide chrome while reading, toggle progress bar / title / clock / percent, click zones for paged mode (previous/next/toggle UI), mouse wheel and key scroll step, auto-mark read at a chosen percent, pre-fetch next chapter.
- P2: bionic reading with strength, reading ruler, in-chapter search that works with bionic on, text replace rules (plain or regex, global or per novel), user custom CSS/JS (JS off by default with a warning).

Navigation: prev/next, `[` `]`, searchable chapter drawer, jump to chapter, end-of-chapter card with Next and auto-advance. Progress saves debounced and restores exactly after restart.

**TTS** (Web Speech API): voice, rate, pitch, volume; play/pause/stop; skip paragraph; highlight and follow the current paragraph; auto-advance chapters; sleep timer and stop after N chapters; collapsible controls; Media Session keys. Chunk long paragraphs, skip dash-only dividers, handle voices that load late.

## Downloads

- Queue: concurrency default 2, cooldown between requests default 1000 ms (configurable), exponential backoff retry, per-task and global pause/cancel, persisted and resumed after restart.
- Download chapter images as blobs and rewrite `src`; downloaded chapters render fully offline.
- Settings: auto-download new library chapters, keep last N, delete after reading.
- EPUB 3 export (selected or downloaded chapters; cover, TOC, chapter numbers in titles, images) with JSZip, progress and cancel. EPUB import (container, OPF spine, nav/NCX, cover, images) into a local novel.

## Backup and diagnostics

JSON backup export/import (library, categories, chapter state, history, settings, plugin settings, repos; downloads optionally as ZIP). Restore merges by default; "replace" only on explicit choice. Storage viewer with clear image cache and clear downloads. Diagnostics: last 200 log entries (plugin errors, failed requests) with copy.

## Settings

General (date format, relative timestamps, confirmations), Appearance (theme, accent, UI scale 80-150%, density, reduced motion), Library, Reader defaults, Browse (default view, language filter), Downloads, Backup, Shortcuts, Advanced (proxy base URL, request timeout, default User-Agent, diagnostics).

## Accessibility (WCAG 2.2 AA)

- Full keyboard operation, visible focus ring everywhere, logical tab order, modals trap focus and return it on close.
- Landmarks, skip link, correct roles and labels on icon buttons, tabs, menus, dialogs, sliders, switches.
- `aria-live` for chapter change, download completion, errors, TTS state.
- Honor `prefers-reduced-motion`, `prefers-color-scheme`, `prefers-contrast`; reduced-motion toggle in settings.
- 4.5:1 contrast for text in every built-in theme; state never conveyed by color alone.
- Usable at 200% zoom without horizontal scroll; targets at least 32 px.
- Reader dyslexia options: Atkinson Hyperlegible, Lexend, wide-spacing preset, left align, reading ruler.
- Single-key shortcuts must be remappable and can be turned off (WCAG 2.1.4), and are ignored while typing in inputs. `?` opens the shortcut list.

## Default shortcuts

`Ctrl+K` palette, `?` help, `J/K` or arrows in lists, `Enter` open, `Esc` back/close, `S` reader settings, `F` fullscreen, `[` `]` chapter, `Space` auto-scroll, `B` bookmark, `T` TTS, `Ctrl+F` find in chapter (only inside the reader), `G` then `L/U/H/B/D` to jump to Library/Updates/History/Browse/Downloads.

## Quality rules

- Virtualize every long list. Lazy-load routes. Debounce progress writes. Cover placeholders with fixed aspect ratio.
- Target: a downloaded chapter opens in under 300 ms.
- Calm, content-first design: neutral surfaces, one user-changeable accent, reader chrome fades while reading and returns on mouse move or `Esc`. Every screen has empty, loading, and error states with a next action.
- No `any` without a one-line reason. Comments explain why. Never swallow errors: surface them in the UI and the diagnostics log. No site-specific scrapers in the app.
- Out of scope: accounts, cloud sync, AniList/MAL tracking, in-app translation, mobile layouts.

## File layout

```
server.ts
src/app  src/platform  src/db  src/plugins (manifest, loader, worker, require-shim, demo)
src/features/{library,novel,browse,updates,history,downloads,stats,reader,tts,settings,backup,epub}
src/components  src/lib (sanitize, bionic, replace-rules, epub, shortcuts)
```

## Acceptance (verify before finishing)

1. Starts with the demo plugin and a full library flow with zero network.
2. Repo add lists plugins; install stores code; the source appears in Browse.
3. Popular, Latest, search, filters, pagination work through the proxy for a real plugin.
4. Add to library, categorize, refresh, list and filter chapters.
5. Reader scroll and paged modes work; settings apply live; progress survives reload.
6. Chapters with images download, survive reload, open offline.
7. TTS reads, highlights, advances, stops on timer.
8. EPUB export opens in a standard reader; EPUB import is readable.
9. Backup export then import restores library and progress.
10. Keyboard-only use works; all controls have accessible names.
11. `npm run dev` starts everything; no console errors on a clean run.
12. Final message lists anything under "Not built".
