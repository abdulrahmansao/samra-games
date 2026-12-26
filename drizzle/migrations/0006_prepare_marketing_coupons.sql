SELECT pg_advisory_xact_lock(hashtext('samra-marketing-preparation-v1'));

DO $preflight$
DECLARE c record; t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['player_accounts','account_admin_roles','subscription_coupons','subscription_plans','subscription_orders','subscription_account_trials','payment_attempts','payment_transactions','payment_gateway_settings'] LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      RAISE EXCEPTION 'Required existing table missing: %', t;
    END IF;
  END LOOP;
  FOR c IN SELECT * FROM (VALUES
    ('player_accounts','id','text'), ('subscription_coupons','id','text'),
    ('subscription_coupons','code','text'), ('subscription_coupons','max_redemptions','integer'),
    ('subscription_plans','id','text'), ('subscription_plans','is_trial','integer'),
    ('subscription_orders','id','text'), ('subscription_orders','account_id','text'),
    ('subscription_orders','coupon_id','text'), ('subscription_orders','total_minor','integer'),
    ('subscription_orders','created_at','bigint'), ('subscription_account_trials','order_id','text'),
    ('subscription_account_trials','claimed_at','bigint'), ('payment_attempts','order_id','text'),
    ('payment_transactions','captured_minor','integer'), ('payment_transactions','refunded_minor','integer')
  ) AS required(table_name,column_name,data_type) LOOP
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns s
      WHERE s.table_schema='public' AND s.table_name=c.table_name
        AND s.column_name=c.column_name AND s.data_type=c.data_type) THEN
      RAISE EXCEPTION 'Unexpected definition: %.% expected %', c.table_name,c.column_name,c.data_type;
    END IF;
  END LOOP;
  IF (SELECT count(*) FROM public.account_admin_roles r
      JOIN public.player_accounts a ON a.id=r.account_id
      WHERE r.role='owner' AND r.revoked_at IS NULL AND a.status='active') <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one existing active owner; do not create or replace an owner';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role' AND (rolbypassrls OR rolsuper))
    OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon')
    OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
    RAISE EXCEPTION 'Expected Lovable server/browser roles and server RLS bypass';
  END IF;
  IF to_regprocedure('public.samra_exec(jsonb)') IS NULL THEN
    RAISE EXCEPTION 'Expected existing server-only samra_exec(jsonb)';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public'
    AND table_name='subscription_coupons' AND column_name IN ('eligible_plan_ids','max_redemptions_per_account')) THEN
    RAISE EXCEPTION 'Marketing coupon columns already exist; compare definitions before retrying';
  END IF;
  FOREACH t IN ARRAY ARRAY['marketing_campaigns','marketing_visits','marketing_account_attributions','marketing_order_attributions'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      RAISE EXCEPTION 'Table already exists: %. Compare definitions; do not overwrite', t;
    END IF;
  END LOOP;
END
$preflight$;

ALTER TABLE public.subscription_coupons
  ADD COLUMN eligible_plan_ids text[] DEFAULT NULL,
  ADD COLUMN max_redemptions_per_account integer DEFAULT NULL,
  ADD CONSTRAINT subscription_coupons_eligible_plans_check CHECK (
    eligible_plan_ids IS NULL OR (
      array_ndims(eligible_plan_ids)=1 AND cardinality(eligible_plan_ids) BETWEEN 1 AND 100
      AND array_position(eligible_plan_ids,NULL) IS NULL
    )
  ),
  ADD CONSTRAINT subscription_coupons_per_account_check CHECK (
    max_redemptions_per_account IS NULL OR max_redemptions_per_account BETWEEN 1 AND 1000000
  );
CREATE INDEX subscription_orders_coupon_account_usage
  ON public.subscription_orders(coupon_id,account_id,status,created_at) WHERE coupon_id IS NOT NULL;

CREATE TABLE public.marketing_campaigns (
  id text PRIMARY KEY,
  coupon_id text NOT NULL UNIQUE REFERENCES public.subscription_coupons(id) ON DELETE RESTRICT,
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9_-]{1,79}$'),
  partner_name text NOT NULL CHECK (char_length(btrim(partner_name)) BETWEEN 1 AND 100),
  enabled integer NOT NULL DEFAULT 0 CHECK (enabled IN (0,1)),
  revenue_share_bps integer CHECK (revenue_share_bps BETWEEN 0 AND 10000),
  attribution_days integer NOT NULL DEFAULT 30 CHECK (attribution_days BETWEEN 1 AND 90),
  dashboard_token_hash text UNIQUE CHECK (dashboard_token_hash ~ '^[0-9a-f]{64}$'),
  dashboard_token_expires_at bigint,
  revision bigint NOT NULL DEFAULT 1 CHECK (revision>0),
  created_by text REFERENCES public.player_accounts(id) ON DELETE SET NULL,
  created_at bigint NOT NULL CHECK (created_at>0),
  updated_at bigint NOT NULL CHECK (updated_at>=created_at),
  CHECK ((dashboard_token_hash IS NULL AND dashboard_token_expires_at IS NULL)
    OR (dashboard_token_hash IS NOT NULL AND dashboard_token_expires_at IS NOT NULL AND dashboard_token_expires_at>created_at))
);

