import { createFileRoute } from '@tanstack/react-router';
import * as api from '@/server/api/admin-subscriptions';

export const Route = createFileRoute('/api/admin-subscriptions')({
  server: {
    handlers: {
        GET: ({ request }) => api.GET(request),
        PATCH: ({ request }) => api.PATCH(request),
        POST: ({ request }) => api.POST(request),
    },
  },
});
