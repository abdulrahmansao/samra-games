import {createFileRoute} from '@tanstack/react-router';
import {pageHead} from '@/lib/seo';
import {SupportPage} from '@/components/SupportPages';
export const Route=createFileRoute('/support')({head:()=>pageHead({title:'الدعم الفني والتواصل | ألعاب سمرة',description:'تواصل مع ألعاب سمرة للدعم والملاحظات والأفكار، أو افتح مركز المساعدة والبلاغات.',path:'/support'}),component:SupportPage});
