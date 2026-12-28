export const PUBLIC_SITE = 'https://thesignalspot.com';
export const SUPPORT_EMAIL = 'support@thesignalspot.com';
export const X_HANDLE = '@signalspotalert';
export const X_URL = 'https://x.com/signalspotalert';
export const TIKTOK_HANDLE = '@signalspot4';
export const TIKTOK_URL = 'https://www.tiktok.com/@signalspot4';
export const PUBLIC_DESCRIPTION = 'Rule-based options alerts on liquid US markets, with optional published-rule automation in an account you connect. Educational information, not personalized investment advice.';
// Authoritative editorial dates: update only when each page's substantive content changes.
export const PUBLIC_UPDATED: Record<string, string> = {
  '/': '2026-11-21',
  '/automation': '2026-11-21',
  '/strategies': '2026-11-20', '/terms': '2026-11-21',
  '/privacy': '2026-11-21', '/risk': '2026-11-21', '/contact': '2026-11-20',
};
export function publicHead(title: string, description: string, path: string) {
  const url = `${PUBLIC_SITE}${path}`;
  return { meta: [{ title: `${title} | The Signal Spot` }, { name: 'description', content: description },
    { property: 'og:title', content: `${title} | The Signal Spot` }, { property: 'og:description', content: description },
    { property: 'og:type', content: 'website' }, { property: 'og:url', content: url },
    { name: 'twitter:card', content: 'summary_large_image' }, { name: 'twitter:url', content: url }],
    links: [{ rel: 'canonical', href: url }] };
}