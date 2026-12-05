# Lax

A pure-black, glassmorphic notes application built from the Superdesign **Lax** design (`383daebe-8db5-4f98-80b8-fc237579d5f0`), powered by a typed `localStorage` database and packaged for **Android** with Capacitor.

## Highlights

- **Zero Stock / Hardcoded Data:** Starts completely clean — your profile name, photo, folders, notes, podcast episodes, chat history, and activity log are created by you and stored in `localStorage` (`lax.db.v1`).
- **Typed LocalStorage Database (`src/db/laxDb.ts`):** Versioned repositories (`profileRepo`, `foldersRepo`, `notesRepo`, `podcastsRepo`, `chatRepo`, `notificationsRepo`) with full JSON export/import backup and database reset.
- **Android APK Support:** Built with Capacitor (`com.lax.notes`) for installation on Android phones, plus a GitHub Actions workflow (`.github/workflows/android-apk.yml`) that publishes downloadable APK builds.

## Development

```bash
npm install
npm run dev
```

## Testing & Production Build

```bash
npm test
npm run build
```

## Android APK Build

```bash
npm run cap:sync
cd android
./gradlew assembleDebug
```

The generated APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`.
