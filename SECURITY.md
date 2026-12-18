# Security

## Supported versions

Fixes are made on `main` and included in a later release. Only the latest published version is supported. Check [Releases](https://github.com/x01Jin/lumen/releases/latest) before reporting an issue that may already be fixed.

## Reporting a vulnerability

Use GitHub's private [vulnerability report](https://github.com/x01Jin/lumen/security/advisories/new) form. It is visible to the reporter and repository maintainers, not the public. Do not open a public issue with exploit details.

Include the affected Lumen version or release file, operating system, impact, and the smallest reproduction you can provide. If a third-party plugin is involved, say whether the problem is in the plugin's code or in how Lumen contains it. Replace any real cookies, tokens, or personal data with dummy values. This is a volunteer project, so there is no response-time guarantee; disclosure can be coordinated in the advisory.

The advisory form is also the private channel for [Code of Conduct](CODE_OF_CONDUCT.md) concerns. Start those titles with `Conduct report:`.

## What is in scope

Reports about Lumen's Electron process separation, preload bridge and IPC checks, navigation and permission handling, source request restrictions, plugin isolation, EPUB and HTML rendering, backup import, and update installation are in scope.

A bug that exists only in a source plugin or on a website belongs to that maintainer too. Report it there as well when it affects other LNReader clients. If the plugin can escape its intended boundary in Lumen, report that part here privately.

## Released files

CI builds release files from the pushed tag; pull requests cannot publish a release. The publish job runs only after the Windows, macOS, and Linux jobs pass, writes `SHA256SUMS.txt`, and creates GitHub build attestations for the files.

The v1.0.0 artifacts are unsigned and not notarized. SmartScreen and Gatekeeper warnings are expected. Verify a download before running it:

```bash
sha256sum --check SHA256SUMS.txt
gh attestation verify Lumen-Setup-1.0.0-x64.exe --repo x01Jin/lumen
```

These checks establish file integrity and the building workflow. They do not establish code signing or replace reading the source.
