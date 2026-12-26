import { createFileRoute } from '@tanstack/react-router';
import * as api from '@/server/api/admin-data';

export const Route = createFileRoute('/api/admin-data')({
  server: {
    handlers: {
        GET: ({ request }) => api.GET(request),
        POST: ({ request }) => api.POST(request),
    },
  },
});
