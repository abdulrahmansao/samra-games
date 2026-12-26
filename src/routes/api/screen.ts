import {createFileRoute} from '@tanstack/react-router';
import * as api from '@/server/api/screen';

export const Route=createFileRoute('/api/screen')({server:{handlers:{
  GET:({request})=>api.GET(request),
  POST:({request})=>api.POST(request),
}}});
