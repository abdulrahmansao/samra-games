CREATE TABLE public.player_match_results (
  match_id uuid NOT NULL,
  player_id text NOT NULL,
  account_id text REFERENCES public.player_accounts(id) ON DELETE CASCADE,
  source_room_code text NOT NULL CHECK (source_room_code ~ '^[0-9]{6}$'),
  game_kind text NOT NULL CHECK (game_kind IN ('letters','quiz','hive','live','crime','jarimah','words','salfa','guess')),
  outcome text NOT NULL CHECK (outcome IN ('win','draw','loss','completed')),
  answer_attempts integer CHECK (answer_attempts >= 0),
  correct_answers integer CHECK (correct_answers >= 0),
  points integer,
  completed_at bigint NOT NULL CHECK (completed_at > 0),
  recorded_at bigint NOT NULL CHECK (recorded_at > 0),
  PRIMARY KEY (match_id, player_id),
  CHECK (answer_attempts IS NULL OR correct_answers IS NULL OR correct_answers <= answer_attempts)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.player_match_results TO service_role;
CREATE INDEX player_match_results_account_date
  ON public.player_match_results (account_id, completed_at DESC)
  WHERE account_id IS NOT NULL;
CREATE INDEX player_match_results_room_unclaimed
  ON public.player_match_results (source_room_code, player_id)
  WHERE account_id IS NULL;
ALTER TABLE public.player_match_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_match_results FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.player_match_results FROM PUBLIC, anon, authenticated;
COMMENT ON TABLE public.player_match_results IS 'Permanent server-authoritative per-player match statistics; room deletion must not delete results. Application recording is not yet connected.';