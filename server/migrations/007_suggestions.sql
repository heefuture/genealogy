-- A submission is immutable. Only its author and this family's reviewers can see it.
CREATE TABLE public.issues (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  family_id bigint NOT NULL,
  author_id bigint NOT NULL,
  person_id bigint NOT NULL,
  kind text NOT NULL CHECK (kind IN ('profile','relation')),
  field text CHECK (field IN ('name','alias','gen','sex','branch','birth','death','source','bio')),
  before_value varchar(150),
  proposed_value varchar(150),
  link_kind text CHECK (link_kind IN ('parents','children','mates')),
  old_id bigint,
  next_id bigint,
  evidence varchar(150) NOT NULL CHECK (btrim(evidence) <> ''),
  base_version bigint NOT NULL CHECK (base_version > 0),
  person_versions bigint[] NOT NULL,
  request_id varchar(128) NOT NULL,
  request_hash char(64) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (family_id,id),
  UNIQUE (family_id,author_id,request_id),
  FOREIGN KEY (family_id,author_id) REFERENCES public.family_members (family_id,account_id),
  FOREIGN KEY (family_id,person_id) REFERENCES public.persons (family_id,id),
  FOREIGN KEY (family_id,old_id) REFERENCES public.persons (family_id,id),
  FOREIGN KEY (family_id,next_id) REFERENCES public.persons (family_id,id),
  CHECK ((kind='profile' AND field IS NOT NULL AND before_value IS NOT NULL AND proposed_value IS NOT NULL
          AND link_kind IS NULL AND old_id IS NULL AND next_id IS NULL)
      OR (kind='relation' AND field IS NULL AND before_value IS NULL AND proposed_value IS NULL
          AND link_kind IS NOT NULL AND old_id IS NOT NULL AND person_id <> old_id
          AND next_id IS DISTINCT FROM old_id AND next_id IS DISTINCT FROM person_id))
);

-- A single receipt closes an issue. Neither the audit trail nor the receipt copies
-- the profile. The result is recorded alongside the graph update in one transaction.
CREATE TABLE public.issue_revisions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  family_id bigint NOT NULL,
  issue_id bigint NOT NULL,
  reviewer_id bigint,
  status text NOT NULL CHECK (status IN ('accepted','rejected')),
  reason varchar(100),
  family_version bigint NOT NULL,
  request_id varchar(128),
  request_hash char(64),
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (family_id,issue_id),
  FOREIGN KEY (family_id,issue_id) REFERENCES public.issues (family_id,id),
  FOREIGN KEY (family_id,reviewer_id) REFERENCES public.family_members (family_id,account_id),
  CHECK ((status='accepted' AND reviewer_id IS NOT NULL AND reason IS NULL)
      OR (status='rejected' AND reason IS NOT NULL AND btrim(reason) <> ''))
);

GRANT SELECT, INSERT ON public.issues, public.issue_revisions TO genealogy_api;

-- A removed author cannot leave executable proposals or revive them on rejoining.
CREATE FUNCTION public.close_member_issues() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.issue_revisions (family_id,issue_id,status,reason,family_version)
    SELECT i.family_id,i.id,'rejected','提交人已退出本谱，建议失效',f.version
    FROM public.issues i JOIN public.families f ON i.family_id=f.id
    WHERE i.family_id=NEW.family_id AND i.author_id=NEW.account_id
    ON CONFLICT (family_id,issue_id) DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE TRIGGER close_member_issues AFTER UPDATE OF status ON public.family_members
  FOR EACH ROW WHEN (OLD.status='active' AND NEW.status='removed')
  EXECUTE FUNCTION public.close_member_issues();
