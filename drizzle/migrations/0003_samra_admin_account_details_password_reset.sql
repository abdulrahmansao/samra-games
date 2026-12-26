ALTER TABLE public.player_accounts ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;
ALTER TABLE public.player_accounts ADD COLUMN IF NOT EXISTS admin_notes text NOT NULL DEFAULT '';
COMMENT ON COLUMN public.player_accounts.must_change_password IS 'Admin-issued temporary password must be replaced before account activity.';
COMMENT ON COLUMN public.player_accounts.admin_notes IS 'Private administrative notes; never returned through player-facing account APIs.';