CREATE TABLE public.marketing_visits (
  id text PRIMARY KEY,
  campaign_id text NOT NULL REFERENCES public.marketing_campaigns(id) ON DELETE RESTRICT,
  visitor_key_hash text NOT NULL CHECK (visitor_key_hash ~ '^[0-9a-f]{64}$'),
  session_bucket bigint NOT NULL CHECK (session_bucket>=0),
  entry_hits integer NOT NULL DEFAULT 1 CHECK (entry_hits BETWEEN 1 AND 1000000000),
  created_at bigint NOT NULL CHECK (created_at>0),
  last_seen_at bigint NOT NULL CHECK (last_seen_at>=created_at),
  UNIQUE(campaign_id,visitor_key_hash,session_bucket)
);
CREATE INDEX marketing_visits_campaign_date ON public.marketing_visits(campaign_id,created_at);

CREATE TABLE public.marketing_account_attributions (
  account_id text PRIMARY KEY REFERENCES public.player_accounts(id) ON DELETE CASCADE,
  campaign_id text NOT NULL REFERENCES public.marketing_campaigns(id) ON DELETE RESTRICT,
  visit_id text REFERENCES public.marketing_visits(id) ON DELETE SET NULL,
  attributed_at bigint NOT NULL CHECK (attributed_at>0),
  expires_at bigint NOT NULL CHECK (expires_at>attributed_at),
  trial_order_id text UNIQUE REFERENCES public.subscription_orders(id) ON DELETE SET NULL,
  trial_started_at bigint CHECK (trial_started_at>=attributed_at)
);
CREATE INDEX marketing_accounts_campaign_date ON public.marketing_account_attributions(campaign_id,attributed_at);

CREATE TABLE public.marketing_order_attributions (
  order_id text PRIMARY KEY REFERENCES public.subscription_orders(id) ON DELETE RESTRICT,
  campaign_id text NOT NULL REFERENCES public.marketing_campaigns(id) ON DELETE RESTRICT,
  source text NOT NULL CHECK (source IN ('code','link','account')),
  visit_id text REFERENCES public.marketing_visits(id) ON DELETE SET NULL,
  trial_order_id text REFERENCES public.subscription_orders(id) ON DELETE SET NULL,
  partner_name_snapshot text NOT NULL CHECK (char_length(partner_name_snapshot) BETWEEN 1 AND 100),
  campaign_slug_snapshot text NOT NULL,
  coupon_code_snapshot text NOT NULL,
  revenue_share_bps_snapshot integer CHECK (revenue_share_bps_snapshot BETWEEN 0 AND 10000),
  commission_basis text NOT NULL DEFAULT 'net_collected_after_refunds'
    CHECK (commission_basis='net_collected_after_refunds'),
  created_at bigint NOT NULL CHECK (created_at>0)
);
CREATE INDEX marketing_orders_campaign_date ON public.marketing_order_attributions(campaign_id,created_at);
CREATE INDEX marketing_orders_trial ON public.marketing_order_attributions(trial_order_id) WHERE trial_order_id IS NOT NULL;

DO $security$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['marketing_campaigns','marketing_visits','marketing_account_attributions','marketing_order_attributions'] LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC,anon,authenticated',t);
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON TABLE public.%I TO service_role',t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',t);
  END LOOP;
END
$security$;