# Lumen Desktop (Electron) & Auto-Updates Guide

Lumen runs as both a local web app (`npm run dev`) and an installable Electron desktop application for Windows, macOS, and Linux with built-in in-app source verification and GitHub Releases auto-updates.

## 1. Local Setup on Your PC

Requirements: **Node.js 22.12+** and npm.

```bash
npm install
```

### Run Electron in Development Mode

Starts the local dev server on `http://127.0.0.1:3000`, builds the Electron main/preload bundles, and opens the native Lumen desktop window:

```bash
npm run electron:dev
```

### Build Local Installers

```bash
# Windows (NSIS installer + portable exe)
npm run dist:win

# macOS (DMG + ZIP for auto-updates)
npm run dist:mac

# Linux (AppImage + deb)
npm run dist:linux

# Current OS
npm run dist
```

Installers are written to `./release/`.

## 2. How In-App Source Verification Works

In the Electron desktop app, all plugin requests, cover/chapter images (`lumen-media://`), and the built-in verification window share one persistent Chromium session (`persist:lumen-sources`):

1. Lumen recognizes a challenge only from Cloudflare evidence (`cf-mitigated: challenge`, or a restricted status with a Cloudflare challenge document). A timeout or an origin error such as HTTP 522 is shown as an upstream failure instead of opening verification.
2. For a confirmed challenge, Lumen automatically starts a silent check in the shared session. If an interactive Turnstile checkbox or sign-in page is needed, a focused in-app window opens automatically.
3. After clearance, the original request is retried once with the same session and User-Agent. If the challenge persists, verification enters a five-minute cooldown for that origin and the manual **Verify in App & Retry** panel remains available, so Lumen never opens verification in a loop.
4. Manual Cookie and User-Agent overrides remain available under the blocked-source panel's advanced section. You can reset saved verification cookies and cache anytime from **Settings → Advanced & Diagnostics → Clear session cookies**.
5. `fetchViaWebview` supports LNReader's `waitForSelector`, `timeoutMs`, `settleMs`, and `userAgent` options. It starts in a hidden window, reveals that window only for a confirmed challenge, and returns the page HTML, title, final URL, and session cookies.

The default request timeout is 30 seconds and can be raised to 60 seconds under **Settings → Advanced & Diagnostics**. The deadline covers both receiving response headers and reading the response body.

### Third-party plugin execution

LNReader plugins are executable JavaScript, not declarative configuration. Lumen evaluates a plugin in a dedicated Web Worker, separate from the reader page's DOM and from Electron's main process and preload bridge. That gives each source a separate message loop and lets a failed or stalled worker be terminated, but it is not a security sandbox against hostile code. A plugin can use browser APIs available to its origin, including network requests and storage. Install plugins only from authors you trust, and treat an update to a plugin as new executable code. A way for remote novel HTML, an EPUB, or another untrusted document to execute code without an installed plugin is a vulnerability; report it privately using [SECURITY.md](SECURITY.md).

## 3. Automated CI/CD Releases & Auto-Updates

This repository includes two GitHub Actions workflows:

- **`.github/workflows/ci.yml`**: Runs TypeScript checks (web + Electron), unit tests, and desktop builds on Ubuntu, then builds and verifies the Windows installers on Windows for every push to `main` and pull request.
- **`.github/workflows/release.yml`**: Validates the tag against `package.json`, builds and verifies Windows, macOS, and Linux packages independently, and publishes the checked artifacts and SHA-256 checksums only after every platform succeeds.

### Publishing a New Release

1. Bump the `"version"` in `package.json` and refresh the lockfile root with `npm install --package-lock-only` (for example `1.0.1`, or `1.1.0-beta.1` for the Beta channel).
2. Merge the version bump to `main` and wait for CI.
3. Tag the exact version and push the tag:
   ```bash
   git tag -a v1.0.1 -m "Lumen v1.0.1"
   git push origin v1.0.1
   ```
4. GitHub Actions builds the installers, verifies the expected files and embedded GitHub update settings, creates checksums, and publishes the GitHub Release. Stable versions use the `latest` channel; `X.Y.Z-beta.N` versions are GitHub prereleases on the `beta` channel.
5. Installed copies of Lumen check GitHub Releases on launch (and on demand under **Settings → General → App Updates**), letting users switch between **Stable** and **Beta** channels, download updates in the background, and restart to install. The Windows setup executable and Linux AppImage are the update-capable builds; macOS automatic updates require a signed app.

`electron-builder.yml` contains an explicit GitHub publish block for `x01Jin/lumen`. The release workflow builds with `--publish never`, so electron-builder still embeds `resources/app-update.yml` and emits the channel manifest, but uploads are controlled by the final publish job using the workflow's scoped `GITHUB_TOKEN`.

Every candidate release must pass the package verification on Windows, macOS, and Linux before publication. The verification checks the embedded `app-update.yml` and confirms that each `latest*.yml` manifest points to an uploaded artifact with a matching hash. The updater also falls back to the explicit public GitHub feed when an older installation is missing its metadata. The v1.0.0 Windows installer shipped without that metadata and is deprecated; users must install v1.0.1 or newer once. Installed copies after that can use the in-app updater.

### Code signing

Code signing is optional in the workflow and is enabled by repository secrets. Without certificates the workflow publishes unsigned artifacts with a clear notice; the operating system may warn when they are opened.

| Secret | Purpose |
| --- | --- |
| `WINDOWS_CSC_LINK`, `WINDOWS_CSC_KEY_PASSWORD` | Windows Authenticode certificate and password. |
| `MACOS_CSC_LINK`, `MACOS_CSC_KEY_PASSWORD` | macOS Developer ID Application certificate and password. |
| `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` | Apple notarization credentials for signed macOS builds. |

Configure the certificate and notarization secrets together before treating a release as signed. Verify the signature status on the downloaded artifacts yourself; a successful workflow does not prove signing if the secrets are absent.
