import { createFileRoute } from '@tanstack/react-router';
import * as api from '@/server/api/marketing-admin';

export const Route = createFileRoute('/api/marketing-admin')({
  server: { handlers: {
    GET: ({ request }) => api.GET(request),
    POST: ({ request }) => api.POST(request),
  } },
});
