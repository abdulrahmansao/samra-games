import { createFileRoute } from '@tanstack/react-router';
import PartnerDashboard from '@/components/PartnerDashboard';

export const Route = createFileRoute('/partner/$campaignId')({
  head: () => ({ meta: [
    { title: 'نتائج حملتك | ألعاب سمرة' },
    { name: 'description', content: 'متابعة نتائج حملتك مع ألعاب سمرة.' },
    { property: 'og:title', content: 'نتائج حملتك | ألعاب سمرة' },
    { property: 'og:description', content: 'متابعة نتائج حملتك مع ألعاب سمرة.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary' },
    { name: 'robots', content: 'noindex,nofollow,noarchive' },
    { name: 'referrer', content: 'no-referrer' },
  ] }),
  component: PartnerPage,
});

function PartnerPage() {
  return <PartnerDashboard campaignId={Route.useParams().campaignId} />;
}
