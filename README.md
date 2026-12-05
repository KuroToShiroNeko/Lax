# Lax — Minimal Dark Notes App

Lax is a pure-black, glassmorphic notes application backed by a typed **`localStorage` database** with **zero stock or hardcoded data**, and packaged for **Android** via Capacitor.

---

## Download for Android

- **Direct APK Download (GitHub Releases):** [Download Lax.apk](https://github.com/KuroToShiroNeko/Lax/releases/latest/download/Lax.apk) *(published automatically by [`.github/workflows/android-apk.yml`](.github/workflows/android-apk.yml) on push to `main`)*
- **All Releases & CI Builds:** [GitHub Releases](https://github.com/KuroToShiroNeko/Lax/releases) · [Actions APK Artifacts](https://github.com/KuroToShiroNeko/Lax/actions/workflows/android-apk.yml)

> To install on your Android phone, download `Lax.apk`, open it from your Downloads folder, and allow **"Install unknown apps"** for your browser or file manager if prompted.

---

## Features

- **Zero Stock / Hardcoded Data:** Fresh installs start completely blank — your name, profile photo, folders, notes, podcast episodes, chat history, and activity log are created by you and persisted locally.
- **Typed `localStorage` Database (`src/db/laxDb.ts`):**
  - Versioned schema (`lax.db.v1`) with repositories: `profileRepo`, `foldersRepo`, `notesRepo`, `podcastsRepo`, `chatRepo`, and `notificationsRepo`
  - Live cross-tab sync, corrupt-JSON recovery, and `QuotaExceededError` guarding
  - One-tap **Export JSON**, **Import JSON**, and **Reset Database** in Settings
- **Pure-Black Glassmorphic UI:**
  - `Plus Jakarta Sans` typography bundled offline (`@fontsource/plus-jakarta-sans`)
  - Time-aware greeting (`Good morning` / `Good afternoon` / `Good evening`)
  - Floating 5-pill bottom dock (`Home`, `Chat`, `Lax AI`, `Notes`, `Library Explorer`)
- **Multi-Provider Lax AI Studio & Notes Chat:**
  - Supports **OpenAI** (`gpt-5.2`, `gpt-5.1`, `gpt-5`, `gpt-5-mini`, `gpt-4.1`), **xAI Grok** (`grok-4.7`, `grok-4.6`, `grok-4.3`, `grok-4.20-reasoning`), **Google Gemini** (`gemini-4-hydrogen`, `gemini-4-argon`, `gemini-4-neon`, `gemini-4-carbon`, `gemini-3.8-flash`), or any custom OpenAI-compatible endpoint
  - Live model discovery directly from your configured provider's API
  - All API keys stay strictly in your device's `localStorage`
- **Create Podcast:** Compile saved notes into a spoken script and listen using native speech synthesis (`window.speechSynthesis`).

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, `lucide-react`
- **Mobile / Android:** Capacitor 7 (`@capacitor/core`, `@capacitor/android`, `@capacitor/status-bar`, app ID `com.lax.notes`)
- **Testing:** Vitest + React Testing Library + jsdom

---

## Project Structure

```text
├── .github/workflows/android-apk.yml   # CI workflow building & publishing Lax.apk
├── android/                            # Native Capacitor Android project
├── src/
│   ├── components/                     # Layout shell, Home cards, Modals
│   ├── context/LaxDbContext.tsx        # Reactive React wrapper around laxDb
│   ├── db/                             # Schema, localStorage engine, unit tests
│   ├── services/aiService.ts           # OpenAI / Grok / Gemini & local note compilers
│   ├── styles/index.css                # Pure black theme & glassmorphism utilities
│   ├── types/lax.ts                    # TypeScript interfaces
│   ├── utils/                          # Image resizing, greeting & date helpers
│   └── views/                          # Home, Notes, Folders, AI, Podcast, Explorer
├── capacitor.config.ts
├── package.json
└── vite.config.ts
```

---

## Local Development & Verification

```bash
# Install dependencies
npm install

# Run unit & UI tests
npm test

# Typecheck
npm run typecheck

# Start local dev server
npm run dev

# Build production bundle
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

The compiled APK is generated at `android/app/build/outputs/apk/debug/app-debug.apk`.
