import { createFileRoute } from '@tanstack/react-router';
import * as api from '@/server/api/word-actor';

export const Route = createFileRoute('/api/word-actor')({
  server: {
    handlers: {
        POST: ({ request }) => api.POST(request),
    },
  },
});
