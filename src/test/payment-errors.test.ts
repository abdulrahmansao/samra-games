// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountError } from '@/lib/accounts';
import { ProviderError } from '@/server/streampay-client';
import { paymentFailure, paymentProblem } from '@/server/payment-errors';

afterEach(()=>vi.restoreAllMocks());
describe('safe actionable payment failures',()=>{
  it.each(['HTTP_401','PERMISSION_FORBIDDEN','BRANCH_ACCESS_DENIED','GATEWAY_IDENTITY_MISMATCH','PROVIDER_TIMEOUT','INVALID_PROVIDER_RESPONSE','HTTP_422','CONSUMER_CONFLICT'])('explains %s without returning provider payloads',async code=>{
    const log=vi.spyOn(console,'error').mockImplementation(()=>{});
    const error=new ProviderError(code,502);error.message='private-api-secret customer@example.test';
    const response=paymentFailure(error,'checkout'),body=await response.json();
    expect(response.status).toBe(503);expect(body.reference).toMatch(/^[0-9a-f-]{36}$/);expect(body.code).toBe(paymentProblem(code).code);
    expect(body.error).not.toBe('تعذّر إتمام العملية الآن. حاول مرة أخرى.');
    expect(JSON.stringify([body,log.mock.calls])).not.toMatch(/private-api-secret|customer@example/);
  });
  it('preserves authentication errors and does not misclassify them as gateway failures',async()=>{
    const response=paymentFailure(new AccountError(401,'سجل الدخول'),'checkout');
    expect(response.status).toBe(401);expect(await response.json()).toEqual({error:'سجل الدخول'});
  });
  it('does not expose raw SQL or raw error contents',async()=>{
    const log=vi.spyOn(console,'error').mockImplementation(()=>{});
    const response=paymentFailure(new Error('Database error: encrypted-secret in SQL'),'subscription');
    const body=await response.json();expect(body.code).toBe('PAYMENT_STORAGE');
    expect(JSON.stringify([body,log.mock.calls])).not.toContain('encrypted-secret');
  });
  it.each(['PROVIDER_TIMEOUT','PROVIDER_UNAVAILABLE','PROVIDER_REDIRECT','HTTP_403'])('logs the safe reason for %s with the UI reference',async code=>{
    const log=vi.spyOn(console,'error').mockImplementation(()=>{});
    const body=await paymentFailure(new ProviderError(code),'checkout').json();
    expect(log).toHaveBeenCalledWith('Payment operation failed',expect.objectContaining({reference:body.reference,providerCode:code}));
    expect(body).not.toHaveProperty('providerCode');
  });
  it('does not describe all connection failures as timeouts or log arbitrary error codes',async()=>{
    expect(paymentProblem('PROVIDER_UNAVAILABLE').message).not.toBe(paymentProblem('PROVIDER_TIMEOUT').message);
    const log=vi.spyOn(console,'error').mockImplementation(()=>{});
    const body=await paymentFailure(new ProviderError('private-api-secret'),'admin',true).json();
    expect(JSON.stringify([body,log.mock.calls])).not.toContain('private-api-secret');
    expect(log).toHaveBeenCalledWith('Payment operation failed',expect.objectContaining({providerCode:'PROVIDER_REJECTED'}));
  });
});
