# Contributing

Bug reports, source compatibility reports, documentation fixes, and pull requests are welcome. Search [existing issues](https://github.com/x01Jin/lumen/issues) first. For a vulnerability, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

Participation is covered by the [Code of Conduct](CODE_OF_CONDUCT.md). Report conduct concerns privately as described there.

## Set up

Use Node.js 22.12 or newer and npm. Install the exact dependency tree from the lockfile, then run the checks:

```bash
npm ci
npm run lint
npm run lint:electron
npm test
npm run build:desktop
```

`npm run electron:dev` launches the desktop shell against the development server. `npm run dev` alone only starts the browser renderer; it does not exercise IPC or Electron networking.

## Make a change

Branch from `main` and keep each pull request to one change. Follow the surrounding TypeScript and React style; there is no separate formatter command. Avoid adding a dependency when the existing stack already covers the job.

Add or update a test in `src/lib/*.test.ts` when changing shared parsing, network safety, reading, backup, or EPUB logic. For a reader or library change, state what you clicked through and on which platform. Screenshots help for visual changes. Do not post an unredacted backup, cookies, API keys, or private reading history.

Packaging and updater changes affect more than compilation. On the matching operating system, run the relevant `npm run dist:*` command and `node scripts/verify-package.mjs --platform <windows|macos|linux> --output release`. Test the unpacked app with a separate user-data directory instead of installing over your day-to-day copy. Release tagging and signing belong to maintainers; see [DESKTOP.md](DESKTOP.md).

## Pull requests and merges

Fill in the pull request template with the commands you ran, manual checks, and any platform you could not test. Do not mark a check as passing if it was not run.

`main` uses a ruleset, not direct pushes. A pull request must be up to date with `main` and pass both `Verify` and `Windows package smoke`. History is linear and only squash merging is enabled. The repository uses Dependabot for dependency update proposals; review its lockfile changes like any other contribution.

Generated output such as `dist/`, `dist-electron/`, and `release*/` stays out of commits. Never commit certificates, signing profiles, tokens, private keys, or user data.

By submitting a contribution you agree to license it under the repository's [MIT License](LICENSE).
