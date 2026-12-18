# Lumen

Lumen is a desktop light novel reader for Windows, macOS, and Linux. It imports EPUB files, opens novels through LNReader-format source plugins, and keeps the library on your machine. There is no Lumen account or sync service.

![Lumen library with two demo novels](docs/screenshot.png)

## Download

Get builds from [GitHub Releases](https://github.com/x01Jin/lumen/releases/latest).

| Platform | Files | Notes |
| --- | --- | --- |
| Windows x64 | `Lumen-Windows-*-Setup-x64.exe`, `Lumen-Windows-*-Portable-x64.exe` | Use Setup for a normal installation and automatic updates. |
| macOS arm64, x64 | `Lumen-macOS-*-arm64.dmg`, `Lumen-macOS-*-x64.dmg` and matching `.zip` files | Use the DMG to install. The ZIP is used by the updater. |
| Linux x64 | `Lumen-Linux-*-x86_64.AppImage`, `Lumen-Linux-*-amd64.deb` | The AppImage is the update-capable build. |

**v1.0.0 is deprecated and its downloads have been withdrawn.** Its Windows installer could not find the update metadata needed by the auto-updater. Install v1.0.1 or newer from the latest release. Current filenames include the operating system in every installer, archive, and package.

Builds are unsigned unless signing secrets are configured. Windows SmartScreen and macOS Gatekeeper may warn about unsigned builds. Unsigned macOS builds may not update automatically. Each release includes `SHA256SUMS.txt` and GitHub build attestations. See [Verifying a release](#verifying-a-release) and the platform guide at the top of each release's notes.

## Features

- Library status, categories, reading progress, history, and statistics.
- EPUB import and export, chapter and image downloads, and backup and restore.
- LNReader plugin repositories, source browsing, cross-source search, and plugin updates. See [DESKTOP.md](DESKTOP.md) for the plugin runtime and network boundaries.
- Reader themes, fonts, widths, text replacements, Bionic Reading, and text-to-speech.
- Stable and beta update channels under **Settings → General → App Updates**.

Lumen does not host or distribute novels. A plugin talks to the website it was written for; whether that site is reachable and what you may download there are separate questions. Report a plugin failure to its author when the site or plugin changed.

## Development

You need Node.js 22.12 or newer and npm. Dependencies are locked in `package-lock.json`.

```bash
npm ci
npm run electron:dev
```

`npm run dev` starts the renderer in a browser at `http://127.0.0.1:3000`. Use `electron:dev` when working on IPC, the updater, networking, or anything that depends on the Electron preload bridge.

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the renderer development server. |
| `npm run electron:dev` | Start Vite and launch Electron against it. |
| `npm run lint` | Type-check the renderer. |
| `npm run lint:electron` | Type-check the Electron main and preload code. |
| `npm test` | Run the unit tests. |
| `npm run build:desktop` | Build `dist/` and `dist-electron/`. |
| `npm run dist:win` | Build the Windows setup and portable executables. |
| `npm run dist:mac` | Build the macOS DMGs and ZIPs. |
| `npm run dist:linux` | Build the Linux AppImage and deb. |

Run a packaging command on its own operating system. Output goes to `release/`, which Git ignores. To check a finished package and its update manifest:

```bash
node scripts/verify-package.mjs --platform windows --output release
```

Replace `windows` with `macos` or `linux`. The check rejects missing artifacts, bad updater configuration, wrong versions, and manifest hashes that do not match the files. The desktop build and updater design are documented in [DESKTOP.md](DESKTOP.md).

## Verifying a release

Download the files and `SHA256SUMS.txt` into the same directory. For example, to check the v1.0.1 Windows installer:

```bash
sha256sum --check SHA256SUMS.txt
gh attestation verify Lumen-Windows-1.0.1-Setup-x64.exe --repo x01Jin/lumen
```

The attestation command works for every file listed in the release checksums. Attestations establish which GitHub Actions workflow built a file. They do not replace code signing, and unsigned builds will still trigger operating system warnings.

## CI and releases

[CI](.github/workflows/ci.yml) runs on pull requests and pushes to `main`. It installs from the lockfile, type-checks both codebases, runs the tests, builds the desktop bundles, and packages and verifies the Windows installers. [Release](.github/workflows/release.yml) runs only for `v*.*.*` tags that match the version in `package.json`. It builds Windows x64, macOS arm64 and x64, and Linux x64; the publish job runs only after all three builds pass. It writes checksums, attests the files, and creates the GitHub Release as a draft before publishing it.

`main` is protected by a ruleset: changes arrive through pull requests, required checks must pass against the current base, history stays linear, and squash is the only merge method. Release tags matching `v*.*.*` cannot be moved or deleted. The `release` environment accepts deployments only from tags matching that pattern.

Version `1.2.3` publishes to the stable channel. A version such as `1.2.3-beta.1` publishes as a prerelease and uses the beta update channel. Maintainer steps and the optional signing secrets are in [DESKTOP.md](DESKTOP.md).

## Contributing and security

Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. Use the issue forms for bugs, plugin compatibility reports, and feature requests. Participation is covered by the [Code of Conduct](CODE_OF_CONDUCT.md). Report vulnerabilities through the private link in [SECURITY.md](SECURITY.md), not in a public issue.

## License

[MIT](LICENSE), copyright Lumen contributors.
