import { createFileRoute } from '@tanstack/react-router';
import { trackMarketingVisit } from '@/server/marketing';
import { accountFailure } from '@/lib/accounts';

export const Route = createFileRoute('/r/$slug')({
  server: { handlers: {
    GET: async ({ request, params }) => {
      try { return await trackMarketingVisit(request, params.slug); }
      catch (error) {
        const response = accountFailure(error);
        response.headers.set('Referrer-Policy', 'no-referrer');
        response.headers.set('X-Robots-Tag', 'noindex, nofollow');
        return response;
      }
    },
  } },
});
