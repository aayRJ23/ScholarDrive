import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';

WebBrowser.maybeCompleteAuthSession();

export const DEFAULT_EXPO_PROXY_REDIRECT = 'https://auth.expo.io/@aayushraj23/scholardrive';

export interface GoogleOAuthResult {
  ok: boolean;
  cancelled?: boolean;
  accessToken?: string;
  expiresIn?: number;
  error?: string;
}

function safeDecode(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function parseParamsFromUrl(url: string): Record<string, string> {
  const params: Record<string, string> = {};
  const parts = url.split(/[?#]/).slice(1);
  for (const part of parts) {
    if (!part) continue;
    for (const pair of part.split('&')) {
      if (!pair) continue;
      const eq = pair.indexOf('=');
      if (eq === -1) continue;
      const k = safeDecode(pair.slice(0, eq));
      const v = safeDecode(pair.slice(eq + 1).replace(/\+/g, ' '));
      params[k] = v;
    }
  }
  return params;
}

/**
 * Starts Google OAuth 2.0 via the official Expo AuthSession proxy `/start` handshake.
 *
 * Why this matters in Expo Go:
 * Calling Google directly with `redirect_uri=https://auth.expo.io/...` skips the `/start`
 * cookie step, causing "Something went wrong trying to finish signing in."
 * Passing both `authUrl` and `returnUrl` to `/start` lets auth.expo.io bounce the token
 * cleanly back into ScholarDrive on iPhone / iPad!
 */
export async function launchGoogleOAuth({
  clientId,
  scopes,
  proxyRedirectUri = DEFAULT_EXPO_PROXY_REDIRECT,
  loginHint,
}: {
  clientId: string;
  scopes: string[];
  proxyRedirectUri?: string;
  loginHint?: string; // When set, skips redundant Google account chooser list!
}): Promise<GoogleOAuthResult> {
  const cleanClientId = clientId.trim();
  const cleanProxy = proxyRedirectUri.trim().replace(/\/+$/, '');

  if (!cleanClientId) {
    return { ok: false, error: 'Google Web Client ID is missing.' };
  }

  try {
    // Deep-link back into the running Expo Go instance (or standalone app)
    const returnUrl = AuthSession.makeRedirectUri({ scheme: 'scholardrive' });
    const state = `sd_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

    const promptParam = loginHint
      ? `&login_hint=${encodeURIComponent(loginHint)}`
      : `&prompt=select_account`;

    const googleAuthUrl =
      `https://accounts.google.com/o/oauth2/v2/auth` +
      `?client_id=${encodeURIComponent(cleanClientId)}` +
      `&redirect_uri=${encodeURIComponent(cleanProxy)}` +
      `&response_type=token` +
      `&scope=${encodeURIComponent(scopes.join(' '))}` +
      `&include_granted_scopes=true` +
      promptParam +
      `&state=${encodeURIComponent(state)}`;

    const isExpoProxy = cleanProxy.startsWith('https://auth.expo.io/');
    const launchUrl = isExpoProxy
      ? `${cleanProxy}/start?authUrl=${encodeURIComponent(googleAuthUrl)}&returnUrl=${encodeURIComponent(returnUrl)}`
      : googleAuthUrl;

    const expectedReturn = isExpoProxy ? returnUrl : cleanProxy;
    const result = await WebBrowser.openAuthSessionAsync(launchUrl, expectedReturn);

    if (result.type === 'cancel' || result.type === 'dismiss') {
      return { ok: false, cancelled: true };
    }

    if (result.type !== 'success' || !result.url) {
      return { ok: false, error: 'Sign-in did not complete. Please try again.' };
    }

    const params = parseParamsFromUrl(result.url);
    if (params.error) {
      return {
        ok: false,
        error: params.error_description || params.error,
      };
    }

    if (!params.access_token) {
      return {
        ok: false,
        error: 'No access token returned by Google. Double-check Redirect URI & Test Users.',
      };
    }

    if (params.state && params.state !== state) {
      return { ok: false, error: 'OAuth state mismatch. Please retry sign-in.' };
    }

    return {
      ok: true,
      accessToken: params.access_token,
      expiresIn: params.expires_in ? parseInt(params.expires_in, 10) : 3600,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to open Google sign-in.',
    };
  }
}
