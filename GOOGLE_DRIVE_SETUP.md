# Google Drive Sync Setup (₹0 Forever — 5 Minutes)

ScholarDrive uses **Bring Your Own Google Drive (BYOD)** with the least-privilege **`drive.file`** scope.
Your data stays in `MyDrive/ScholarDrive/` — **no MongoDB, no backend server, no monthly cost.**

## Step 1: Create a Free Google Cloud Project
1. Open [Google Cloud Console](https://console.cloud.google.com/).
2. Click **Select a project → New Project** → name it `ScholarDrive` → **Create**.

## Step 2: Enable Google Drive API
1. Go to **APIs & Services → Library**.
2. Search **Google Drive API** → click **Enable**.

## Step 3: Configure OAuth Consent Screen
1. Go to **APIs & Services → OAuth consent screen**.
2. Choose **External** → fill App Name (`ScholarDrive`), your email → Save.
3. Under **Scopes**, add:
   - `openid`
   - `email`
   - `profile`
   - `https://www.googleapis.com/auth/drive.file` *(only sees files created by this app!)*
4. Under **Test users**, add your own Gmail address (required while in Testing mode).

## Step 4: Create OAuth Client ID (Free)
1. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**.
2. For **Expo Go testing on iPhone / iPad**, select **Web application**:
   - Name: `ScholarDrive Expo Go`
   - Copy the **Redirect URI** shown inside the app under **Drive / Settings** tab (e.g. `scholardrive://`) and add it to **Authorized redirect URIs** (also add `https://auth.expo.io/@your-expo-username/scholardrive` if using Expo Auth Proxy).
3. For standalone iOS builds later, also create an **iOS** client ID using bundle ID `com.scholardrive.app`.

## Step 5: Connect Inside ScholarDrive
1. Open **ScholarDrive** on your iPhone 17 / iPad.
2. Go to the **Drive** (Settings) tab.
3. Paste your Client ID → tap **Connect Google Drive** → sign in with Google.
4. ScholarDrive automatically creates:
   ```text
   MyDrive/ScholarDrive/
     ├── db_sync.json                 (all courses, timetable, reminders, notes, calendar)
     ├── db_sync_conflict_*.json      (automatic safety backups on multi-device conflicts)
     ├── Courses/                     (attachments / PDFs)
     ├── VoiceMemos/                  (recordings)
     └── Vault_Encrypted/             (AES-256 encrypted sensitive docs)
   ```

> **Note:** ScholarDrive works 100% offline **without** connecting Google Drive. Once connected, offline edits automatically queue and sync whenever internet returns!
