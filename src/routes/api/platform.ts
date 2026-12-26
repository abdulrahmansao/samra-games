import { createFileRoute } from '@tanstack/react-router';
import * as api from '@/server/api/platform';

export const Route = createFileRoute('/api/platform')({
  server: {
    handlers: {
        GET: ({ request }) => api.GET(request),
        POST: ({ request }) => api.POST(request),
        PUT: ({ request }) => api.PUT(request),
    },
  },
});
