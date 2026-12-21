import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/terms-of-service')({
  staticData: { sitemap: false },
  beforeLoad: () => { throw redirect({ to: '/terms', statusCode: 301 }); },
});
