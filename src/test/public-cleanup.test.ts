import { describe, expect, it } from 'vitest';
import { getRouter } from '@/router';
import { Route as Welcome } from '@/routes/welcome';
import { Route as Pricing } from '@/routes/pricing';
import { Route as About } from '@/routes/about';
import { Route as PrivacyPolicy } from '@/routes/privacy-policy';
import { Route as TermsOfService } from '@/routes/terms-of-service';
import { Route as Support } from '@/routes/support';
import { sitemapStaticPaths } from '@/lib/sitemap';
import { Route as Root } from '@/routes/__root';
import { SHARE_IMAGE } from '@/lib/social-head';
import { X_HANDLE } from '@/lib/public-content';

describe('Signed-out and not-found social metadata', () => {
  it.each([
    ['member route', [
      { routeId: '__root__', pathname: '/dashboard' },
      { routeId: '/_authenticated', pathname: '/dashboard' },
      { routeId: '/_authenticated/dashboard', pathname: '/dashboard' },
    ]],
    ['404 page', [{ routeId: '__root__', pathname: '/missing' }]],
  ] as const)('uses the branded share image on a %s', async (_name, matches) => {
    const head = Root.options.head;
    if (!head) throw new Error('Missing root head');
    const result = await Reflect.apply(head, undefined, [{ matches: [...matches] }]);
    expect(result.meta).toEqual(expect.arrayContaining([
      { property: 'og:image', content: SHARE_IMAGE },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:site', content: X_HANDLE },
    ]));
  });

  it('leaves public leaf share images to their normalized route heads', async () => {
    const head = Root.options.head;
    if (!head) throw new Error('Missing root head');
    const result = await Reflect.apply(head, undefined, [{ matches: [
      { routeId: '__root__', pathname: '/' },
      { routeId: '/', pathname: '/' },
    ] }]);
    expect(result.meta).not.toContainEqual({ property: 'og:image', content: SHARE_IMAGE });
    expect(result.meta).not.toContainEqual({ name: 'twitter:site', content: X_HANDLE });
  });
});

describe('Public legacy URLs', () => {
  it.each([
    ['welcome', Welcome, undefined],
    ['pricing', Pricing, 'pricing'],
    ['about', About, undefined],
  ] as const)('permanently redirects %s to the homepage', (_name, route, hash) => {
    getRouter();
    const beforeLoad = route.options.beforeLoad;
    if (!beforeLoad) throw new Error('Missing redirect');
    try {
      Reflect.apply(beforeLoad, undefined, [{}]);
      throw new Error('Expected a redirect');
    } catch (error) {
      expect(error).toMatchObject({ options: { to: '/', statusCode: 301, ...(hash ? { hash } : {}) } });
    }
  });

  it.each([
    ['privacy-policy', PrivacyPolicy, '/privacy'],
    ['terms-of-service', TermsOfService, '/terms'],
    ['support', Support, '/contact'],
  ] as const)('permanently redirects the %s alias', (_name, route, to) => {
    getRouter();
    const beforeLoad = route.options.beforeLoad;
    if (!beforeLoad) throw new Error('Missing redirect');
    try {
      Reflect.apply(beforeLoad, undefined, [{}]);
      throw new Error('Expected a redirect');
    } catch (error) {
      expect(error).toMatchObject({ options: { to, statusCode: 301 } });
    }
  });

  it('includes only canonical public pages in the sitemap', () => {
    const paths = sitemapStaticPaths(getRouter());
    expect(paths).toContain('/');
    expect(paths).not.toContain('/welcome');
    expect(paths).not.toContain('/pricing');
    expect(paths).not.toContain('/about');
    expect(paths).not.toContain('/privacy-policy');
    expect(paths).not.toContain('/terms-of-service');
    expect(paths).not.toContain('/support');
  });
});