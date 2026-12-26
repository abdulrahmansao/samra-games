import { createFileRoute } from '@tanstack/react-router';
import * as api from '@/server/api/admin-payments';

export const Route = createFileRoute('/api/admin-payments')({
  server: { handlers: {
    GET: ({ request }) => api.GET(request),
    POST: ({ request }) => api.POST(request),
  } },
});
