import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/privacy-policy')({
  staticData: { sitemap: false },
  beforeLoad: () => { throw redirect({ to: '/privacy', statusCode: 301 }); },
});
