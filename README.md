# Lumen

Lumen is a desktop light novel reader for Windows, macOS, and Linux. Import your own EPUB files or add LNReader-compatible source plugins to read online and offline. Everything stays on your computer—no account, no cloud sync, no tracking.

![Lumen library showing Continue Reading and saved novels](docs/screenshot.png)

## Stealth Code Editor Reader

Reading on a shared monitor or in an open workspace? Press **`C`** inside any chapter (or pick **Code Editor** in reader settings) to switch into a VS Code-styled workspace. At a glance it looks like TypeScript source code—complete with file explorer tabs, syntax coloring, a live minimap, and collapsed image previews—while staying comfortable to read when you focus on the text.

![Lumen Stealth Code Editor reader view](docs/screenshot-code-reader.png)

## Download and install

Grab the latest build from [GitHub Releases](https://github.com/x01Jin/lumen/releases/latest):

| Operating system | Download this file | Notes |
| --- | --- | --- |
| **Windows** | `Lumen-Windows-<version>-Setup-x64.exe` | Standard installer with automatic updates. Need a no-install copy? Use `Lumen-Windows-<version>-Portable-x64.exe`. |
| **macOS (Apple Silicon)** | `Lumen-macOS-<version>-arm64.dmg` | For M1/M2/M3/M4 Macs. Ignore the `.zip` file—the updater uses it internally. |
| **macOS (Intel)** | `Lumen-macOS-<version>-x64.dmg` | For older Intel Macs. |
| **Linux (x64)** | `Lumen-Linux-<version>-x86_64.AppImage` | Supports automatic updates. Prefer a system package? Use `Lumen-Linux-<version>-amd64.deb`. |

**Updating**: On Windows (Setup) and Linux (AppImage), Lumen checks for new versions on launch. Click **Download update**, then **Restart & update**—Lumen closes, updates itself silently, cleans up leftover installer files, and reopens ready to read.

> **Note on OS warnings**: Releases are unsigned unless signing certificates are configured, so Windows SmartScreen or macOS Gatekeeper may show a warning on first run, and unsigned macOS builds cannot self-update. Every release includes `SHA256SUMS.txt` and GitHub build attestations so you can check file integrity before opening it.
>
> **v1.0.0 is deprecated** because its Windows installer was missing update metadata. Install the latest version once and future updates will work inside the app.

## What you can do with Lumen

- **Organize your library**: Track reading status, custom categories, bookmarks, history, streaks, and reading stats. Drag and drop `.epub` files straight onto the Library to import them.
- **Read comfortably**: Pick from 1-click presets (**Book Classic**, **Night Comfort**, **Easy Focus** for dyslexia-friendly reading, and **Stealth Code**), adjust fonts, line height, column width, margins, text replacements, Bionic Reading, auto-scroll, and Read Aloud (text-to-speech).
- **Use LNReader sources**: Connect plugin repositories under **Browse**, search across sources, download chapters and images for offline reading, and export or back up your library anytime.
- **Built for accessibility**: Full keyboard shortcuts (`?` to view, `Ctrl+K` quick jump), high-contrast mode, adjustable interface spacing, and screen-reader support. See [ACCESSIBILITY.md](ACCESSIBILITY.md) for details.

Lumen does not host novels or run any content servers. Source plugins talk directly to third-party websites; if a site changes its layout or goes down, report it to that plugin's maintainer.

## Verifying a download

Download your installer and `SHA256SUMS.txt` into the same folder, then run:

```bash
sha256sum --check SHA256SUMS.txt
gh attestation verify Lumen-Windows-1.1.2-Setup-x64.exe --repo x01Jin/lumen
```

Replace the filename with whichever build you downloaded. This confirms the file was built by GitHub Actions from the exact release tag and has not been modified.

## Building from source

Requires **Node.js 22.12+** and npm.

```bash
npm ci
npm run electron:dev
```

`npm run dev` starts just the web interface at `http://127.0.0.1:3000`. Use `npm run electron:dev` when testing desktop features like the updater, IPC, or in-app source verification.

| Script | Purpose |
| --- | --- |
| `npm run dev` | Run the web renderer locally. |
| `npm run electron:dev` | Run the full Electron desktop app in dev mode. |
| `npm run lint` | Type-check the renderer (`src/`). |
| `npm run lint:electron` | Type-check the Electron main and preload code (`electron/`). |
| `npm test` | Run unit tests. |
| `npm run build:desktop` | Build `dist/` and `dist-electron/`. |
| `npm run dist:win` / `dist:mac` / `dist:linux` | Package installers for that OS into `release/`. |
| `npm run clean` | Remove local `dist/`, `dist-electron/`, and `release/` folders. |

To check a local package and its update manifest before releasing:

```bash
node scripts/verify-package.mjs --platform windows --output release
```

See [DESKTOP.md](DESKTOP.md) for the desktop architecture, in-app source verification flow, and release steps.

## CI and releases

- [CI](.github/workflows/ci.yml) runs on pull requests and pushes to `main`: installs from the lockfile, type-checks both codebases, runs unit tests, builds the desktop bundles, and builds + verifies the Windows package.
- [Release](.github/workflows/release.yml) runs on `v*.*.*` tags matching `package.json`. It builds Windows, macOS, and Linux in parallel, verifies every installer and updater manifest, generates `SHA256SUMS.txt` and build attestations, and publishes the GitHub Release only after all three platforms succeed.
- `main` requires pull requests, passing checks, and linear history (squash merge). Release tags (`v*.*.*`) are locked against edits or deletion.

## Contributing, accessibility, and security

- Bug reports and pull requests: read [CONTRIBUTING.md](CONTRIBUTING.md).
- Accessibility barriers: read [ACCESSIBILITY.md](ACCESSIBILITY.md).
- Community expectations: read [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
- Security vulnerabilities: report privately through [SECURITY.md](SECURITY.md), never in a public issue.

## License

[MIT](LICENSE)
