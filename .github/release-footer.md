## Verify your download

- Download `SHA256SUMS.txt` alongside the installer and verify its SHA-256 digest before running it.
- The Windows setup executable and Linux AppImage are the update-capable builds. macOS automatic updates require a signed app.
- Every asset attached to this release was built from this tag by the Release workflow. Platform builds must all pass before publication.

### Signing status

Artifacts are code-signed only when the repository's Windows and macOS signing secrets are configured. This workflow does not create certificates. If you configure signing, verify the final signatures: a green build alone does not prove that an artifact is signed or notarized.
