import {createFileRoute} from '@tanstack/react-router';
import {pageHead} from '@/lib/seo';
import {HelpPage} from '@/components/SupportPages';
export const Route=createFileRoute('/help')({head:()=>pageHead({title:'المساعدة والبلاغات | ألعاب سمرة',description:'إجابات عن الغرف والحساب والدفع والشاشات، ونموذج لتجهيز بلاغ للدعم.',path:'/help'}),component:HelpPage});
