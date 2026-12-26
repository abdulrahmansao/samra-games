// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPostgresHarness, type PostgresHarness } from '@/test/postgres-harness';
import { Database } from './d1';
import { getCampaignMetrics } from './marketing-metrics';

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: { rpc: mocks.rpc } }));
const db = new Database(), NOW = 1_794_500_000_000;
let harness: PostgresHarness, live: string, sandbox: string;
beforeAll(async () => {
  harness = await createPostgresHarness(); mocks.rpc.mockImplementation(harness.rpc);
}, 60_000);
beforeEach(async () => {
  await harness.pg.exec(`TRUNCATE marketing_order_attributions,marketing_account_attributions,marketing_visits,
    marketing_campaigns,payment_gateway_settings,subscription_orders,subscription_audit,subscription_coupons CASCADE;`);
  live = crypto.randomUUID(); sandbox = crypto.randomUUID();
  await db.prepare(`INSERT INTO payment_gateway_settings(id,environment,updated_at) VALUES(?,'live',?),(?,'test',?)`)
    .bind(live, NOW, sandbox, NOW).run();
  await campaign('a'); await campaign('b');
});
afterAll(async () => { await harness?.close(); });

async function account(id: string) {
  await db.prepare(`INSERT INTO player_accounts(id,name,email,created_at,last_login_at) VALUES(?,?,?,?,?) ON CONFLICT(id) DO NOTHING`)
    .bind(id, 'Private person ' + id, id + '@example.test', new Date(NOW).toISOString(), new Date(NOW).toISOString()).run();
}
async function campaign(id: string) {
  await db.prepare(`INSERT INTO subscription_coupons(id,code,percent_off,created_at,updated_at) VALUES(?,?,50,?,?)`)
    .bind('coupon-' + id, 'CODE-' + id, NOW, NOW).run();
  await db.prepare(`INSERT INTO marketing_campaigns(id,coupon_id,slug,partner_name,enabled,revenue_share_bps,created_at,updated_at)
    VALUES(?,?,?,?,1,1000,?,?)`).bind(id, 'coupon-' + id, 'partner-' + id, 'Partner ' + id, NOW, NOW).run();
}
type OrderOptions = { account?: string; campaign?: string | null; at?: number; total?: number; discount?: number;
  bps?: number | null; trialOrder?: string | null; status?: string };
