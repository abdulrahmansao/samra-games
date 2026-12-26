import { createFileRoute } from '@tanstack/react-router';
import * as api from '@/server/api/subscriptions';

export const Route = createFileRoute('/api/subscriptions')({
  server: {
    handlers: {
        GET: ({ request }) => api.GET(request),
        POST: ({ request }) => api.POST(request),
    },
  },
});
