CREATE TABLE public.ownership_transfers (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  family_id bigint NOT NULL,
  initiator_id bigint NOT NULL,
  successor_id bigint NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','accepted','declined','withdrawn','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  CHECK (initiator_id <> successor_id),
  CHECK ((status = 'pending') = (resolved_at IS NULL)),
  FOREIGN KEY (family_id, initiator_id) REFERENCES public.family_members (family_id, account_id),
  FOREIGN KEY (family_id, successor_id) REFERENCES public.family_members (family_id, account_id)
);

CREATE UNIQUE INDEX ownership_one_pending ON public.ownership_transfers (family_id)
  WHERE status='pending';
GRANT SELECT, INSERT (family_id, initiator_id, successor_id), UPDATE (status, resolved_at)
  ON public.ownership_transfers TO genealogy_api;
GRANT UPDATE (dissolved_at) ON public.families TO genealogy_api;

-- An offer belongs to this membership, not a future re-entry under the same account.
-- This also covers removal through the existing member-management endpoint.
CREATE FUNCTION public.cancel_departing_transfer() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE public.ownership_transfers SET status='cancelled', resolved_at=now()
    WHERE family_id=NEW.family_id AND status='pending'
      AND NEW.account_id IN (initiator_id, successor_id);
  RETURN NEW;
END;
$$;
CREATE TRIGGER cancel_departing_transfer
  AFTER UPDATE OF status ON public.family_members FOR EACH ROW
  WHEN (OLD.status='active' AND NEW.status='removed')
  EXECUTE FUNCTION public.cancel_departing_transfer();