async function order(id: string, options: OrderOptions = {}) {
  const who = options.account ?? 'member-' + id, at = options.at ?? NOW, total = options.total ?? 1000;
  await account(who);
  await db.prepare(`INSERT INTO subscription_orders(id,account_id,idempotency_key,plan_id,plan_name,duration_minutes,
    price_minor,discount_minor,total_minor,donation_minor,status,created_at,updated_at)
    VALUES(?,?,?,'month','شهر',43200,?,?,?,0,?,?,?)`)
    .bind(id, who, id, total + (options.discount ?? 1000), options.discount ?? 1000, total, options.status ?? 'pending', at, at).run();
  if (options.campaign !== null) {
    const c = options.campaign ?? 'a';
    await db.prepare(`INSERT INTO marketing_order_attributions(order_id,campaign_id,source,trial_order_id,
      partner_name_snapshot,campaign_slug_snapshot,coupon_code_snapshot,revenue_share_bps_snapshot,created_at)
      VALUES(?,?,'link',?,?,?,?,?,?)`).bind(id, c, options.trialOrder ?? null, 'Partner ' + c, 'partner-' + c,
      'CODE-' + c, options.bps === undefined ? 1000 : options.bps, at).run();
  }
  return { id, account: who, at, total };
}
async function capture(o: Awaited<ReturnType<typeof order>>, options: {
  sandbox?: boolean; amount?: number; refunded?: number; proof?: boolean; status?: string; reviewReason?: string | null;
} = {}) {
  const gateway = options.sandbox ? sandbox : live, attempt = crypto.randomUUID(), tx = crypto.randomUUID();
  const amount = options.amount ?? o.total;
  await db.prepare(`INSERT INTO payment_attempts(id,gateway_id,order_id,idempotency_key,request_sha256,expected_amount_minor,
    status,provider_link_id,review_reason,created_at,updated_at,last_verified_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).bind(attempt, gateway, o.id, 'attempt-' + attempt, 'a'.repeat(64), o.total,
    options.status ?? 'paid', crypto.randomUUID(), options.reviewReason ?? null, o.at, o.at, o.at).run();
  await db.prepare(`INSERT INTO payment_transactions(id,gateway_id,attempt_id,provider_payment_id,provider_invoice_id,
    provider_status,invoice_status,amount_minor,captured_minor,refunded_minor,currency,payment_method,paid_at,verified_at,created_at,updated_at)
    VALUES(?,?,?,?,?,'SUCCEEDED','COMPLETED',?,?,?,'SAR','APPLE_PAY',?,?,?,?)`)
    .bind(tx, gateway, attempt, crypto.randomUUID(), crypto.randomUUID(), amount, amount, options.refunded ?? 0, o.at, o.at, o.at, o.at).run();
  if (options.proof !== false) {
    await db.prepare(`INSERT INTO subscription_audit(id,actor_id,action,target,details,created_at)
      VALUES(?,?,'paymentVerified',?,'{}',?)`).bind('streampay:' + attempt, o.account, o.id, o.at).run();
    await db.prepare(`UPDATE subscription_orders SET status='active',decision_id=? WHERE id=?`).bind('streampay:' + attempt, o.id).run();
  }
  return { tx, attempt, gateway, amount };
}
async function trial(who: string, at = NOW, c = 'a') {
  const t = await order('trial-' + who, { account: who, campaign: null, total: 0, discount: 0, at, status: 'active' });
  await db.prepare(`INSERT INTO subscription_account_trials(account_id,order_id,claimed_at,starts_at,expires_at) VALUES(?,?,?,?,?)`)
    .bind(who, t.id, at, at, at + 43_200_000).run();
  await db.prepare(`INSERT INTO marketing_account_attributions(account_id,campaign_id,attributed_at,expires_at,trial_order_id,trial_started_at)
    VALUES(?,?,?,?,?,?)`).bind(who, c, at, at + 86_400_000, t.id, at).run();
  return t;
}
async function refundRequest(tx: Awaited<ReturnType<typeof capture>>, amount: number, status = 'unknown') {
  const id = crypto.randomUUID();
  await db.prepare(`INSERT INTO payment_refund_requests(id,gateway_id,transaction_id,idempotency_key,request_sha256,
    amount_minor,reason,note,provider_refunded_before_minor,status,requested_at,updated_at,completed_at)
    VALUES(?,?,?,?,?,?,'REQUESTED_BY_CUSTOMER','test fixture',0,?,?,?,?)`)
    .bind(id, tx.gateway, tx.tx, 'refund-' + id, 'b'.repeat(64), amount, status, NOW, NOW, status === 'succeeded' ? NOW : null).run();
}
const report = () => getCampaignMetrics(db, 'a', { from: 0, to: NOW + 1_000_000 });

describe('marketing aggregates on real Postgres, no external payments', () => {
  it('returns empty aggregate-only metrics, never buyer or tracking identities', async () => {
    const r = await report();
    expect(r).toMatchObject({ entryHits: 0, trialsStarted: 0, trialConversions: 0, trialConversionPercent: 0,
      paidSubscriptions: 0, capturedMinor: 0, commissionMinor: 0, unpricedSubscriptions: 0 });
    expect(JSON.stringify(r)).not.toMatch(/email|accountId|visitor_key|token|provider/);
    await expect(getCampaignMetrics(db, 'a', { from: 3, to: 2 })).rejects.toThrow('Invalid marketing report period');
  });
  it('counts anonymous entries, browser visits and real trial cohorts separately', async () => {
    await db.prepare(`INSERT INTO marketing_visits(id,campaign_id,visitor_key_hash,session_bucket,entry_hits,created_at,last_seen_at)
      VALUES('v1','a',?,1,3,?,?),('v2','a',?,2,1,?,?),('v3','b',?,1,9,?,?)`)
      .bind('a'.repeat(64), NOW, NOW, 'a'.repeat(64), NOW + 1, NOW + 1, 'b'.repeat(64), NOW, NOW).run();
    await trial('trial-member');
    expect(await report()).toMatchObject({ entryHits: 4, visits: 2, uniqueVisitors: 1, attributedAccounts: 1, trialsStarted: 1, trialConversions: 0 });
  });
  it('ignores sandbox, manual activation and ungranted captures as successful subscriptions', async () => {
    await capture(await order('sandbox'), { sandbox: true });
    await order('manual', { status: 'active' });
    await capture(await order('review'), { proof: false, status: 'review' });
    const r = await report();
    expect(r).toMatchObject({ paidSubscribers: 0, paidSubscriptions: 0, capturedMinor: 1000,
      netCollectedMinor: 1000, reviewCollectedMinor: 1000, commissionMinor: 0, discountMinor: 0 });
  });
  it('classifies first direct, first trial-converted and later purchases without duplicate users', async () => {
    const t = await trial('converted');
    await capture(await order('converted-first', { account: t.account, trialOrder: t.id, at: NOW + 10 }));
    await capture(await order('converted-repeat', { account: t.account, trialOrder: t.id, at: NOW + 20 }));
    await capture(await order('direct-first', { account: 'direct', at: NOW + 30 }));
    // A customer's earlier purchase outside this campaign still makes the new one a repeat.
    await capture(await order('outside', { account: 'existing', campaign: null, at: NOW - 10 }));
    await capture(await order('existing-repeat', { account: 'existing', at: NOW + 40 }));
    expect(await report()).toMatchObject({ paidSubscribers: 3, paidSubscriptions: 4, directSubscriptions: 1,
      convertedSubscriptions: 1, repeatSubscriptions: 2, trialsStarted: 1, trialConversions: 1, trialConversionPercent: 100,
      capturedMinor: 4000, discountMinor: 4000, commissionMinor: 400 });
  });
  it('uses snapshot rates, rounds once per order and distinguishes null from explicit zero', async () => {
    await capture(await order('rounded', { total: 1005, bps: 3333 }));
    await capture(await order('zero', { bps: 0 }));
    await db.prepare('UPDATE marketing_campaigns SET revenue_share_bps=9000 WHERE id=?').bind('a').run();
    expect(await report()).toMatchObject({ commissionMinor: 335, pricedCommissionMinor: 335, unpricedSubscriptions: 0 });
    await capture(await order('unpriced', { bps: null }));
    expect(await report()).toMatchObject({ commissionMinor: null, pricedCommissionMinor: 335, unpricedSubscriptions: 1 });
  });
  it('reduces commission for confirmed partial/full refunds without multiplying ledger rows', async () => {
    const partial = await capture(await order('partial'), { refunded: 250, status: 'review', reviewReason: 'CAPTURE_OR_REFUND_REQUIRES_REVIEW' });
    await refundRequest(partial, 100, 'succeeded'); await refundRequest(partial, 150, 'succeeded');
    await capture(await order('full'), { refunded: 1000, status: 'review', reviewReason: 'CAPTURE_OR_REFUND_REQUIRES_REVIEW' });
    // Administrative entitlement changes do not erase proof of the original real sale.
    await db.prepare("UPDATE subscription_orders SET status='revoked',decision_id='admin-revoke' WHERE id='partial'").run();
    expect(await report()).toMatchObject({ paidSubscriptions: 2, fullyRefundedSubscriptions: 1,
      capturedMinor: 2000, refundedMinor: 1250, netCollectedMinor: 750, commissionMinor: 75,
      commissionOnHoldMinor: 0, pendingRefundMinor: 0, discountMinor: 2000 });
  });
  it('holds the entire estimated commission for an unresolved refund and excludes overcaptures', async () => {
    const tx = await capture(await order('pending-refund'));
    await refundRequest(tx, 200);
    const duplicate = await order('duplicate'); await capture(duplicate); await capture(duplicate);
    expect(await report()).toMatchObject({ paidSubscriptions: 1, capturedMinor: 3000, reviewCollectedMinor: 2000,
      commissionMinor: 100, commissionOnHoldMinor: 100, pendingRefundMinor: 200, discountMinor: 1000 });
  });
  it('does not count an already observed refund twice while its request still awaits reconciliation', async () => {
    const tx = await capture(await order('observed-refund'), { refunded: 150 });
    await refundRequest(tx, 200);
    expect(await report()).toMatchObject({ refundedMinor: 150, netCollectedMinor: 850,
      pendingRefundMinor: 50, commissionMinor: 85, commissionOnHoldMinor: 85 });
    await db.prepare('UPDATE payment_transactions SET refunded_minor=200 WHERE id=?').bind(tx.tx).run();
    expect(await report()).toMatchObject({ pendingRefundMinor: 0, commissionMinor: 80, commissionOnHoldMinor: 80 });
  });
  it('holds commission for unresolved live attempts even when those attempts have no captured transaction', async () => {
    for (const [status, isSandbox, reviewReason] of [
      ['creating', false, null], ['unknown', false, null], ['review', false, null],
      ['review', false, 'CAPTURE_OR_REFUND_REQUIRES_REVIEW'], ['unknown', true, null],
    ] as const) {
      const o = await order('unresolved-' + status + '-' + isSandbox + '-' + reviewReason);
      await capture(o);
      const attempt = crypto.randomUUID();
      await db.prepare(`INSERT INTO payment_attempts(id,gateway_id,order_id,idempotency_key,request_sha256,
        expected_amount_minor,status,review_reason,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)`)
        .bind(attempt, isSandbox ? sandbox : live, o.id, 'unresolved-' + attempt, 'c'.repeat(64),
          o.total, status, reviewReason, NOW, NOW).run();
    }
    expect(await report()).toMatchObject({ paidSubscriptions: 5, capturedMinor: 5000,
      commissionMinor: 500, commissionOnHoldMinor: 400, pendingRefundMinor: 0 });
  });
  it('keeps filtered conversion numerators within the trial cohort and isolates other campaigns', async () => {
    const old = await trial('old-trial', NOW - 100);
    await capture(await order('old-conversion', { account: old.account, trialOrder: old.id, at: NOW + 10 }));
    const current = await trial('current-trial', NOW + 1);
    await capture(await order('other-campaign', { campaign: 'b', account: current.account, trialOrder: current.id, at: NOW + 20 }));
    const r = await getCampaignMetrics(db, 'a', { from: NOW, to: NOW + 100 });
    expect(r).toMatchObject({ trialsStarted: 1, trialConversions: 0, trialConversionPercent: 0, paidSubscriptions: 1,
      convertedSubscriptions: 1, capturedMinor: 1000 });
  });
});
