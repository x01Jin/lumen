# Accessibility

Reading should be comfortable for everyone, whether you use a keyboard, a screen reader, larger text, or dyslexia-friendly fonts. We treat accessibility bugs as real bugs, not polish.

## What Lumen includes today

- **Keyboard navigation**: Every main screen, dialog, and reader action works from the keyboard. Press `?` anywhere to see shortcuts, `Ctrl+K` to jump between screens and novels, and `C` in the reader to toggle Code Editor mode. Shortcuts can be remapped under **Settings → Shortcuts**.
- **Readable fonts and presets**: Lumen bundles Atkinson Hyperlegible, Lexend, Inter, Plus Jakarta Sans, Literata, Merriweather, Source Serif 4, and JetBrains Mono. In the reader settings drawer, the **Easy Focus** preset turns on a dyslexia-friendly setup in one click.
- **Visual comfort**: Light, dark, and system themes; a **High contrast** toggle; adjustable interface spacing (`Compact`, `Normal`, `Comfortable`); and support for reduced motion.
- **Reader controls**: Adjustable font size, line height, paragraph spacing, column width, margins, reading progress bar scrubbing (click or arrow keys), Bionic Reading, and built-in text-to-speech (Read Aloud).
- **Screen-reader hygiene**: Reader and library actions announce status updates via live regions. In the Code Editor theme, decorative code scaffolding is marked `aria-hidden` so screen readers, text selection, search, and Read Aloud read the actual story instead of syntax boilerplate.

## Supported environments

Lumen is built for Windows, macOS, and Linux desktops using Chromium/Electron. Keyboard navigation and system screen readers (NVDA, Narrator, VoiceOver, Orca) are the primary targets we aim to keep working.

## Known limitations

- **Third-party content**: EPUB files and web novel chapters come from outside sources and sometimes have broken heading order, inline styles, or images without alt text. Lumen strips unsafe markup, but it cannot invent descriptions for missing image alt text.
- **Source verification pages**: When a novel website asks for a Cloudflare check or sign-in, Lumen opens that site in a separate browser window. That page is controlled by the website or Cloudflare, not Lumen.
- **Cross-platform screen-reader testing**: Most day-to-day testing happens on Windows. If something reads awkwardly or traps focus on macOS or Linux, please tell us.

## Reporting an accessibility barrier

Open an [issue](https://github.com/x01Jin/lumen/issues/new/choose) and describe:

1. Which screen or action caused the problem.
2. What you expected to happen and what happened instead.
3. Your operating system, Lumen version, and any assistive tool you used (keyboard only, NVDA, VoiceOver, zoom level, high contrast, etc.).

Accessibility reports get the same priority as crash and data-loss bugs.
