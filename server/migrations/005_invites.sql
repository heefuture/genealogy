ALTER TABLE public.families ADD COLUMN dissolved_at timestamptz;

-- The code is given to the issuing device once. No raw code in
-- history or logs. The card carries only a join path and token. The row also serves as a one-use claim.
CREATE TABLE public.invitations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  family_id bigint NOT NULL,
  issuer_id bigint NOT NULL,
  request_id varchar(128) COLLATE "C" NOT NULL,
  token_hash bytea NOT NULL UNIQUE CHECK (octet_length(token_hash)=32),
  status text NOT NULL DEFAULT 'open' CHECK (status IN
    ('open','pending','approved','rejected','revoked','expired','removed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL CHECK (expires_at>created_at),
  UNIQUE(family_id,issuer_id,request_id),
  FOREIGN KEY(family_id,issuer_id) REFERENCES public.family_members(family_id,account_id)
);
CREATE INDEX invitations_family ON public.invitations(family_id,id DESC);
GRANT SELECT, INSERT (family_id,issuer_id,request_id,token_hash,expires_at),
  UPDATE (status,updated_at) ON public.invitations TO genealogy_api;
