import { Database } from './d1';

/** Server runtime settings for the ported platform code (replaces the Cloudflare `env` binding). */
export const env = {
  DB: new Database(),
  /** Identity headers from previous hosting are never accepted as credentials. */
  SAMAR_AUTH_MODE: 'email' as string,
  SAMAR_OWNER_BOOTSTRAP: undefined as string | undefined,
};

/** Legacy migration reference only. Current admin authority is account_admin_roles. */
export const OWNER_PHONE = '+000000000000';
export const OWNER_IDENTITY = 'owner';

/** Secret values are read only by server code and are never serialized to the browser. */
export function emailProviderSettings() {
  return {
    apiKey: process.env['RESEND_API_KEY'],
    from: process.env['RESEND_FROM_EMAIL'],
    otpSecret: process.env['SAMAR_OTP_SECRET'],
  };
}

/** StreamPay credentials are server-only Lovable Secrets, isolated by environment. */
export function streamPayProviderSettings(environment: 'test' | 'live') {
  const prefix = environment === 'live' ? 'STREAMPAY_LIVE_' : 'STREAMPAY_TEST_';
  return {
    apiKey: process.env[prefix + 'API_KEY'],
    apiSecret: process.env[prefix + 'API_SECRET'],
    webhookSecret: process.env[prefix + 'WEBHOOK_SECRET'],
  };
}


/** External envelope key: 32 random bytes encoded as exactly 64 hexadecimal characters. */
export function paymentEncryptionSecret() {
  return process.env['SAMRA_PAYMENTS_ENCRYPTION_KEY'];
}

/** Lovable-managed AI key. Never expose the value or accept a provider URL from a client. */
export function questionAiSettings(){
  return {apiKey:process.env['LOVABLE_API_KEY'],model:'openai/gpt-6-luna'};
}
