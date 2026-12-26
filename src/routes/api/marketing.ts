import { createFileRoute } from '@tanstack/react-router';
import * as api from '@/server/api/marketing';

export const Route = createFileRoute('/api/marketing')({
  server: { handlers: {
    GET: ({ request }) => api.GET(request),
    POST: ({ request }) => api.POST(request),
  } },
});
