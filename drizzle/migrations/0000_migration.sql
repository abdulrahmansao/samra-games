-- Samra platform schema (ported from D1/SQLite). All access goes through server code using the service role.
CREATE TABLE public.platform (id text PRIMARY KEY, owner_id text NOT NULL, document text NOT NULL, revision integer NOT NULL DEFAULT 1, updated_at text NOT NULL, content_version integer NOT NULL DEFAULT 0, last_mutation text NOT NULL DEFAULT '', import_summary text NOT NULL DEFAULT '{}');
CREATE TABLE public.auth_limits (id text PRIMARY KEY, count integer NOT NULL, expires_at bigint NOT NULL);
CREATE TABLE public.player_accounts (id text PRIMARY KEY, name text NOT NULL, phone text NOT NULL UNIQUE, salt text NOT NULL, password_hash text NOT NULL, iterations integer NOT NULL, created_at text NOT NULL, last_login_at text NOT NULL, status text NOT NULL DEFAULT 'active', status_reason text NOT NULL DEFAULT '', phone_verified_at text);
CREATE INDEX player_accounts_by_status ON public.player_accounts (status, created_at);
CREATE TABLE public.player_logins (token_hash text PRIMARY KEY, account_id text NOT NULL REFERENCES public.player_accounts(id), expires_at bigint NOT NULL, created_at text NOT NULL DEFAULT '');
CREATE INDEX player_logins_by_account ON public.player_logins (account_id, expires_at);
CREATE TABLE public.player_saves (owner_id text NOT NULL, save_key text NOT NULL, data text, revision integer NOT NULL, mutation_id text NOT NULL, title text NOT NULL, game text NOT NULL, finished integer NOT NULL, updated_at text NOT NULL, PRIMARY KEY (owner_id, save_key));
CREATE INDEX player_saves_by_date ON public.player_saves (owner_id, updated_at);
CREATE TABLE public.game_rooms (code text PRIMARY KEY, kind text NOT NULL, host_id text NOT NULL, title text NOT NULL, state_json text NOT NULL, seats_json text NOT NULL DEFAULT '{}', revision integer NOT NULL DEFAULT 1, last_mutation text NOT NULL DEFAULT '', created_at text NOT NULL, updated_at text NOT NULL, archive_of text);
CREATE INDEX game_rooms_host_date ON public.game_rooms (host_id, updated_at);
CREATE TABLE public.room_presence (code text NOT NULL, player_id text NOT NULL, last_seen bigint NOT NULL, PRIMARY KEY (code, player_id));
CREATE TABLE public.subscription_plans (id text PRIMARY KEY, name text NOT NULL, description text NOT NULL, duration_minutes integer NOT NULL CHECK (duration_minutes > 0), price_minor integer NOT NULL CHECK (price_minor >= 0), currency text NOT NULL DEFAULT 'SAR' CHECK (currency = 'SAR'), enabled integer NOT NULL DEFAULT 1, is_trial integer NOT NULL DEFAULT 0, sort_order integer NOT NULL DEFAULT 0, updated_at bigint NOT NULL);
INSERT INTO public.subscription_plans VALUES
('trial12h','تجربة سمرة','كل الألعاب لمدة ١٢ ساعة، مرة واحدة لكل رقم جوال.',720,0,'SAR',1,1,0,0),
('day','سمرة يوم','كل الألعاب لمدة ٢٤ ساعة من التفعيل.',1440,0,'SAR',1,0,1,0),
('month','سمرة شهر','كل الألعاب لمدة ٣٠ يومًا من التفعيل.',43200,0,'SAR',1,0,2,0);
CREATE TABLE public.subscription_coupons (id text PRIMARY KEY, code text NOT NULL UNIQUE, percent_off integer NOT NULL CHECK (percent_off BETWEEN 0 AND 100), enabled integer NOT NULL DEFAULT 1, expires_at bigint, max_redemptions integer CHECK (max_redemptions IS NULL OR max_redemptions > 0), created_at bigint NOT NULL, updated_at bigint NOT NULL);
CREATE TABLE public.subscription_orders (id text PRIMARY KEY, account_id text NOT NULL, phone text NOT NULL, idempotency_key text NOT NULL, plan_id text NOT NULL, plan_name text NOT NULL, duration_minutes integer NOT NULL, price_minor integer NOT NULL, discount_percent integer NOT NULL DEFAULT 0, discount_minor integer NOT NULL DEFAULT 0, total_minor integer NOT NULL, donation_minor integer NOT NULL, currency text NOT NULL DEFAULT 'SAR', coupon_id text, coupon_code text, status text NOT NULL CHECK (status IN ('pending','active','cancelled','revoked')), created_at bigint NOT NULL, activated_at bigint, updated_at bigint NOT NULL, decision_by text, decision_id text, reason text NOT NULL DEFAULT '', UNIQUE (account_id, idempotency_key));
CREATE INDEX subscription_orders_phone ON public.subscription_orders (phone, created_at);
CREATE INDEX subscription_orders_coupon ON public.subscription_orders (coupon_id, status);
CREATE TABLE public.subscription_trial_claims (phone text PRIMARY KEY, account_id text NOT NULL, order_id text NOT NULL UNIQUE, claimed_at bigint NOT NULL);
CREATE TABLE public.subscription_entitlements (phone text PRIMARY KEY, expires_at bigint NOT NULL, updated_at bigint NOT NULL);
CREATE TABLE public.subscription_grants (order_id text PRIMARY KEY, phone text NOT NULL, starts_at bigint NOT NULL, expires_at bigint NOT NULL, revoked_at bigint, created_at bigint NOT NULL);
CREATE INDEX subscription_grants_phone ON public.subscription_grants (phone, expires_at);
CREATE TABLE public.subscription_audit (id text PRIMARY KEY, actor_id text NOT NULL, action text NOT NULL, target text NOT NULL, details text NOT NULL, created_at bigint NOT NULL);
CREATE TABLE public.account_events (id text PRIMARY KEY, account_id text NOT NULL, actor_id text NOT NULL, action text NOT NULL, reason text NOT NULL DEFAULT '', created_at text NOT NULL);
CREATE INDEX account_events_by_account ON public.account_events (account_id, created_at);

