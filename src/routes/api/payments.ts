import { createFileRoute } from '@tanstack/react-router';
import * as api from '@/server/api/payments';

export const Route = createFileRoute('/api/payments')({
  server: { handlers: {
    GET: ({ request }) => api.GET(request),
    POST: ({ request }) => api.POST(request),
  } },
});
