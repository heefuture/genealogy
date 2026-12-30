-- An earlier ticket cannot be revived by removing and later re-adding the same editor.
CREATE FUNCTION public.cancel_editor_uploads() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  WITH cancelled AS (
    UPDATE public.photo_batches SET state='cancelled'
    WHERE family_id=NEW.family_id AND account_id=NEW.account_id AND state='pending' RETURNING id
  )
  UPDATE public.person_photos SET state='retired',retired_at=now()
    WHERE batch_id IN (SELECT id FROM cancelled) AND state IN ('reserved','checked');
  RETURN NEW;
END $$;
CREATE TRIGGER photo_editor_lost AFTER UPDATE OF role,status ON public.family_members
  FOR EACH ROW WHEN (OLD.status='active' AND OLD.role IN ('editor','owner')
    AND (NEW.status<>'active' OR NEW.role='member')) EXECUTE FUNCTION public.cancel_editor_uploads();
CREATE INDEX photo_batches_rate ON public.photo_batches(account_id,consent_at DESC);
