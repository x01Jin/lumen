# Contributing to Lumen

Thanks for helping improve Lumen. Bug reports, plugin compatibility findings, documentation fixes, and focused pull requests are welcome.

## Before you start

- Search [existing issues](https://github.com/x01Jin/lumen/issues) before opening a new one.
- Do not include API keys, cookies, session exports, or private reading data in issues, screenshots, logs, or commits.
- Report security problems privately through [SECURITY.md](SECURITY.md).

## Development setup

Use Node.js 22.12 or newer and npm.

```bash
npm ci
npm run lint
npm run lint:electron
npm test
npm run build:desktop
```

Keep changes focused. If you change shared logic, add or update a test under `src/lib/*.test.ts`. If you change packaging, Electron entry points, or release automation, update `scripts/verify-package.mjs` or the relevant workflow so the check still proves the new behavior.

For UI changes, include a short description of what you verified in both the renderer and, when affected, the packaged Electron app. Do not install a locally built setup executable over your working installation to test it; exercise the unpacked application or an isolated user-data directory instead.

## Pull requests

1. Branch from `main` and make a focused change.
2. Run the checks above and any packaging check affected by your change.
3. Open a pull request using a clear title and explain the user-visible effect and how you tested it.
4. Keep generated output (`dist/`, `dist-electron/`, `release*/`) out of commits. The ignore rules cover these directories.

The CI workflow must pass before merging. Maintainers may ask for changes or additional platform coverage, especially for changes to Electron, networking, or packaging.

## Commit and release hygiene

- Do not commit credentials, certificates, private keys, signing profiles, or personal data.
- Do not edit generated installers or update manifests by hand.
- Releases are made from version tags by the release workflow. Maintainers handle versioning and publishing.

By contributing, you agree that your contributions are licensed under the project's [MIT License](LICENSE).
