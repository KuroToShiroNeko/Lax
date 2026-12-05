# Lax — Local-First Notes App

Lax is a pure-black, glassmorphic, local-first notes and Personal Knowledge Management (PKM) application built with React, TypeScript, Tailwind CSS, IndexedDB + `localStorage`, and packaged for **Android** via Capacitor.

---

## Download for Android

- **Direct APK Download (GitHub Releases):** [Download Lax.apk](https://github.com/KuroToShiroNeko/Lax/releases/latest/download/Lax.apk) *(built & published automatically by [`.github/workflows/android-apk.yml`](.github/workflows/android-apk.yml) on push to `main`)*
- **All Releases & CI Builds:** [GitHub Releases](https://github.com/KuroToShiroNeko/Lax/releases) · [Actions APK Artifacts](https://github.com/KuroToShiroNeko/Lax/actions/workflows/android-apk.yml)

---

## Key Capabilities

- **Local-First Storage & Conflict-Free Sync Readiness:**
  - Instantaneous in-memory reads backed by **IndexedDB** + `localStorage` fallback, local Blob attachment storage, monotonic **ULIDs**, revision vectors, soft-delete tombstones, and deterministic merge sync (`src/storage/syncMerge.ts`).
  - **AES-256-GCM Vault Encryption** & passphrase/PIN lock (`src/storage/crypto.ts`).
  - **Zero Vendor Lock-In:** 1-click export/import of standard **Markdown (`.md`) with YAML frontmatter** and `assets/` inside `.zip` archives (`src/markdown/zipWorkspace.ts`).
- **Frictionless Capture & Distraction-Free Hybrid Editor:**
  - Global **Quick Capture** (`Cmd/Ctrl + Shift + N`), 1-click **Daily Notes** (`YYYY-MM-DD`), drag-and-drop/paste for images & PDFs, HTML-to-Markdown paste sanitizer, and **Voice-to-Text** dictation.
  - **Live Hybrid Markdown Editor** (`src/editor/HybridMarkdownEditor.tsx`) with `/` slash menu, syntax-highlighted code blocks (copy + language selector), interactive editable tables, checklists, Info/Warning/Tip callouts, LaTeX math (`katex`), Undo/Redo, and **Focus Mode**.
- **Knowledge Graph, Search & Unified Tasks:**
  - Hierarchical folders + nested inline `#tags/subtags`, `[[Wikilinks]]` autocomplete, **Backlinks** & **Unlinked Mentions**, and interactive HTML5 Canvas **Knowledge Graph**.
  - **`Cmd/Ctrl + K` Command Palette**, sub-50ms fuzzy full-text search with operators (`tag:`, `is:task`, `is:open`, `updated:7d`, `in:`), local TF-IDF **Semantic Search**, and attachment text/OCR indexing.
  - **Unified Tasks View** rolling up `- [ ]` checkboxes across all notes with due dates (`@due(...)`), priorities (`!high`), and bi-directional sync.
- **Properties DB, BYOK AI & Craft:**
  - Typed YAML frontmatter properties (`Status`, `Date`, `Tags`, `URL`, `Checkbox`, `Select`) with sortable **Table** & **Kanban Board** views.
  - Opt-in BYOK / Local AI (**OpenAI**, **Anthropic**, **Grok**, **Gemini**, **Ollama / Local**, **Custom**) with strict clickable `[[Note Title]]` inline citations and in-editor Summarize / Extract Tasks / Suggest Links tools.
  - Dark / Light / System themes, font family & size controls, reading measure (`68ch` / Full), local **Version History** snapshots, and `?` shortcuts cheat sheet.

---

## Development & Verification

```bash
npm install
npm test
npm run typecheck
npm run build
```

## Building the Android APK Locally

Requires **JDK 21** and the **Android SDK**:

```bash
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
```

The compiled APK is output to `android/app/build/outputs/apk/debug/app-debug.apk`.
