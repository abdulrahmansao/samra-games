-- Database-only StreamPay preparation. Transaction managed by Lovable.
DO $preflight$
DECLARE t text; c record;
BEGIN
  FOREACH t IN ARRAY ARRAY['player_accounts','account_admin_roles','subscription_orders','subscription_account_grants','subscription_audit'] LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      RAISE EXCEPTION 'Required existing table missing: %', t;
    END IF;
  END LOOP;
  FOR c IN SELECT * FROM (VALUES
    ('player_accounts','id','text'), ('subscription_orders','id','text'),
    ('subscription_orders','account_id','text'), ('subscription_orders','total_minor','integer'),
    ('subscription_orders','created_at','bigint'), ('subscription_account_grants','order_id','text')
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
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.subscription_account_grants'::regclass AND contype='u' AND conkey=ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='public.subscription_account_grants'::regclass AND attname='order_id')]::smallint[]) THEN
    RAISE EXCEPTION 'Expected UNIQUE(order_id) on subscription grants';
  END IF;
  FOREACH t IN ARRAY ARRAY['payment_gateway_settings','payment_attempts','payment_transactions','payment_webhook_events','payment_refund_requests'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      RAISE EXCEPTION 'Table already exists: %. Compare definitions; do not overwrite or rerun blindly', t;
    END IF;
  END LOOP;
END
$preflight$;

CREATE TABLE public.payment_gateway_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL DEFAULT 'streampay' CHECK (provider='streampay'),
  environment text NOT NULL UNIQUE CHECK (environment IN ('test','live')),
  enabled integer NOT NULL DEFAULT 0 CHECK (enabled IN (0,1)),
  organization_id uuid,
  branch_id uuid,
  public_origin text NOT NULL DEFAULT 'https://samra.example'
    CHECK (public_origin ~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?$'),
  checkout_mode text NOT NULL DEFAULT 'hosted' CHECK (checkout_mode='hosted'),
  checkout_title text NOT NULL DEFAULT 'ألعاب سمرة' CHECK (char_length(checkout_title) BETWEEN 1 AND 160),
  checkout_description text NOT NULL DEFAULT 'باقتك للّمة واللعب' CHECK (char_length(checkout_description)<=512),
  method_preferences jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(method_preferences)='object'),
  connection_verified_at bigint CHECK (connection_verified_at>0),
  apple_pay_verified_at bigint CHECK (apple_pay_verified_at>0),
  revision bigint NOT NULL DEFAULT 1 CHECK (revision>0),
  updated_by text REFERENCES public.player_accounts(id) ON DELETE SET NULL,
  updated_at bigint NOT NULL CHECK (updated_at>0),
  CHECK (enabled=0 OR (organization_id IS NOT NULL AND connection_verified_at IS NOT NULL))
);
REVOKE ALL ON TABLE public.payment_gateway_settings FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON TABLE public.payment_gateway_settings TO service_role;
ALTER TABLE public.payment_gateway_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_gateway_settings FORCE ROW LEVEL SECURITY;

CREATE TABLE public.payment_attempts (
  id uuid PRIMARY KEY,
  gateway_id uuid NOT NULL REFERENCES public.payment_gateway_settings(id),
  order_id text NOT NULL REFERENCES public.subscription_orders(id),
  idempotency_key text NOT NULL CHECK (char_length(idempotency_key) BETWEEN 8 AND 100),
  request_sha256 text NOT NULL CHECK (request_sha256 ~ '^[0-9a-f]{64}$'),
  expected_amount_minor integer NOT NULL CHECK (expected_amount_minor>0),
  currency text NOT NULL DEFAULT 'SAR' CHECK (currency='SAR'),
  status text NOT NULL DEFAULT 'created' CHECK (status IN
    ('created','creating','ready','pending','unknown','paid','failed','cancelled','expired','review')),
  provider_product_id uuid,
  provider_consumer_id uuid,
  provider_link_id uuid,
  checkout_url text CHECK (checkout_url IS NULL OR (char_length(checkout_url)<=2048 AND checkout_url LIKE 'https://%')),
  provider_link_status text CHECK (char_length(provider_link_status)<=80),
  link_closed_at bigint CHECK (link_closed_at>0),
  expires_at bigint CHECK (expires_at>0),
  creation_started_at bigint CHECK (creation_started_at>0),
  lease_token uuid,
  lease_expires_at bigint CHECK (lease_expires_at>0),
  next_reconcile_at bigint CHECK (next_reconcile_at>0),
  last_verified_at bigint CHECK (last_verified_at>0),
  last_error_code text CHECK (char_length(last_error_code)<=100),
  review_reason text CHECK (char_length(review_reason)<=500),
  created_at bigint NOT NULL CHECK (created_at>0),
  updated_at bigint NOT NULL CHECK (updated_at>=created_at),
  UNIQUE (order_id,idempotency_key),
  UNIQUE (gateway_id,provider_link_id),
  UNIQUE (id,gateway_id),
  CHECK ((lease_token IS NULL)=(lease_expires_at IS NULL)),
  CHECK (status NOT IN ('ready','pending','paid') OR provider_link_id IS NOT NULL),
  CHECK (status<>'ready' OR checkout_url IS NOT NULL),
  CHECK (status NOT IN ('failed','cancelled','expired') OR provider_link_id IS NULL OR link_closed_at IS NOT NULL)
);
REVOKE ALL ON TABLE public.payment_attempts FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON TABLE public.payment_attempts TO service_role;
ALTER TABLE public.payment_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_attempts FORCE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX payment_attempts_one_open_order ON public.payment_attempts(order_id)
  WHERE status IN ('created','creating','ready','pending','unknown','review');
CREATE INDEX payment_attempts_order_history ON public.payment_attempts(order_id,created_at DESC);
CREATE INDEX payment_attempts_reconcile ON public.payment_attempts(next_reconcile_at)
  WHERE status IN ('creating','ready','pending','unknown','review');

CREATE TABLE public.payment_transactions (
  id uuid PRIMARY KEY,
  gateway_id uuid NOT NULL REFERENCES public.payment_gateway_settings(id),
  attempt_id uuid NOT NULL,
  provider_payment_id uuid NOT NULL,
  provider_invoice_id uuid NOT NULL,
  provider_status text NOT NULL CHECK (char_length(provider_status) BETWEEN 1 AND 80),
  invoice_status text CHECK (char_length(invoice_status)<=80),
  amount_minor integer NOT NULL CHECK (amount_minor>0),
  captured_minor integer NOT NULL DEFAULT 0 CHECK (captured_minor BETWEEN 0 AND amount_minor),
  refunded_minor integer NOT NULL DEFAULT 0 CHECK (refunded_minor BETWEEN 0 AND captured_minor),
  currency text NOT NULL DEFAULT 'SAR' CHECK (currency='SAR'),
  payment_method text CHECK (char_length(payment_method)<=80),
  paid_at bigint CHECK (paid_at>0),
  verified_at bigint NOT NULL CHECK (verified_at>0),
  created_at bigint NOT NULL CHECK (created_at>0),
  updated_at bigint NOT NULL CHECK (updated_at>=created_at),
  FOREIGN KEY (attempt_id,gateway_id) REFERENCES public.payment_attempts(id,gateway_id),
  UNIQUE (gateway_id,provider_payment_id),
  UNIQUE (id,gateway_id)
);
REVOKE ALL ON TABLE public.payment_transactions FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON TABLE public.payment_transactions TO service_role;
ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions FORCE ROW LEVEL SECURITY;
CREATE INDEX payment_transactions_attempt ON public.payment_transactions(attempt_id);
CREATE INDEX payment_transactions_invoice ON public.payment_transactions(gateway_id,provider_invoice_id);
CREATE INDEX payment_transactions_date ON public.payment_transactions(gateway_id,created_at DESC);

CREATE TABLE public.payment_webhook_events (
  id uuid PRIMARY KEY,
  gateway_id uuid NOT NULL REFERENCES public.payment_gateway_settings(id),
  body_sha256 text NOT NULL CHECK (body_sha256 ~ '^[0-9a-f]{64}$'),
  event_type text NOT NULL CHECK (char_length(event_type) BETWEEN 1 AND 100),
  entity_type text NOT NULL CHECK (char_length(entity_type) BETWEEN 1 AND 80),
  entity_id uuid NOT NULL,
  provider_link_id uuid,
  provider_invoice_id uuid,
  provider_payment_id uuid,
  provider_refund_id uuid,
  attempt_id uuid,
  signature_at bigint NOT NULL CHECK (signature_at>0),
  event_at bigint CHECK (event_at>0),
  status text NOT NULL DEFAULT 'received' CHECK (status IN ('received','processing','processed','ignored','retry','review')),
  delivery_count integer NOT NULL DEFAULT 1 CHECK (delivery_count>0),
  processing_count integer NOT NULL DEFAULT 0 CHECK (processing_count>=0),
  lease_token uuid,
  lease_expires_at bigint CHECK (lease_expires_at>0),
  next_retry_at bigint CHECK (next_retry_at>0),
  last_error_code text CHECK (char_length(last_error_code)<=100),
  received_at bigint NOT NULL CHECK (received_at>0),
  last_received_at bigint NOT NULL CHECK (last_received_at>=received_at),
  processed_at bigint CHECK (processed_at>0),
  FOREIGN KEY (attempt_id,gateway_id) REFERENCES public.payment_attempts(id,gateway_id),
  UNIQUE (gateway_id,body_sha256),
  CHECK ((lease_token IS NULL)=(lease_expires_at IS NULL)),
  CHECK (status NOT IN ('processed','ignored') OR processed_at IS NOT NULL)
);
REVOKE ALL ON TABLE public.payment_webhook_events FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON TABLE public.payment_webhook_events TO service_role;
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_webhook_events FORCE ROW LEVEL SECURITY;
CREATE INDEX payment_webhook_events_queue ON public.payment_webhook_events(status,next_retry_at,received_at);
CREATE INDEX payment_webhook_events_entity ON public.payment_webhook_events(gateway_id,entity_id,received_at DESC);

CREATE TABLE public.payment_refund_requests (
  id uuid PRIMARY KEY,
  gateway_id uuid NOT NULL REFERENCES public.payment_gateway_settings(id),
  transaction_id uuid NOT NULL,
  idempotency_key text NOT NULL CHECK (char_length(idempotency_key) BETWEEN 8 AND 100),
  request_sha256 text NOT NULL CHECK (request_sha256 ~ '^[0-9a-f]{64}$'),
  amount_minor integer NOT NULL CHECK (amount_minor>0),
  currency text NOT NULL DEFAULT 'SAR' CHECK (currency='SAR'),
  reason text NOT NULL CHECK (reason IN ('REQUESTED_BY_CUSTOMER','DUPLICATE','FRAUDULENT','OTHER')),
  note text NOT NULL CHECK (char_length(note) BETWEEN 2 AND 500),
  requested_by text REFERENCES public.player_accounts(id) ON DELETE SET NULL,
  provider_refund_id uuid,
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','submitting','unknown','succeeded','failed','cancelled','review')),
  provider_refunded_before_minor integer NOT NULL CHECK (provider_refunded_before_minor>=0),
  entitlement_action text NOT NULL DEFAULT 'review' CHECK (entitlement_action IN ('review','keep','adjusted')),
  entitlement_reviewed_by text REFERENCES public.player_accounts(id) ON DELETE SET NULL,
  entitlement_reviewed_at bigint CHECK (entitlement_reviewed_at>0),
  lease_token uuid,
  lease_expires_at bigint CHECK (lease_expires_at>0),
  next_reconcile_at bigint CHECK (next_reconcile_at>0),
  last_error_code text CHECK (char_length(last_error_code)<=100),
  requested_at bigint NOT NULL CHECK (requested_at>0),
  updated_at bigint NOT NULL CHECK (updated_at>=requested_at),
  completed_at bigint CHECK (completed_at>0),
  FOREIGN KEY (transaction_id,gateway_id) REFERENCES public.payment_transactions(id,gateway_id),
  UNIQUE (gateway_id,idempotency_key),
  UNIQUE (gateway_id,provider_refund_id),
  CHECK ((lease_token IS NULL)=(lease_expires_at IS NULL)),
  CHECK (status<>'succeeded' OR completed_at IS NOT NULL),
  CHECK (entitlement_action='review' OR entitlement_reviewed_at IS NOT NULL)
);
REVOKE ALL ON TABLE public.payment_refund_requests FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON TABLE public.payment_refund_requests TO service_role;
ALTER TABLE public.payment_refund_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_refund_requests FORCE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX payment_refund_requests_one_open ON public.payment_refund_requests(transaction_id)
  WHERE status IN ('requested','submitting','unknown','review');
CREATE INDEX payment_refund_requests_transaction ON public.payment_refund_requests(transaction_id,requested_at DESC);