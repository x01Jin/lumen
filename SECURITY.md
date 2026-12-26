# Security

## Supported versions

Fixes land on `main` and ship in the next release. Only the latest published version is supported—check [GitHub Releases](https://github.com/x01Jin/lumen/releases/latest) first to make sure the issue is not already fixed.

## Reporting a vulnerability

Report security issues privately using GitHub's [security advisory form](https://github.com/x01Jin/lumen/security/advisories/new). Only you and the maintainers can see it. Please do not post exploit details in a public issue.

Include:
- Your Lumen version and operating system
- What happens and what the impact is
- The smallest set of steps to reproduce it
- If a third-party plugin is involved, whether the bug is inside the plugin or in Lumen itself

Strip any real cookies, tokens, or personal reading data before sharing logs. Lumen is a volunteer project with no fixed SLA, and we coordinate disclosure directly inside the advisory.

You can also use the same private form for [Code of Conduct](CODE_OF_CONDUCT.md) reports—start the title with `Conduct report:`.

## What is in scope

- Electron process isolation, preload bridge, and IPC checks
- External navigation and permission handling
- Network safety checks (SSRF / private-IP blocking and request timeouts)
- Plugin worker isolation
- EPUB import and chapter HTML sanitization
- Backup import and auto-updater installation

If a bug lives solely in a third-party source plugin or on an external website, please report it to that plugin's maintainer too. If a plugin can break out of Lumen's intended boundary, report that here privately.

## Checking downloaded releases

Releases are built directly from locked git tags by GitHub Actions; pull requests cannot publish releases. Every release includes `SHA256SUMS.txt` and GitHub build attestations.

Unless code signing secrets are configured, installers are unsigned and OS security prompts (SmartScreen / Gatekeeper) are expected. Before running a download, you can verify its hash and build provenance:

```bash
sha256sum --check SHA256SUMS.txt
gh attestation verify Lumen-Windows-1.1.2-Setup-x64.exe --repo x01Jin/lumen
```

These checks confirm the file came unmodified from Lumen's release workflow, though they do not replace OS code signing.
