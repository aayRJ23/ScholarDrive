/**
 * Public OAuth configuration read from `.env` (gitignored!) so zero Client ID
 * input boxes ever appear inside the ScholarDrive UI.
 *
 * Create `E:\ScholarDrive\.env` with:
 *   EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=your-client-id.apps.googleusercontent.com
 *   EXPO_PUBLIC_GOOGLE_REDIRECT_URI=https://auth.expo.io/@aayushraj23/scholardrive
 */
export const GOOGLE_OAUTH_CONFIG = {
  webClientId: (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '').trim(),
  redirectUri: (
    process.env.EXPO_PUBLIC_GOOGLE_REDIRECT_URI ||
    'https://auth.expo.io/@aayushraj23/scholardrive'
  ).trim(),
};
