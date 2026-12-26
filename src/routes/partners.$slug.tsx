import { createFileRoute } from '@tanstack/react-router';
import PartnerDashboard from '@/components/PartnerDashboard';

export const Route = createFileRoute('/partners/$slug')({
  head: () => ({ meta: [
    { title: 'نتائج شراكتك | ألعاب سمرة' },
    { name: 'description', content: 'متابعة نتائج شراكتك مع ألعاب سمرة.' },
    { property: 'og:title', content: 'نتائج شراكتك | ألعاب سمرة' },
    { property: 'og:description', content: 'متابعة نتائج شراكتك مع ألعاب سمرة.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary' },
    { name: 'robots', content: 'noindex,nofollow,noarchive' },
    { name: 'referrer', content: 'no-referrer' },
  ] }),
  component: PartnerPage,
});

function PartnerPage() {
  return <PartnerDashboard campaignSlug={Route.useParams().slug} />;
}
