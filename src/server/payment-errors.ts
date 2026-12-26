import { AccountError, jsonResponse } from '@/lib/accounts';
import { ProviderError } from './streampay-client';

/** Static, allowlisted explanations only. Never return provider bodies or credential errors. */
export function paymentProblem(code: string, admin = false): { code: string; message: string } {
  if (['HTTP_401', 'HTTP_403', 'MISSING_PROVIDER_CREDENTIALS', 'PERMISSION_FORBIDDEN', 'BRANCH_ACCESS_DENIED'].includes(code))
    return { code: 'PAYMENT_CONFIGURATION', message: admin ? 'رفض StreamPay صلاحية الربط. افحص مفاتيح البيئة المختارة وصلاحيات الفرع في حساب StreamPay، ثم أعد فحص الاتصال.' : 'تعذّر فتح الدفع بسبب إعدادات بوابة الدفع. طلبك محفوظ؛ يلزم مراجعة الإدارة.' };
  if (code === 'GATEWAY_IDENTITY_MISMATCH')
    return { code: 'PAYMENT_IDENTITY', message: admin ? 'حساب StreamPay أو وضع الاختبار/الفعلي لا يطابق الربط المحفوظ. راجع البيئة والمفاتيح.' : 'ربط بوابة الدفع يحتاج مراجعة الإدارة. طلبك محفوظ.' };
  if (code === 'PROVIDER_TIMEOUT')
    return { code: 'PAYMENT_CONNECTION', message: 'تأخر اتصال بوابة الدفع. تحقّق من حالة طلبك قبل إعادة المحاولة.' };
  if (code === 'PROVIDER_UNAVAILABLE')
    return { code: 'PAYMENT_CONNECTION', message: 'تعذّر الاتصال ببوابة الدفع. طلبك محفوظ؛ تحقّق من حالته قبل إعادة المحاولة.' };
  if (code === 'HTTP_429')
    return { code: 'PAYMENT_CONNECTION', message: 'بوابة الدفع مشغولة حاليًا. انتظر قليلًا ثم تحقّق من حالة طلبك.' };
  if (['CONSUMER_CONFLICT', 'DUPLICATE_CONSUMER', 'CONSUMER_SEARCH_INCOMPLETE', 'CONSUMER_IDENTITY_MISMATCH'].includes(code))
    return { code: 'PAYMENT_CUSTOMER', message: 'تعذّر ربط بيانات حسابك ببوابة الدفع. طلبك محفوظ؛ تواصل مع الإدارة بهذا المرجع.' };
  if (['HTTP_400', 'HTTP_422', 'INVALID_PARAMETERS', 'INVALID_PROVIDER_INPUT', 'INVALID_PRODUCT_PRICE'].includes(code))
    return { code: 'PAYMENT_REQUEST', message: admin ? 'رفض StreamPay بيانات إنشاء الدفع. راجع إعداد الضريبة والفرع وتفاصيل محاولة الدفع.' : 'لم تقبل بوابة الدفع بيانات الطلب. طلبك محفوظ للمراجعة لدى الإدارة.' };
  if (['INVALID_PROVIDER_RESPONSE', 'LINK_IDENTITY_MISMATCH', 'PROVIDER_REDIRECT'].includes(code))
    return { code: 'PAYMENT_RESPONSE', message: 'لم نستطع تأكيد استجابة بوابة الدفع. تحقّق من حالة الطلب؛ لا تدفع مرة أخرى حتى تتضح النتيجة.' };
  return { code: 'PAYMENT_SERVICE', message: 'تعذّر إكمال خدمة الدفع الآن. طلبك محفوظ؛ تحقّق من حالته أو شارك مرجع المشكلة مع الإدارة.' };
}

/** A reference links a safe UI error to a safe server log; no raw error text is logged. */
export function paymentFailure(error: unknown, operation: 'checkout' | 'status' | 'subscription' | 'admin', admin = false) {
  if (error instanceof AccountError) return jsonResponse({ error: error.message }, error.status);
  const reference = crypto.randomUUID();
  const problem = error instanceof ProviderError ? paymentProblem(error.code, admin) : error instanceof Error && error.message.startsWith('Database error:') ? {
    code: 'PAYMENT_STORAGE', message: 'تعذّر حفظ أو قراءة الطلب الآن. أعد فتح حالة الطلب قبل المحاولة مجددًا، أو شارك المرجع مع الإدارة.',
  } : paymentProblem('PAYMENT_SERVICE');
  // Distinguish a real timeout from a rejected transport option without logging
  // arbitrary error codes/messages, response bodies, URLs or customer data.
  const providerCode = error instanceof ProviderError
    ? ['PROVIDER_TIMEOUT', 'PROVIDER_UNAVAILABLE', 'PROVIDER_REDIRECT', 'INVALID_PROVIDER_RESPONSE'].includes(error.code)
      || /^HTTP_[1-5][0-9]{2}$/.test(error.code) ? error.code : 'PROVIDER_REJECTED'
    : undefined;
  console.error('Payment operation failed', { operation, reference, code: problem.code, providerCode, providerStatus: error instanceof ProviderError ? error.status : undefined });
  return jsonResponse({ error: problem.message, code: problem.code, reference }, 503);
}
