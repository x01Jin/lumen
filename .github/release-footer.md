## Downloads

Match your operating system in the file list below:

| Operating system | Recommended file | Other files |
| --- | --- | --- |
| **Windows (x64)** | `Lumen-Windows-<version>-Setup-x64.exe` — installs Lumen and enables silent automatic updates | `Lumen-Windows-<version>-Portable-x64.exe` — runs without installing |
| **macOS (Apple Silicon)** | `Lumen-macOS-<version>-arm64.dmg` | `Lumen-macOS-<version>-arm64.zip` — updater archive |
| **macOS (Intel)** | `Lumen-macOS-<version>-x64.dmg` | `Lumen-macOS-<version>-x64.zip` — updater archive |
| **Linux (x64)** | `Lumen-Linux-<version>-x86_64.AppImage` — supports automatic updates | `Lumen-Linux-<version>-amd64.deb` — Debian/Ubuntu package |

You can ignore `latest*.yml` and `.blockmap` files—the in-app updater uses them automatically.

## Verifying your download

Download `SHA256SUMS.txt` into the same folder as your installer to check its SHA-256 hash, or verify its GitHub build attestation with `gh attestation verify` (see the [README](https://github.com/x01Jin/lumen#verifying-a-download)).

Builds are unsigned unless signing certificates are configured, so Windows SmartScreen or macOS Gatekeeper may warn on first launch, and unsigned macOS builds cannot self-update. All three platform builds must pass before a release is published.
