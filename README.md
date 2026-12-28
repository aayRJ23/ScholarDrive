# ScholarDrive — Offline-First Academic & Personal OS (iOS / iPadOS)

**ScholarDrive** is a privacy-first, **zero-backend**, cross-platform React Native (**Expo SDK 58 + TypeScript**) app designed for students & researchers.
All data lives **locally first** (works seamlessly offline!) and optionally syncs to **your own Google Drive** (**Bring Your Own Drive** with least-privilege `drive.file` scope — zero server cost, zero developer access).

## Highlights
- **Clean Auth & Privacy-First BYOD Flow:** Minimal `Continue with Google` / `Continue as Guest` sign-in screen (zero input clutter). Inside Settings, Google-signed-in users link **their own** Google Drive OAuth Client ID (`drive.file` scope) — Drive linking is hidden in Guest Mode! Always-available **Log Out** for both Guest & Google accounts.
- **120fps Expandable Bottom Tab Dock:** Google-Maps-inspired flush bottom bar with **1:1 finger tracking** (`useNativeDriver: true`), rubber-band physics, detent haptics, bigger `24px` icons, and strictly 1-row collapsed state. Dragging UP reveals **2 additional 5-column rows** right underneath (`Alerts`, `Notes`, `Voice`, `Search`, `Quick +`, `Drive`, `ID Vault`, `Theme`, `Backup`, `Log Out`).
- **Branded Startup & Motion:** Custom AI-generated glassmorphic app icon (`1024×1024`), animated splash loader with pulsing glow ring, `UITabBarController`-style cached tab switching (0ms), interactive iOS swipe-to-dismiss keyboards, and Apple-grade haptics.
- **Smart "Today" Dashboard (Daily Mentor Guide):** Live greeting, active class detection (`LIVE`), 1-tap attendance (`P` / `A` / `C`), TA Biometric / daily routine checklist, pending HW, exam countdowns, and context-aware mentor nudges.
- **Subjects & Timetable:** Course/TA duty profiles, weekly slots, daily study targets, and a **75% attendance predictor** (*how many you can skip / must attend*).
- **Live Calendar & Holidays:** Monthly calendar showing classes, exams, quizzes, deadlines, holidays, and custom academic events with **bulk JSON import** (`data/seed_academic.json` + validator).
- **Focus Timer + Custom Alarm Sounds:** Background-safe timestamp-based timer with **4 bundled synthesized WAV tones** (`Calm Chime`, `Zen Bell`, `Urgent Alert`, `Soft Ping`) + session history.
- **Reminders & Daily Routines:** Daily/weekday/weekly/one-time alerts (e.g., TA Biometric Punch-In/Out, exams, HW) via `expo-notifications`.
- **Notes, Voice Recorder & AES-256 Encrypted Vault:** PDF/photo attachments + Share-Out, lecture voice recorder (`expo-audio`) with **live timestamp bookmarks**, and client-side **AES-256-CBC** Vault backed by iOS Keychain (`expo-secure-store`) + **Face ID / Biometrics / PIN**.
- **Instant Global Search & Auto-Context Quick Capture:** Millisecond offline search across every module + `+` quick capture that auto-tags the currently running class from your timetable.
- **Adaptive iPhone & iPad Layout:** Flush expandable dock on iPhone; left navigation rail + multi-column grids on iPad (≥ 768px).

## Quick Start (Windows + iPhone 17 / iPad via Expo Go)
1. Copy `.env.example` → `.env` and add your Google OAuth Web Client ID:
   ```env
   EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=your-client-id.apps.googleusercontent.com
   EXPO_PUBLIC_GOOGLE_REDIRECT_URI=https://auth.expo.io/@your-expo-username/scholardrive
   ```
2. Start Expo Metro:
   ```powershell
   cd E:\ScholarDrive
   npx expo start --lan --clear
   ```
3. Open **Expo Go** (same free Expo account logged in on PC & iPhone) and connect to `exp://<your-ip>:8081`.

## Building an Installable `.ipa` (iOS) or `.apk` (Android)
See [`BUILD_IPA_GUIDE.md`](./BUILD_IPA_GUIDE.md) for complete EAS Build & Xcode instructions.

## Feeding an Academic Calendar / Holiday List
Validate any JSON following `data/seed_academic.json`, then paste it inside **Calendar → Import JSON**:
```powershell
node scripts/validate-seed.js data/seed_academic.json
```

## Google Drive OAuth Setup
See [`GOOGLE_DRIVE_SETUP.md`](./GOOGLE_DRIVE_SETUP.md) for the 5-minute ₹0 setup.
