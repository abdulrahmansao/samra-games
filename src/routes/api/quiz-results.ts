import { createFileRoute } from '@tanstack/react-router';
import * as api from '@/server/api/quiz-results';

export const Route = createFileRoute('/api/quiz-results')({
  server: {
    handlers: {
        GET: ({ request }) => api.GET(request),
    },
  },
});
