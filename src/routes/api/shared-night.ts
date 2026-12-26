import {createFileRoute} from '@tanstack/react-router';
import * as api from '@/server/api/shared-night';
export const Route=createFileRoute('/api/shared-night')({server:{handlers:{GET:({request})=>api.GET(request),POST:({request})=>api.POST(request)}}});
