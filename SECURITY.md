# Security policy

## Supported versions

Security fixes are prepared for the latest published release and the `main` branch. Users should update to the latest release available under [GitHub Releases](https://github.com/x01Jin/lumen/releases).

## Report a vulnerability privately

Use GitHub's private [Report a vulnerability](https://github.com/x01Jin/lumen/security/advisories/new) form. This opens a Security Advisory visible only to you and the maintainers. Please include:

- the affected version, commit, or artifact name;
- the platform and steps to reproduce;
- the impact and any proof-of-concept details needed to verify it;
- whether the issue is in Lumen itself or in a third-party plugin.

Do not publish exploit details, credentials, session cookies, or private user data in a public issue. Maintainers will acknowledge the report, investigate, and coordinate disclosure through the advisory when a fix is available.

## Scope and trust boundaries

Lumen loads third-party LNReader plugins and fetches content from third-party origins. Reports about Lumen's isolation, navigation, IPC validation, SSRF protections, backup handling, and update path are in scope. A vulnerability that exists only in an independently distributed plugin or source website should be reported to that maintainer as well; Lumen can still make defensive changes where its boundary is affected.

Release artifacts are built by GitHub Actions from tagged commits. Code signing and updater integrity checks do not replace inspecting the source and verifying the checksum attached to a release.
