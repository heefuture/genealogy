ALTER TABLE public.invitations
  ADD COLUMN applicant_id bigint REFERENCES public.users(id),
  ADD COLUMN applicant_name varchar(16),
  ADD COLUMN note varchar(80),
  ADD COLUMN applied_at timestamptz,
  ADD COLUMN reviewer_id bigint,
  ADD COLUMN reason varchar(80),
  ADD FOREIGN KEY(family_id,reviewer_id) REFERENCES public.family_members(family_id,account_id),
  ADD CHECK (status NOT IN ('pending','approved','rejected') OR
    (applicant_id IS NOT NULL AND applicant_name IS NOT NULL AND applied_at IS NOT NULL)),
  ADD CHECK (status NOT IN ('approved','rejected') OR reviewer_id IS NOT NULL);
CREATE UNIQUE INDEX invitations_one_pending ON public.invitations(family_id,applicant_id)
  WHERE status='pending';
CREATE INDEX invitations_account ON public.invitations(applicant_id,applied_at DESC);
GRANT UPDATE(applicant_id,applicant_name,note,applied_at,reviewer_id,reason)
  ON public.invitations TO genealogy_api;

ALTER TABLE public.family_members ADD COLUMN removed_at timestamptz;
UPDATE public.family_members SET removed_at=now() WHERE status='removed';

-- A removed member must obtain a newly issued card, even if an older card was never claimed.
CREATE FUNCTION public.retire_approval() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status='active' AND NEW.status='removed' THEN
    NEW.removed_at=clock_timestamp();
    UPDATE public.invitations SET status='removed',updated_at=now()
      WHERE family_id=NEW.family_id AND applicant_id=NEW.account_id AND status='approved';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER member_retire_approval BEFORE UPDATE OF status ON public.family_members
  FOR EACH ROW EXECUTE FUNCTION public.retire_approval();
