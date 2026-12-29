ALTER TABLE public.users ADD COLUMN last_login_at timestamptz;

-- Only a digest of a random application token is stored. WeChat codes and
-- session keys are never saved. A user can log out of one device independently.
CREATE TABLE public.sessions (
  token_hash bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),
  account_id bigint NOT NULL REFERENCES public.users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL CHECK (expires_at > created_at)
);
CREATE INDEX sessions_expiry ON public.sessions (expires_at);
CREATE INDEX sessions_account ON public.sessions (account_id);
GRANT SELECT (id, app_id, open_id), INSERT (app_id, open_id, last_login_at),
  UPDATE (last_login_at) ON public.users TO genealogy_api;
GRANT SELECT, INSERT, DELETE ON public.sessions TO genealogy_api;
