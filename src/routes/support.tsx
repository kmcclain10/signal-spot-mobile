import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/support')({
  staticData: { sitemap: false },
  beforeLoad: () => { throw redirect({ to: '/contact', statusCode: 301 }); },
});
