import { createFileRoute } from '@tanstack/react-router';
import * as api from '@/server/api/account';

export const Route = createFileRoute('/api/account')({
  server: {
    handlers: {
        GET: ({ request }) => api.GET(request),
        POST: ({ request }) => api.POST(request),
    },
  },
});
