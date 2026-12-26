import { emailProviderSettings } from './env';

/** One server-owned policy shared by password authentication and code delivery. */
export function emailVerificationStatus() {
  const { apiKey, from, otpSecret } = emailProviderSettings();
  const enabled = Boolean(apiKey && from && otpSecret && otpSecret.length >= 32);
  return {
    enabled, provider: enabled ? 'resend' : 'pending', loginMethod: 'email-password',
    message: enabled ? 'توثيق البريد مرة واحدة عند إنشاء الحساب، وبعدها الدخول بكلمة المرور.' : 'إنشاء الحساب والدخول متاحان بالبريد وكلمة المرور بدون رمز حاليًا.',
  };
}