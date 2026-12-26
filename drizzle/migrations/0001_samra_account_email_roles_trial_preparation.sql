-- Database-only preparation from samra-lovable-database-request.txt.
-- Transaction is managed by the migration tool; no application or login changes.
DO $preflight$
BEGIN
  IF (SELECT count(*) FROM public.player_accounts
      WHERE phone = '+000000000000' AND status = 'active') <> 1 THEN
    RAISE EXCEPTION 'Expected one existing active owner account. Verify the owner account before email migration.';
  END IF;
END
$preflight$;

ALTER TABLE public.player_accounts ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE public.player_accounts ADD COLUMN IF NOT EXISTS email_verified_at text;
ALTER TABLE public.player_accounts ALTER COLUMN phone DROP NOT NULL;
ALTER TABLE public.player_accounts ALTER COLUMN salt DROP NOT NULL;
ALTER TABLE public.player_accounts ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE public.player_accounts ALTER COLUMN iterations DROP NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS player_accounts_email_unique
  ON public.player_accounts (lower(btrim(email))) WHERE email IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.account_admin_roles (
  account_id text PRIMARY KEY REFERENCES public.player_accounts(id),
  role text NOT NULL CHECK (role IN ('owner','admin')),
  granted_by text NOT NULL REFERENCES public.player_accounts(id),
  granted_at bigint NOT NULL,
  revoked_at bigint
);
REVOKE ALL ON TABLE public.account_admin_roles FROM PUBLIC,anon,authenticated;
GRANT ALL ON TABLE public.account_admin_roles TO service_role;
ALTER TABLE public.account_admin_roles ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX IF NOT EXISTS account_admin_roles_one_owner
  ON public.account_admin_roles (role)
  WHERE role = 'owner' AND revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS account_admin_roles_active
  ON public.account_admin_roles (role,granted_at) WHERE revoked_at IS NULL;

INSERT INTO public.account_admin_roles (account_id,role,granted_by,granted_at)
SELECT a.id,'owner',a.id,floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint
FROM public.player_accounts a
WHERE a.phone = '+000000000000' AND a.status = 'active'
  AND NOT EXISTS (
    SELECT 1 FROM public.account_admin_roles r
    WHERE r.role = 'owner' AND r.revoked_at IS NULL
  )
ON CONFLICT (account_id) DO NOTHING;

DO $owner_check$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.account_admin_roles r
    JOIN public.player_accounts a ON a.id = r.account_id
    WHERE r.role = 'owner' AND r.revoked_at IS NULL
      AND a.phone = '+000000000000' AND a.status = 'active'
  ) THEN
    RAISE EXCEPTION 'Existing administrator roles conflict with the configured owner. Reconcile before migration.';
  END IF;
END
$owner_check$;

CREATE TABLE IF NOT EXISTS public.email_otp_challenges (
  id text PRIMARY KEY,
  email text NOT NULL CHECK (
    email = lower(btrim(email)) AND char_length(email) BETWEEN 3 AND 254
  ),
  account_id text REFERENCES public.player_accounts(id),
  purpose text NOT NULL CHECK (purpose IN ('login','link-email')),
  code_digest text NOT NULL CHECK (code_digest ~ '^[0-9a-f]{64}$'),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 1 AND 10),
  delivery_status text NOT NULL DEFAULT 'pending'
    CHECK (delivery_status IN ('pending','sent','failed')),
  created_at bigint NOT NULL,
  sent_at bigint,
  expires_at bigint NOT NULL,
  consumed_at bigint,
  CHECK (expires_at > created_at),
  CHECK (purpose <> 'link-email' OR account_id IS NOT NULL)
);
REVOKE ALL ON TABLE public.email_otp_challenges FROM PUBLIC,anon,authenticated;
GRANT ALL ON TABLE public.email_otp_challenges TO service_role;
ALTER TABLE public.email_otp_challenges ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS email_otp_challenges_expiry
  ON public.email_otp_challenges (expires_at);
CREATE INDEX IF NOT EXISTS email_otp_challenges_email_created
  ON public.email_otp_challenges (email,created_at);

DO $preflight$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.subscription_trial_claims t
    LEFT JOIN public.player_accounts a ON a.id = t.account_id
    LEFT JOIN public.subscription_orders o ON o.id = t.order_id
    LEFT JOIN public.subscription_grants g ON g.order_id = t.order_id
    WHERE a.id IS NULL OR o.id IS NULL OR g.order_id IS NULL
       OR o.account_id <> t.account_id
       OR g.phone IS DISTINCT FROM t.phone
       OR o.phone IS DISTINCT FROM t.phone
       OR a.phone IS DISTINCT FROM t.phone
  ) THEN
    RAISE EXCEPTION 'A legacy trial claim has a missing or inconsistent account/order/grant; reconcile before migration.';
  END IF;
  IF EXISTS (
    SELECT account_id
    FROM public.subscription_trial_claims
    GROUP BY account_id
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Multiple legacy trial claims belong to one account; reconcile before migration.';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.subscription_grants g
    LEFT JOIN public.subscription_orders o ON o.id = g.order_id
    LEFT JOIN public.player_accounts a ON a.id = o.account_id
    WHERE o.id IS NULL OR a.id IS NULL
       OR g.phone IS DISTINCT FROM o.phone
       OR g.phone IS DISTINCT FROM a.phone
  ) THEN
    RAISE EXCEPTION 'A legacy subscription grant has a missing or inconsistent account/order; reconcile before migration.';
  END IF;
