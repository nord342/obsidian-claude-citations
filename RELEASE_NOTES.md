# 1.0.0 — Initial release

Ask questions about your Obsidian vault and get back answers with verified citations to the exact notes and passages that support each claim, powered by Anthropic's Citations API.

## What's in this release

- Sidebar chat view (left-ribbon icon or command palette).
- BM25 retrieval over all markdown files in the vault, with include/exclude folder filters.
- Paragraph-level chunking sent to Claude as a `custom content` document with `citations.enabled: true`, so citations land on a specific paragraph rather than a whole file.
- Inline citation pills that click through to the source note at the cited line.
- Prompt caching on the largest document block so follow-up questions in the same session are cheaper and faster.
- Three models exposed in settings: Opus 4.7, Sonnet 4.6 (default), and Haiku 4.5.

## Install (manual)

Download `main.js`, `manifest.json`, and `styles.css` and drop them in `<your-vault>/.obsidian/plugins/claude-vault-citations/`. Enable in Settings → Community plugins. Paste your Anthropic API key in the plugin settings.

## Requires

- Obsidian 1.4.0+
- An Anthropic API key from https://console.anthropic.com
