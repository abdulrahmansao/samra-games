import {createFileRoute} from '@tanstack/react-router';
import * as api from '@/server/api/question-assistant';
export const Route=createFileRoute('/api/question-assistant')({server:{handlers:{GET:({request})=>api.GET(request),POST:({request})=>api.POST(request)}}});
