# Lax Design System

Derived from Superdesign project `215c8b03-2ac4-4e4a-ae95-c49f8bed0ce6`, draft `383daebe-8db5-4f98-80b8-fc237579d5f0` (v6, "Rename to Lax").

## Brand & Product
- **Name:** Lax
- **Platform:** Android (Capacitor) & Mobile-first Web App
- **Aesthetic:** Pure black minimal glassmorphism with warm coral-orange and soft lavender pill accents.

## Color Tokens
- **Canvas Background:** `#000000`
- **Primary Text:** `#FFFFFF`
- **Muted Text:** `zinc-400` (`#a1a1aa`), `zinc-500` (`#71717a`)
- **Glass Folder:** `rgba(255, 255, 255, 0.05)` with `backdrop-filter: blur(20px)` and `1px solid rgba(255, 255, 255, 0.08)`
- **Glass Pill / Note Card:** `rgba(255, 255, 255, 0.08)` with `backdrop-filter: blur(10px)` and `1px solid rgba(255, 255, 255, 0.1)`
- **Hero AI Card:** Gradient `from-white/10 to-transparent`, border `rgba(255, 255, 255, 0.05)`, soft top radial glow `rgba(255, 255, 255, 0.05)` with `blur(50px)`, radius `40px`
- **Floating Bottom Dock:** `rgba(26, 26, 26, 0.8)` with `backdrop-blur-2xl`, `rounded-full`, border `rgba(255, 255, 255, 0.05)`
- **Accent Orange Pill:** `linear-gradient(135deg, #FF8C69 0%, #FF6B4A 100%)`
- **Accent Purple Pill:** `linear-gradient(135deg, #A78BFA 0%, #C4B5FD 100%)`
- **Secondary Nav Pills:** `#FFFFFF` background with `#000000` icons

## Typography
- **Font Family:** `Plus Jakarta Sans` (weights `400`, `500`, `600`, `700`)
- **Rendering:** `-webkit-font-smoothing: antialiased`

## Rules
- No stock/hardcoded sample data or simulated device status bars.
- All user identity, folders, notes, podcasts, chat logs, and notifications are backed by `src/db/laxDb.ts` (`localStorage`).
