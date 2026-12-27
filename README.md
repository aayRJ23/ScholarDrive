# ScholarDrive — Offline-First Academic & Personal OS (iPhone + iPad)

**ScholarDrive** is a privacy-first, **zero-backend**, cross-platform React Native (**Expo SDK 58 + TypeScript**) app built for students & researchers.
All data lives **locally first** (works seamlessly offline when campus/hostel Wi-Fi drops) and optionally syncs to **your own Google Drive** (**BYOD — Bring Your Own Drive** with least-privilege `drive.file` scope).

## Highlights
- **Smart "Today" Dashboard (Daily Mentor Guide):** Live greeting, current/next class, 1-tap attendance (`P` / `A` / `C`), TA biometric / daily routine checklist, pending HW, exam countdowns, and context-aware mentor nudges.
- **Subjects & Timetable:** Create generalized profiles for any course or TA duty with color tags, credits, weekly slots, daily study targets, and a **75% attendance calculator** (*how many you can skip / must attend*).
- **Live Calendar & Holidays:** Interactive monthly calendar showing regular classes, exams, quizzes, deadlines, holidays, and custom academic events. Includes **bulk JSON import** (`data/seed_academic.json`).
- **Focus Timer + Custom Alarm Sounds:** Background-safe timestamp-based timer (Pomodoro / Deep Focus / Break / Subject Study) with **4 bundled synthesized WAV tones** (`Calm Chime`, `Zen Bell`, `Urgent Alert`, `Soft Ping`) + session history.
- **Reminders & Daily Routines:** Recurring daily/weekday/weekly/one-time alerts (e.g., TA Biometric Punch-In/Out, exam prep, spaced revision) backed by `expo-notifications`.
- **Notes, Attachments & Voice Recorder:** Notes with PDF/image attachments + Share-Out (`expo-sharing`), plus a **lecture voice recorder** (`expo-audio`) with **live timestamp bookmarks**.
- **AES-256 Encrypted Personal Vault:** Store Aadhaar, PAN, student IDs, bank details, or marksheets encrypted client-side (`crypto-js` AES-256-CBC + random IV via `expo-crypto` + device key in iOS Keychain via `expo-secure-store`) behind **Face ID / Biometrics or PIN**.
- **Instant Global Search:** Sub-millisecond offline search across subjects, homework, notes, reminders, calendar events, holidays, voice memos/bookmarks, and vault labels.
- **Adaptive iPhone & iPad Layout:** Thumb-friendly bottom tab bar on iPhone; clean left navigation rail + multi-column grids on iPad (≥ 768px).
- **Offline-First & Conflict-Safe Sync:** Real-time `NetInfo` status banner, shadow backup recovery against corruption, automatic sync queue on reconnect, timestamp-based multi-device merge + Drive conflict snapshot backups.

## Quick Start on Windows + iPhone 17 / iPad (₹0)
```powershell
cd E:\ScholarDrive
npx expo start
```
1. Install **Expo Go** (free) on your **iPhone 17** and/or **iPad**.
2. Connect your phone/iPad and PC to the same Wi-Fi (or pass `--tunnel`).
3. Scan the QR code from the terminal — ScholarDrive launches natively right away!

## Feeding an Academic Calendar / Holiday List Anytime
Edit `data/seed_academic.json` (or drop any institute's JSON following the same schema), validate it, and paste it inside **Calendar → Import JSON**:
```powershell
node scripts/validate-seed.js data/seed_academic.json
```

## Google Drive Sync Setup
See [`GOOGLE_DRIVE_SETUP.md`](./GOOGLE_DRIVE_SETUP.md) for the 5-minute ₹0 Google Cloud OAuth setup.

## Resume-Ready Bullet Points
- *Engineered an offline-first, zero-backend iOS/iPadOS academic OS (React Native, Expo SDK 58, TypeScript, Zustand) using a Bring-Your-Own-Google-Drive (`drive.file`) sync engine with deterministic timestamp merge and automated conflict backups.*
- *Implemented client-side AES-256-CBC encryption backed by iOS Keychain (`expo-secure-store`) and Face ID/Biometrics for storing sensitive student IDs before cloud sync.*
- *Built a live academic calendar with JSON bulk ingestion, 75% attendance predictor, background-safe focus timer with custom alarm audio, lecture voice recorder with timestamped bookmarks, and sub-millisecond global offline search.*
