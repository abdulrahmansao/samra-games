import {createFileRoute} from '@tanstack/react-router';
import {pageHead} from '@/lib/seo';
import {PrivacyPage} from '@/components/SupportPages';
export const Route=createFileRoute('/privacy')({head:()=>pageHead({title:'سياسة الخصوصية | ألعاب سمرة',description:'كيف تستخدم ألعاب سمرة بيانات الحساب واللعب والعمليات، وطرق التواصل بخصوص بياناتك.',path:'/privacy'}),component:PrivacyPage});
