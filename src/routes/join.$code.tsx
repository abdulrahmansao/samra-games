import {createFileRoute,notFound} from '@tanstack/react-router';
import Platform from '@/components/Platform';
export const Route=createFileRoute('/join/$code')({
  beforeLoad:({params})=>{if(!/^\d{6}$/.test(params.code))throw notFound();},
  head:()=>({meta:[{title:'انضم للّمة | ألعاب سمرة'},{name:'description',content:'انضم إلى غرفة أصحابك في ألعاب سمرة.'},{property:'og:title',content:'انضم للّمة | ألعاب سمرة'},{property:'og:description',content:'انضم إلى غرفة أصحابك في ألعاب سمرة.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},{name:'robots',content:'noindex,nofollow'}]}),
  component:Platform,
});
