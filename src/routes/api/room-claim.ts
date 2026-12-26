import { createFileRoute } from '@tanstack/react-router';
import * as api from '@/server/api/room-claim';

export const Route = createFileRoute('/api/room-claim')({
  server: {
    handlers: {
        POST: ({ request }) => api.POST(request),
    },
  },
});
