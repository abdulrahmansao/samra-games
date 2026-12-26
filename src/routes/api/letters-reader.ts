import { createFileRoute } from '@tanstack/react-router';
import * as api from '@/server/api/letters-reader';

export const Route = createFileRoute('/api/letters-reader')({
  server: {
    handlers: {
        GET: ({ request }) => api.GET(request),
    },
  },
});
