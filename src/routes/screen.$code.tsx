import {createFileRoute,notFound} from '@tanstack/react-router';
import SharedScreen from '@/components/SharedScreen';
export const Route=createFileRoute('/screen/$code')({
  beforeLoad:({params})=>{if(!/^\d{6}$/.test(params.code))throw notFound();},
  head:()=>({meta:[{title:'شاشة اللمّة | ألعاب سمرة'},{name:'description',content:'عرض الجولة الجماعية على شاشة اللمّة في ألعاب سمرة.'},{property:'og:title',content:'شاشة اللمّة | ألعاب سمرة'},{property:'og:description',content:'عرض الجولة الجماعية على شاشة اللمّة في ألعاب سمرة.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},{name:'robots',content:'noindex,nofollow'},{name:'referrer',content:'no-referrer'}]}),
  component:ScreenRoute,
});
function ScreenRoute(){const {code}=Route.useParams(),navigate=Route.useNavigate();return <SharedScreen code={code} onSessionChange={nextCode=>void navigate({to:'/screen/$code',params:{code:nextCode},hash:''})}/>;}
