# Lax — Minimal Dark Notes App

Lax is a pure-black, glassmorphic notes application designed on [Superdesign](https://superdesign.dev/teams/ff370325-16eb-4027-8391-27688d1b7f3e/projects/215c8b03-2ac4-4e4a-ae95-c49f8bed0ce6), backed by a typed **`localStorage` database** with **zero stock or hardcoded data**, and packaged for **Android** via Capacitor.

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
- **Lax AI Studio & Notes Chat:** Connect any OpenAI-compatible API endpoint + key in Settings (stored only in local storage) or combine selected notes locally into structured outlines.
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
├── .superdesign/                       # Design system & Superdesign resume metadata
├── android/                            # Native Capacitor Android project
├── src/
│   ├── components/                     # Layout shell, Home cards, Modals
│   ├── context/LaxDbContext.tsx        # Reactive React wrapper around laxDb
│   ├── db/                             # Schema, localStorage engine, unit tests
│   ├── services/aiService.ts           # User-configured AI & local note/podcast compilers
│   ├── styles/index.css                # Pure black theme & glassmorphism utilities
│   ├── types/lax.ts                    # TypeScript interfaces
│   ├── utils/time.ts                   # Live greeting & date formatting helpers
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
