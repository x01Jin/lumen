# Lumen Desktop & Auto-Updates

This guide covers running Lumen as a desktop app, how in-app site verification works, and how releases and auto-updates are built.

## 1. Running locally

You need **Node.js 22.12+** and npm.

```bash
npm ci
npm run electron:dev
```

`npm run electron:dev` starts the local dev server on `http://127.0.0.1:3000`, builds `dist-electron/`, and launches the Electron desktop window.

### Packaging installers locally

Build each OS installer on that OS. Output goes to `./release/`:

```bash
npm run dist:win    # Windows Setup installer + Portable exe
npm run dist:mac    # macOS arm64 + x64 DMGs and updater ZIPs
npm run dist:linux  # Linux AppImage + deb
```

## 2. How in-app site verification works

In the desktop app, plugin fetches, proxied images (`lumen-media://`), and the verification browser window all share one persistent Chromium session (`persist:lumen-sources`):

1. Lumen only treats a response as a bot challenge when there is clear Cloudflare evidence (`cf-mitigated: challenge`, or a blocked status paired with a Cloudflare challenge page). Timeouts and origin errors such as HTTP 522 show up as normal server errors instead of popping up a browser window.
2. When a challenge is confirmed, Lumen runs a silent check first. If an interactive checkbox or login is needed, a focused in-app window opens so you can complete it.
3. Once cleared, Lumen retries the original request once using the same cookies and User-Agent. If the site still blocks it, Lumen enters a 5-minute cooldown for that domain so it never loops popups, and leaves the manual **Verify in App & Retry** button available.
4. You can set a custom Cookie or User-Agent under the blocked-source banner's advanced section, or wipe saved session cookies anytime from **Settings → Advanced & Diagnostics → Clear session cookies**.
5. `fetchViaWebview` supports LNReader's `waitForSelector`, `timeoutMs`, `settleMs`, and `userAgent` options. It runs hidden unless a real challenge appears, then returns the page HTML, title, final URL, and cookies.

Requests time out after 30 seconds by default (configurable up to 60 seconds under **Settings → Advanced & Diagnostics**), covering both response headers and body download.

### Plugin trust boundary

LNReader plugins are JavaScript files, not static config. Lumen runs each plugin inside a dedicated Web Worker separate from the reader DOM, Electron's main process, and the preload bridge. That keeps the UI responsive and lets hung workers be terminated, but a Web Worker is not a full security sandbox against malicious code. Only install plugins from authors you trust. If untrusted novel HTML or an EPUB can run code without an installed plugin, report it privately via [SECURITY.md](SECURITY.md).

## 3. Releases and automatic updates

Two GitHub Actions workflows handle builds and releases:

- **[.github/workflows/ci.yml](.github/workflows/ci.yml)**: Type-checks renderer and Electron code, runs unit tests, builds desktop bundles, and smoke-tests the Windows installer on every PR and push to `main`.
- **[.github/workflows/release.yml](.github/workflows/release.yml)**: Verifies the git tag matches `package.json`, builds and checks Windows, macOS, and Linux packages independently, generates `SHA256SUMS.txt` and build attestations, and publishes the GitHub Release only if all three platforms pass.

### How automatic updates work for users

1. Installed copies check GitHub Releases automatically about 12 seconds after startup, and on demand under **Settings → General → App Updates**.
2. Users can switch between the **Stable** (`latest`) and **Beta** (`beta`, for `X.Y.Z-beta.N` tags) update channels.
3. Clicking **Download update** fetches the verified update in the background with a live progress bar.
4. Clicking **Restart & update** calls `quitAndInstall(true, true)`—Lumen closes, applies the update silently in place without popping up setup wizards, and reopens automatically.
5. On the next launch, Lumen checks `electron-updater`'s pending cache directory and removes any leftover installer files for the current or older versions so old 120 MB installers do not pile up on disk.

Windows Setup and Linux AppImage support in-app updates. macOS automatic updates require a code-signed and notarized build.

### Cutting a release (maintainers)

1. Bump `"version"` in `package.json` and update `package-lock.json` (`npm install --package-lock-only`). Use `X.Y.Z` for Stable or `X.Y.Z-beta.N` for Beta.
2. Open a PR into `main`, wait for CI (`Verify` and `Windows package smoke`), and squash-merge.
3. Pull `main`, tag the exact version, and push the tag:
   ```bash
   git tag -a v1.1.2 -m "Lumen v1.1.2"
   git push origin v1.1.2
   ```
4. The Release workflow builds all three platforms, verifies embedded `resources/app-update.yml` and `latest*.yml` hashes, and publishes the release. If a runner hiccups on an unpublished tag, you can re-run the failed job or dispatch the workflow against that tag ref (`gh workflow run release.yml --ref v1.1.2`).

### Optional code signing

Signing is disabled unless these repository secrets are configured:

| Secret | Purpose |
| --- | --- |
| `WINDOWS_CSC_LINK`, `WINDOWS_CSC_KEY_PASSWORD` | Windows Authenticode certificate and password. |
| `MACOS_CSC_LINK`, `MACOS_CSC_KEY_PASSWORD` | macOS Developer ID Application certificate and password. |
| `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` | Apple notarization credentials for signed macOS builds. |

Always verify signatures on the final downloaded binaries before assuming a build is signed.