-- Server-only: no browser access at all. RLS on with no policies = locked for anon/authenticated.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['platform','auth_limits','player_accounts','player_logins','player_saves','game_rooms','room_presence','subscription_plans','subscription_coupons','subscription_orders','subscription_trial_claims','subscription_entitlements','subscription_grants','subscription_audit','account_events'] LOOP
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

-- SQLite-compatible JSON helpers used by the ported queries.
CREATE OR REPLACE FUNCTION public.json_extract(doc text, path text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT (doc::jsonb) #>> string_to_array(nullif(regexp_replace(path, '^\$\.?', ''), ''), '.')
$$;
CREATE OR REPLACE FUNCTION public.json_array_length(doc text, path text) RETURNS integer LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN jsonb_typeof(v) = 'array' THEN jsonb_array_length(v) END
  FROM (SELECT (doc::jsonb) #> string_to_array(nullif(regexp_replace(path, '^\$\.?', ''), ''), '.') AS v) s
$$;
CREATE OR REPLACE FUNCTION public.json_each(doc text, path text DEFAULT '$') RETURNS TABLE(key text, value text) LANGUAGE sql IMMUTABLE AS $$
  WITH s AS (SELECT coalesce((doc::jsonb) #> string_to_array(nullif(regexp_replace(path, '^\$\.?', ''), ''), '.'), (doc::jsonb)) AS v)
  SELECT e.key, e.value::text FROM s, jsonb_each(CASE WHEN jsonb_typeof(s.v)='object' THEN s.v ELSE '{}'::jsonb END) e
  UNION ALL
  SELECT (a.ord - 1)::text, a.value::text FROM s, jsonb_array_elements(CASE WHEN jsonb_typeof(s.v)='array' THEN s.v ELSE '[]'::jsonb END) WITH ORDINALITY a(value, ord)
$$;
CREATE OR REPLACE FUNCTION public.instr(haystack text, needle text) RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT strpos(haystack, needle) $$;

-- Executes a batch of already-parameterised statements in ONE transaction (D1 batch semantics).
-- Callable only by the server's service role.
CREATE OR REPLACE FUNCTION public.samra_exec(stmts jsonb) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE s jsonb; out jsonb := '[]'::jsonb; rows jsonb; n integer;
BEGIN
  FOR s IN SELECT * FROM jsonb_array_elements(stmts) LOOP
    IF (s->>'mode') = 'rows' THEN
      EXECUTE format('WITH t AS (%s) SELECT coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) FROM t', s->>'sql') INTO rows;
      out := out || jsonb_build_array(jsonb_build_object('rows', rows, 'changes', jsonb_array_length(rows)));
    ELSE
      EXECUTE s->>'sql';
      GET DIAGNOSTICS n = ROW_COUNT;
      out := out || jsonb_build_array(jsonb_build_object('rows', '[]'::jsonb, 'changes', n));
    END IF;
  END LOOP;
  RETURN out;
END $$;
REVOKE ALL ON FUNCTION public.samra_exec(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.samra_exec(jsonb) TO service_role;