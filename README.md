<div align="center">
  <img src="build/icon.png" alt="Lumen app icon" width="128" height="128" />
  <h1>Lumen</h1>
  <p>A local-first desktop light novel reader with LNReader plugin support.</p>
  <p>
    <a href="https://github.com/x01Jin/lumen/actions/workflows/ci.yml"><img src="https://github.com/x01Jin/lumen/actions/workflows/ci.yml/badge.svg" alt="CI status" /></a>
    <a href="https://github.com/x01Jin/lumen/actions/workflows/release.yml"><img src="https://github.com/x01Jin/lumen/actions/workflows/release.yml/badge.svg" alt="Release workflow status" /></a>
    <a href="https://github.com/x01Jin/lumen/releases/latest"><img src="https://img.shields.io/github/v/release/x01Jin/lumen" alt="Latest release" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/github/license/x01Jin/lumen" alt="MIT license" /></a>
  </p>
</div>

Lumen is an Electron and React desktop app for organizing and reading light novels. It runs as a local web app during development and as an installable desktop application. The renderer is bundled with Vite; the Electron main and preload processes are bundled with esbuild.

![Lumen library view with the dark interface and two offline demo novels](docs/screenshot.png)

## Features

- **Local library** with reading progress, history, categories, statistics, and library updates.
- **LNReader plugin support** for adding plugin repositories, installing and updating plugins, browsing source catalogs, and searching across sources.
- **Source recovery tools** that keep plugin requests, media, and verification in one persistent Electron session. Confirmed Cloudflare challenges can be handled in-app with a bounded retry flow; cookie and User-Agent overrides remain available.
- **Reading controls** including multiple themes, custom fonts, reader widths, text replacement rules, Bionic Reading, Text-to-Speech, and a Code Editor theme.
- **Offline reading and portability** with chapter and image downloads, EPUB import and export, plus full backup and restore.
- **GitHub Releases updates** with Stable and Beta channels available under **Settings → General → App Updates**.

## Install

Desktop builds are distributed through [GitHub Releases](https://github.com/x01Jin/lumen/releases/latest). The release workflow produces:

| Platform | Artifacts | Notes |
| --- | --- | --- |
| Windows x64 | NSIS setup, portable executable | The setup executable is the update-capable build. |
| macOS arm64 and x64 | DMG and ZIP | Automatic updates require a signed app. Unsigned local builds may need to be opened explicitly. |
| Linux x64 | AppImage and deb | The AppImage is the update-capable build. |

Release builds are unsigned until signing credentials are configured in the repository. Windows SmartScreen and macOS Gatekeeper can warn about unsigned downloads. SHA-256 checksums are attached to every release.

## Development

Prerequisites: Node.js 22.12 or newer and npm 10 or newer. The repository uses the committed `package-lock.json`.

```bash
npm ci
npm run dev
```

The development server listens on `http://127.0.0.1:3000`. The main development commands are:

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run the local web app with HMR. |
| `npm run electron:dev` | Run the Vite server and launch Electron against it. |
| `npm run lint` | Type-check the renderer with TypeScript. |
| `npm run lint:electron` | Type-check Electron main, preload, and shared modules. |
| `npm test` | Run unit tests with the Node test runner through `tsx`. |
| `npm run build:desktop` | Build the renderer and Electron bundles. |
| `npm run dist:win` | Build Windows setup and portable executables. |
| `npm run dist:mac` | Build macOS DMG and ZIP artifacts. |
| `npm run dist:linux` | Build Linux AppImage and deb artifacts. |

Packaging writes to `release/`. Run the platform-specific command on its matching operating system. The package smoke check validates the expected files, the GitHub update configuration embedded in the app, and the update manifest hash:

```bash
node scripts/verify-package.mjs --platform windows --output release
```

Use `macos` or `linux` for those packages.

## CI and releases

- **CI** runs on pushes to `main` and pull requests. It installs from the lockfile, type-checks the renderer and Electron code, runs the unit tests, builds the desktop bundles, and builds and verifies the Windows installers on a Windows runner.
- **Release** runs on semantic version tags. It checks that the tag exactly matches `v` plus the version in `package.json`, then builds and verifies each platform independently. Only after all platform builds pass does the publish job create SHA-256 checksums and publish the GitHub Release.
- **Stable and Beta:** versions such as `1.1.0` publish the `latest` update channel as a normal release. Versions such as `1.2.0-beta.1` publish the `beta` channel as a GitHub prerelease. The in-app channel selector maps Stable to normal releases and Beta to prereleases.

To publish:

1. Update `version` in `package.json` and the lockfile root, merge the change to `main`, and wait for CI to pass.
2. Create and push the matching tag:

   ```bash
   git tag -a v1.1.0 -m "Lumen v1.1.0"
   git push origin v1.1.0
   ```

3. Watch the **Release Desktop Installers** workflow. A failed build does not publish a release; rerun the workflow after fixing it.

The workflow rejects tags that do not match the app version, and it only accepts `X.Y.Z` stable versions or `X.Y.Z-beta.N` prereleases. The release job uses the `release` environment, which is restricted to version tags.

### Optional code signing

Add these repository secrets to sign releases:

| Secret | Used for |
| --- | --- |
| `WINDOWS_CSC_LINK` | Base64-encoded `.pfx` or path/URL for the Windows Authenticode certificate. |
| `WINDOWS_CSC_KEY_PASSWORD` | Password for the Windows certificate. |
| `MACOS_CSC_LINK` | Base64-encoded `.p12` or path/URL for the macOS Developer ID Application certificate. |
| `MACOS_CSC_KEY_PASSWORD` | Password for the macOS certificate. |
| `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` | Optional Apple notarization credentials when signing macOS builds. |

Without these secrets, the workflow still builds and checks unsigned artifacts. Do not describe an unsigned build as signed or notarized. See [DESKTOP.md](DESKTOP.md) for desktop architecture, source verification, and updater details.

## Project layout

```text
electron/            Electron main, preload, network, source verification, updater
src/app/             App shell and navigation
src/db/              Dexie database and default settings
src/features/        Library, reader, browse, downloads, EPUB, backup, stats, TTS, updates
src/lib/             Tested shared logic for parsing, safety, upgrades, and rendering
src/platform/        Renderer-to-Electron bridge
build/               Desktop icons
scripts/             Release validation and checksum helpers
.github/workflows/   CI and release automation
```

## Contributing and security

Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md); do not open a public issue with exploit details.

Lumen does not host or distribute novel content. Plugins, source availability, and requests to third-party sites remain the responsibility of the user and plugin authors. Only use sources you are authorized to access.

## License

[MIT](LICENSE) © Lumen contributors.
