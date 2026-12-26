import {createFileRoute,notFound} from '@tanstack/react-router';
import Platform from '@/components/Platform';
export const Route=createFileRoute('/sessions/$code')({
  beforeLoad:({params})=>{if(!/^\d{6}$/.test(params.code))throw notFound();},
  head:()=>({meta:[{title:'جلسة اللعب | ألعاب سمرة'},{name:'description',content:'جلسة ألعاب سمرة الجماعية مع الأهل والأصدقاء.'},{property:'og:title',content:'جلسة اللعب | ألعاب سمرة'},{property:'og:description',content:'جلسة ألعاب سمرة الجماعية مع الأهل والأصدقاء.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},{name:'robots',content:'noindex,nofollow'}]}),
  component:Platform,
});
