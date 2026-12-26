import { createFileRoute } from '@tanstack/react-router';
import * as api from '@/server/api/payments-webhook';

export const Route = createFileRoute('/api/payments-webhook')({
  server: { handlers: {
    POST: ({ request }) => api.POST(request),
  } },
});
