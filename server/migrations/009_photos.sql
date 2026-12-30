-- A grant covers one batch on one person. A file can never change person or family.
ALTER TABLE public.persons ADD COLUMN photo_version bigint NOT NULL DEFAULT 1 CHECK (photo_version>0);
GRANT UPDATE (photo_version) ON public.persons TO genealogy_api;

CREATE TABLE public.photo_batches (
  id uuid PRIMARY KEY,
  family_id bigint NOT NULL,
  person_id bigint NOT NULL,
  account_id bigint NOT NULL,
  request_id varchar(128) COLLATE "C" NOT NULL,
  album_version bigint NOT NULL CHECK (album_version>0),
  person_version bigint NOT NULL CHECK (person_version>0),
  quantity smallint NOT NULL CHECK (quantity BETWEEN 1 AND 9),
  source text NOT NULL CHECK (source IN ('self','family','archive')),
  scope text NOT NULL CHECK (scope IN ('editors','members')),
  purpose text NOT NULL DEFAULT 'person_gallery_and_avatar' CHECK (purpose='person_gallery_and_avatar'),
  consent_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now()+interval '10 minutes',
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','complete','cancelled')),
  UNIQUE (family_id,person_id,id),
  UNIQUE (account_id,request_id),
  FOREIGN KEY (family_id,person_id) REFERENCES public.persons (family_id,id),
  FOREIGN KEY (family_id,account_id) REFERENCES public.family_members (family_id,account_id)
);
CREATE INDEX pending_photos ON public.photo_batches(expires_at) WHERE state='pending';

-- Reserve keys before writing any bytes. Rows double as a durable deletion queue.
CREATE TABLE public.person_photos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  family_id bigint NOT NULL,
  person_id bigint NOT NULL,
  batch_id uuid NOT NULL,
  slot smallint NOT NULL CHECK (slot BETWEEN 0 AND 8),
  storage_key uuid NOT NULL UNIQUE,
  state text NOT NULL DEFAULT 'reserved' CHECK (state IN ('reserved','checked','visible','retired')),
  reviewed_at timestamptz,
  scope text NOT NULL CHECK (scope IN ('editors','members')),
  position smallint CHECK (position BETWEEN 0 AND 8),
  avatar boolean NOT NULL DEFAULT false,
  version bigint NOT NULL DEFAULT 1 CHECK (version>0),
  retired_at timestamptz,
  cleaned_at timestamptz,
  UNIQUE (batch_id, slot),
  UNIQUE (family_id, person_id,id),
  FOREIGN KEY (family_id,person_id,batch_id) REFERENCES public.photo_batches (family_id,person_id,id),
  CHECK (state NOT IN ('checked','visible') OR reviewed_at IS NOT NULL),
  CHECK ((state='visible') = (position IS NOT NULL)),
  CHECK (NOT avatar OR state='visible'),
  CHECK ((state='retired') = (retired_at IS NOT NULL)),
  CHECK (cleaned_at IS NULL OR state='retired'),
  UNIQUE (family_id,person_id,position) DEFERRABLE INITIALLY DEFERRED
);
CREATE UNIQUE INDEX person_avatar ON public.person_photos(family_id,person_id) WHERE avatar;
CREATE INDEX retired_files ON public.person_photos(retired_at) WHERE state='retired' AND cleaned_at IS NULL;

-- Scope changes require fresh confirmation when widening access. Never rewrite the original grant.
CREATE TABLE public.photo_scope_events (
  family_id bigint NOT NULL,
  person_id bigint NOT NULL,
  photo_id bigint NOT NULL,
  account_id bigint NOT NULL,
  scope text NOT NULL CHECK (scope IN ('editors','members')),
  photo_version bigint NOT NULL,
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(photo_id,photo_version),
  FOREIGN KEY (family_id,person_id,photo_id) REFERENCES public.person_photos (family_id,person_id,id),
  FOREIGN KEY (family_id,account_id) REFERENCES public.family_members (family_id,account_id)
);
GRANT SELECT, INSERT ON public.photo_batches,public.person_photos,public.photo_scope_events TO genealogy_api;
GRANT UPDATE (state) ON public.photo_batches TO genealogy_api;
GRANT UPDATE (state,reviewed_at,scope,position,avatar,version,retired_at,cleaned_at)
  ON public.person_photos TO genealogy_api;

-- This also covers edits made via proposal acceptance or maintenance, even if a person
-- becomes eligible again before a worker has physically removed their old files.
CREATE FUNCTION public.invalidate_photos() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE f bigint; p bigint;
BEGIN
  IF TG_TABLE_NAME='persons' THEN
    f:=NEW.family_id;
    p:=NEW.id;
    NEW.photo_version:=OLD.photo_version+1;
  ELSE
    f:=NEW.id;
  END IF;
  UPDATE public.photo_batches SET state='cancelled' WHERE family_id=f
    AND (p IS NULL OR person_id=p) AND state='pending';
  UPDATE public.person_photos SET state='retired',avatar=false,position=NULL,retired_at=now(),version=version+1
    WHERE family_id=f AND (p IS NULL OR person_id=p) AND state<>'retired';
  RETURN NEW;
END $$;
CREATE TRIGGER person_photo_reset BEFORE UPDATE OF life,withdrawn_at ON public.persons
  FOR EACH ROW WHEN (OLD.life IS DISTINCT FROM NEW.life OR NEW.withdrawn_at IS NOT NULL)
  EXECUTE FUNCTION public.invalidate_photos();
CREATE TRIGGER family_photo_reset BEFORE UPDATE OF dissolved_at ON public.families
  FOR EACH ROW WHEN (NEW.dissolved_at IS NOT NULL) EXECUTE FUNCTION public.invalidate_photos();
