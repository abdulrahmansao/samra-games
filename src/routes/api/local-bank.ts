import { createFileRoute } from '@tanstack/react-router';
import * as api from '@/server/api/local-bank';

export const Route = createFileRoute('/api/local-bank')({
  server: {
    handlers: {
        GET: ({ request }) => api.GET(request),
    },
  },
});
