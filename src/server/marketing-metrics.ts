import type { Database } from './d1';

export interface MarketingMetrics {
  from: number; to: number; currency: 'SAR';
  entryHits: number; visits: number; uniqueVisitors: number; attributedAccounts: number;
  trialsStarted: number; trialConversions: number; trialConversionPercent: number;
  paidSubscribers: number; paidSubscriptions: number; directSubscriptions: number;
  convertedSubscriptions: number; repeatSubscriptions: number; pendingOrders: number;
  fullyRefundedSubscriptions: number; discountMinor: number; capturedMinor: number;
  refundedMinor: number; netCollectedMinor: number; pendingRefundMinor: number;
  reviewCollectedMinor: number; commissionMinor: number | null; pricedCommissionMinor: number;
  commissionOnHoldMinor: number; unpricedSubscriptions: number;
}

const numericFields = ['entryHits', 'visits', 'uniqueVisitors', 'attributedAccounts', 'trialsStarted',
  'trialConversions', 'paidSubscribers', 'paidSubscriptions', 'directSubscriptions',
  'convertedSubscriptions', 'repeatSubscriptions', 'pendingOrders', 'fullyRefundedSubscriptions',
  'discountMinor', 'capturedMinor', 'refundedMinor', 'netCollectedMinor', 'pendingRefundMinor',
  'reviewCollectedMinor', 'pricedCommissionMinor', 'commissionOnHoldMinor', 'unpricedSubscriptions'] as const;

/**
 * Aggregate-only report. Financial state is current, grouped by order creation date;
 * this is not a historical cash-flow statement. The conversion rate follows the
 * selected trial cohort, including its later confirmed purchases, so its numerator
 * cannot exceed its denominator. Anonymous visitors represent browsers, not people.
 * No customer identity, provider reference, token or visitor hash leaves this query.
 */
