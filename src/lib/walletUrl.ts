// Resolves the base URL for the standalone Customer Wallet website.
// Uses CUSTOMER_WALLET_URL (via server config) when deployed on a separate domain
// (for example, https://wallet.mnprojects.in), or cleanly falls back to the current
// app origin so generated QR codes work immediately when scanned by a phone camera.

export function getWalletBaseUrl(configuredUrl?: string | null): string {
  const cleaned = (configuredUrl ?? '').trim().replace(/\/+$/, '');
  if (cleaned && /^https?:\/\//i.test(cleaned)) {
    return cleaned;
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return '';
}

export function buildJoinWalletUrl(businessQrToken: string, configuredUrl?: string | null): string {
  const base = getWalletBaseUrl(configuredUrl);
  return `${base}/join/${encodeURIComponent(businessQrToken)}`;
}

export function buildDirectCardWalletUrl(cardQrToken: string, configuredUrl?: string | null): string {
  const base = getWalletBaseUrl(configuredUrl);
  return `${base}/wallet/${encodeURIComponent(cardQrToken)}`;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function parseStandaloneWalletRoute(
  pathname: string,
  search: string,
): { mode: 'join' | 'wallet'; token: string } | null {
  const cleanPath = pathname.replace(/\/+$/, '');

  if (cleanPath.startsWith('/join/')) {
    const token = safeDecode(cleanPath.slice('/join/'.length).trim());
    if (token) return { mode: 'join', token };
  }
  if (cleanPath.startsWith('/wallet/')) {
    const token = safeDecode(cleanPath.slice('/wallet/'.length).trim());
    if (token) return { mode: 'wallet', token };
  }
  if (cleanPath.startsWith('/w/')) {
    const token = safeDecode(cleanPath.slice('/w/'.length).trim());
    if (token) return { mode: 'join', token };
  }

  const params = new URLSearchParams(search);
  const enroll = params.get('enroll');
  if (enroll) return { mode: 'join', token: enroll };
  const wallet = params.get('wallet');
  if (wallet) return { mode: 'wallet', token: wallet };

  return null;
}
