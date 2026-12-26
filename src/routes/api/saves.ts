import { createFileRoute } from '@tanstack/react-router';
import * as api from '@/server/api/saves';

export const Route = createFileRoute('/api/saves')({
  server: {
    handlers: {
        GET: ({ request }) => api.GET(request),
        POST: ({ request }) => api.POST(request),
    },
  },
});