END
$preflight$;

ALTER TABLE public.subscription_orders ALTER COLUMN phone DROP NOT NULL;

CREATE TABLE IF NOT EXISTS public.subscription_account_grants (
  id text PRIMARY KEY,
  account_id text NOT NULL REFERENCES public.player_accounts(id),
  order_id text UNIQUE REFERENCES public.subscription_orders(id),
  idempotency_key text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('order', 'admin')),
  starts_at bigint NOT NULL,
  expires_at bigint,
  revoked_at bigint,
  created_at bigint NOT NULL,
  created_by text REFERENCES public.player_accounts(id),
  reason text NOT NULL DEFAULT '',
  UNIQUE (account_id, idempotency_key),
  CHECK (expires_at IS NULL OR expires_at > starts_at),
  CHECK (kind = 'admin' OR (order_id IS NOT NULL AND expires_at IS NOT NULL))
);
REVOKE ALL ON TABLE public.subscription_account_grants FROM PUBLIC,anon,authenticated;
GRANT ALL ON TABLE public.subscription_account_grants TO service_role;
ALTER TABLE public.subscription_account_grants ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS subscription_account_grants_active
  ON public.subscription_account_grants(account_id, expires_at)
  WHERE revoked_at IS NULL;

INSERT INTO public.subscription_account_grants
  (id, account_id, order_id, idempotency_key, kind, starts_at,
   expires_at, revoked_at, created_at, created_by, reason)
SELECT
  'legacy:' || g.order_id, o.account_id, g.order_id, 'legacy:' || g.order_id,
  CASE WHEN o.plan_id = 'admin' THEN 'admin' ELSE 'order' END,
  g.starts_at, g.expires_at,
  COALESCE(g.revoked_at, CASE WHEN o.status = 'revoked' THEN o.updated_at END),
  g.created_at, NULL, o.reason
FROM public.subscription_grants g
JOIN public.subscription_orders o ON o.id = g.order_id
LEFT JOIN public.subscription_plans p ON p.id = o.plan_id
WHERE COALESCE(p.is_trial, 0) = 0 AND o.plan_id <> 'trial12h'
ON CONFLICT (order_id) DO UPDATE
  SET revoked_at = COALESCE(public.subscription_account_grants.revoked_at, EXCLUDED.revoked_at)
  WHERE public.subscription_account_grants.id = EXCLUDED.id;

CREATE TABLE IF NOT EXISTS public.subscription_account_trials (
  account_id text PRIMARY KEY REFERENCES public.player_accounts(id),
  order_id text NOT NULL UNIQUE REFERENCES public.subscription_orders(id),
  claimed_at bigint NOT NULL,
  starts_at bigint NOT NULL,
  expires_at bigint NOT NULL,
  revoked_at bigint,
  CHECK (expires_at > starts_at)
);
REVOKE ALL ON TABLE public.subscription_account_trials FROM PUBLIC,anon,authenticated;
GRANT ALL ON TABLE public.subscription_account_trials TO service_role;
ALTER TABLE public.subscription_account_trials ENABLE ROW LEVEL SECURITY;
INSERT INTO public.subscription_account_trials
  (account_id, order_id, claimed_at, starts_at, expires_at, revoked_at)
SELECT
  t.account_id, t.order_id, t.claimed_at, g.starts_at, g.expires_at,
  COALESCE(g.revoked_at, CASE WHEN o.status = 'revoked' THEN o.updated_at END)
FROM public.subscription_trial_claims t
JOIN public.subscription_orders o ON o.id = t.order_id
JOIN public.subscription_grants g ON g.order_id = t.order_id
ON CONFLICT (account_id) DO UPDATE
  SET revoked_at = COALESCE(public.subscription_account_trials.revoked_at, EXCLUDED.revoked_at)
  WHERE public.subscription_account_trials.order_id = EXCLUDED.order_id;

CREATE TABLE IF NOT EXISTS public.subscription_game_trial_uses (
  account_id text NOT NULL REFERENCES public.subscription_account_trials(account_id),
  game_kind text NOT NULL CHECK (
    game_kind IN ('crime','live','quiz','jarimah','words','letters','hive','salfa','guess')
  ),
  slot smallint NOT NULL,
  attempt_id text NOT NULL,
  room_code text,
  started_at bigint NOT NULL,
  PRIMARY KEY (account_id, game_kind, slot),
  UNIQUE (account_id, game_kind, attempt_id),
  CHECK (
    (game_kind IN ('crime','jarimah') AND slot BETWEEN 1 AND 3)
    OR (game_kind NOT IN ('crime','jarimah') AND slot = 1)
  )
);
REVOKE ALL ON TABLE public.subscription_game_trial_uses FROM PUBLIC,anon,authenticated;
GRANT ALL ON TABLE public.subscription_game_trial_uses TO service_role;
ALTER TABLE public.subscription_game_trial_uses ENABLE ROW LEVEL SECURITY;