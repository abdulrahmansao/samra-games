import {createFileRoute} from '@tanstack/react-router';
import * as api from '@/server/api/audio';

export const Route=createFileRoute('/api/audio')({
  server:{handlers:{GET:({request})=>api.GET(request),POST:({request})=>api.POST(request)}},
});
