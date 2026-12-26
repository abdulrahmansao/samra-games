import { createFileRoute } from '@tanstack/react-router';
import PaymentReturn, { paymentReturnSearch } from '@/components/PaymentReturn';

export const Route = createFileRoute('/checkout/return')({
  validateSearch: paymentReturnSearch,
  head: () => ({ meta: [
    { title: 'متابعة الدفع | ألعاب سمرة' },
    { name: 'description', content: 'متابعة حالة طلبك في ألعاب سمرة.' },
    { property: 'og:title', content: 'متابعة الدفع | ألعاب سمرة' },
    { property: 'og:description', content: 'متابعة حالة طلبك في ألعاب سمرة.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary' },
    { name: 'robots', content: 'noindex,nofollow' },
    { name: 'referrer', content: 'no-referrer' },
  ] }),
  component: CheckoutReturnRoute,
});

function CheckoutReturnRoute() { return <PaymentReturn {...Route.useSearch()} />; }