export async function getCampaignMetrics(db: Database, campaignId: string,
  period: { from: number; to: number } = { from: 0, to: Date.now() + 1 }): Promise<MarketingMetrics> {
  const { from, to } = period;
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < 0 || to <= from) {
    throw new RangeError('Invalid marketing report period');
  }
  const row = await db.prepare(`WITH
    target_accounts AS (
      SELECT o.account_id FROM marketing_order_attributions m
        JOIN subscription_orders o ON o.id=m.order_id WHERE m.campaign_id=?1
      UNION SELECT account_id FROM marketing_account_attributions WHERE campaign_id=?1
    ),
    live_transactions AS (
      SELECT t.id,t.captured_minor,t.refunded_minor,t.paid_at,a.id AS attempt_id,a.order_id,
        a.expected_amount_minor,
        EXISTS(SELECT 1 FROM subscription_audit audit
          WHERE audit.id='streampay:'||a.id::text AND audit.action='paymentVerified'
            AND audit.target=a.order_id) AS verified_grant
      FROM payment_transactions t
      JOIN payment_attempts a ON a.id=t.attempt_id AND a.gateway_id=t.gateway_id
      JOIN payment_gateway_settings g ON g.id=a.gateway_id AND g.environment='live'
      JOIN subscription_orders o ON o.id=a.order_id
      WHERE o.account_id IN (SELECT account_id FROM target_accounts)
        AND t.currency='SAR' AND a.currency='SAR' AND o.currency='SAR'
        AND t.verified_at>0 AND t.captured_minor>0
    ),
    transaction_refunds AS (
      SELECT t.id,t.order_id,COUNT(r.id) AS open_refund_count,
        LEAST(t.captured_minor-t.refunded_minor,
          COALESCE(SUM(GREATEST(r.provider_refunded_before_minor::bigint+r.amount_minor-t.refunded_minor,0)),0)) AS pending_refund
      FROM live_transactions t LEFT JOIN payment_refund_requests r
        ON r.transaction_id=t.id AND r.status IN ('requested','submitting','unknown','review')
      GROUP BY t.id,t.order_id,t.captured_minor,t.refunded_minor
    ),
    payment_totals AS (
      SELECT t.order_id,SUM(t.captured_minor) AS captured,SUM(t.refunded_minor) AS refunded,
        COUNT(*) AS capture_count,MIN(t.paid_at) AS paid_at,
        COUNT(*) FILTER (WHERE t.verified_grant AND t.captured_minor=t.expected_amount_minor) AS granted_count
      FROM live_transactions t GROUP BY t.order_id
    ),
    qualified_orders AS (
      SELECT o.id,o.account_id,o.created_at,
        ROW_NUMBER() OVER (PARTITION BY o.account_id ORDER BY COALESCE(p.paid_at,o.created_at),o.created_at,o.id) AS purchase_number
      FROM subscription_orders o JOIN payment_totals p ON p.order_id=o.id
      WHERE p.capture_count=1 AND p.granted_count=1 AND p.captured=o.total_minor AND o.total_minor>0
    ),
    trial_cohort AS (
      SELECT m.account_id,m.trial_order_id,m.trial_started_at FROM marketing_account_attributions m
      JOIN subscription_account_trials t ON t.account_id=m.account_id AND t.order_id=m.trial_order_id
      WHERE m.campaign_id=?1 AND m.trial_started_at>=?2 AND m.trial_started_at<?3
    ),
    scoped_orders AS (
      SELECT o.id,o.account_id,o.status,o.discount_minor,m.revenue_share_bps_snapshot,
        COALESCE(p.captured,0) AS captured,COALESCE(p.refunded,0) AS refunded,
        COALESCE(p.captured-p.refunded,0) AS net_collected,
        COALESCE((SELECT SUM(r.pending_refund) FROM transaction_refunds r WHERE r.order_id=o.id),0) AS pending_refund,
        EXISTS(SELECT 1 FROM transaction_refunds r WHERE r.order_id=o.id AND r.open_refund_count>0) AS refund_review,
        EXISTS(SELECT 1 FROM payment_attempts pending
          JOIN payment_gateway_settings gateway ON gateway.id=pending.gateway_id AND gateway.environment='live'
          WHERE pending.order_id=o.id AND (pending.status IN ('creating','unknown') OR
            (pending.status='review' AND
              (pending.review_reason IS DISTINCT FROM 'CAPTURE_OR_REFUND_REQUIRES_REVIEW' OR NOT EXISTS(
                SELECT 1 FROM payment_transactions reviewed
                WHERE reviewed.attempt_id=pending.id AND reviewed.gateway_id=pending.gateway_id
                  AND reviewed.verified_at>0 AND reviewed.currency='SAR' AND reviewed.refunded_minor>0))))) AS payment_review,
        q.id IS NOT NULL AS qualified,q.purchase_number,
        EXISTS(SELECT 1 FROM marketing_account_attributions a
          JOIN subscription_account_trials t ON t.account_id=a.account_id AND t.order_id=a.trial_order_id
          WHERE a.account_id=o.account_id AND a.campaign_id=m.campaign_id
            AND a.trial_order_id=m.trial_order_id AND a.trial_started_at<=m.created_at) AS converted
      FROM marketing_order_attributions m JOIN subscription_orders o ON o.id=m.order_id
      LEFT JOIN payment_totals p ON p.order_id=o.id LEFT JOIN qualified_orders q ON q.id=o.id
      WHERE m.campaign_id=?1 AND o.created_at>=?2 AND o.created_at<?3
    ),
    scoped_commissions AS (
      SELECT s.*,CASE WHEN qualified AND revenue_share_bps_snapshot IS NOT NULL
        THEN ROUND(net_collected::numeric*revenue_share_bps_snapshot/10000) ELSE 0 END AS commission
      FROM scoped_orders s
    )
    SELECT
      (SELECT COALESCE(SUM(entry_hits),0) FROM marketing_visits WHERE campaign_id=?1 AND created_at>=?2 AND created_at<?3) AS "entryHits",
      (SELECT COUNT(*) FROM marketing_visits WHERE campaign_id=?1 AND created_at>=?2 AND created_at<?3) AS visits,
      (SELECT COUNT(DISTINCT visitor_key_hash) FROM marketing_visits WHERE campaign_id=?1 AND created_at>=?2 AND created_at<?3) AS "uniqueVisitors",
      (SELECT COUNT(*) FROM marketing_account_attributions WHERE campaign_id=?1 AND attributed_at>=?2 AND attributed_at<?3) AS "attributedAccounts",
      (SELECT COUNT(*) FROM trial_cohort) AS "trialsStarted",
      (SELECT COUNT(*) FROM trial_cohort t WHERE EXISTS(
        SELECT 1 FROM marketing_order_attributions m JOIN qualified_orders q ON q.id=m.order_id
        WHERE m.campaign_id=?1 AND m.trial_order_id=t.trial_order_id
          AND q.account_id=t.account_id AND m.created_at>=t.trial_started_at)) AS "trialConversions",
      COUNT(DISTINCT account_id) FILTER(WHERE qualified) AS "paidSubscribers",
      COUNT(*) FILTER(WHERE qualified) AS "paidSubscriptions",
      COUNT(*) FILTER(WHERE qualified AND purchase_number=1 AND NOT converted) AS "directSubscriptions",
      COUNT(*) FILTER(WHERE qualified AND purchase_number=1 AND converted) AS "convertedSubscriptions",
      COUNT(*) FILTER(WHERE qualified AND purchase_number>1) AS "repeatSubscriptions",
      COUNT(*) FILTER(WHERE status='pending' AND NOT qualified) AS "pendingOrders",
      COUNT(*) FILTER(WHERE qualified AND refunded=captured) AS "fullyRefundedSubscriptions",
      COALESCE(SUM(discount_minor) FILTER(WHERE qualified),0) AS "discountMinor",
      COALESCE(SUM(captured),0) AS "capturedMinor",
      COALESCE(SUM(refunded),0) AS "refundedMinor",
      COALESCE(SUM(net_collected),0) AS "netCollectedMinor",
      COALESCE(SUM(pending_refund),0) AS "pendingRefundMinor",
      COALESCE(SUM(net_collected) FILTER(WHERE NOT qualified),0) AS "reviewCollectedMinor",
      COALESCE(SUM(commission),0) AS "pricedCommissionMinor",
      COALESCE(SUM(commission) FILTER(WHERE refund_review OR payment_review),0) AS "commissionOnHoldMinor",
      COUNT(*) FILTER(WHERE qualified AND revenue_share_bps_snapshot IS NULL) AS "unpricedSubscriptions"
    FROM scoped_commissions`).bind(campaignId, from, to).first<Record<string, unknown>>();
  const values = Object.fromEntries(numericFields.map(field => {
    const value = Number(row?.[field] ?? 0);
    if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('Marketing aggregate exceeds safe integer range');
    return [field, value];
  })) as Record<typeof numericFields[number], number>;
  return { ...values, from, to, currency: 'SAR',
    trialConversionPercent: values.trialsStarted ? Math.round(values.trialConversions / values.trialsStarted * 10000) / 100 : 0,
    commissionMinor: values.unpricedSubscriptions > 0 ? null : values.pricedCommissionMinor };
}
