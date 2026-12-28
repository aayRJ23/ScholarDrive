# Building an Installable `.ipa` (iPhone 17 / iPad) & `.apk` (Android)

ScholarDrive is **100% EAS-Build-Ready** (`eas.json` configured, `expo-doctor` 20/20 clean, strict TypeScript 0 errors).

## Important Reality Check (Apple Signing Rule)
- **Windows PC cannot run Xcode**, so cloud macOS (**Expo EAS Build**) is used.
- **Physical iPhone `.ipa` signing** requires an **Apple Developer Program membership ($99/year)** for Ad-Hoc / TestFlight / App Store distribution.
- For **₹0 testing right now**, **Expo Go** (`npx expo start --lan`) or **sideloading from a Mac with Xcode** works free.

---

## Option 1 — Official Signed `.ipa` (From Windows via Cloud Mac)
*(Requires paid Apple Developer account — $99/yr)*

```powershell
cd E:\ScholarDrive
npm install -g eas-cli
eas login
eas init
eas build --platform ios --profile preview
```
- EAS builds the signed `.ipa` in the cloud (no Mac needed!), gives you a **QR install link** for your iPhone 17 & iPad, and runs at full **120Hz Hermes AOT release speed**!
- Also add your `.env` value to EAS Secrets so Google Sign-In works in the release `.ipa`:
```powershell
eas secret:create --scope project --name EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID --value "YOUR_CLIENT_ID.apps.googleusercontent.com"
eas secret:create --scope project --name EXPO_PUBLIC_GOOGLE_REDIRECT_URI --value "https://auth.expo.io/@aayushraj23/scholardrive"
```

### App Store / TestFlight Publish
```powershell
eas build --platform ios --profile production
eas submit --platform ios
```

---

## Option 2 — ₹0 Free Standalone Install on iPhone 17 (If You Have Access to a Mac)
1. Clone `https://github.com/aayRJ23/ScholarDrive` on the Mac.
2. Run:
   ```bash
   npm install
   npx expo prebuild --platform ios
   open ios/ScholarDrive.xcworkspace
   ```
3. In Xcode → **Signing & Capabilities** → select your **free Personal Apple ID Team** → connect iPhone 17 via USB → click **Run (▶)**!
   *(Free Apple ID builds expire every 7 days — just re-run in 10 seconds.)*

---

## Option 3 — ₹0 Free Installable Android `.apk` (From Windows, No Paid Account Needed!)
```powershell
cd E:\ScholarDrive
npm install -g eas-cli
eas login
eas init
eas build --platform android --profile preview
```
EAS gives you a direct `.apk` download link — zero cost!

---

## Pre-Release Note About Google OAuth in Standalone Builds
In a standalone `.ipa`, also create an **iOS OAuth Client ID** on Google Cloud Console using Bundle ID **`com.scholardrive.app`** for native app-switch sign-in without any proxy!
