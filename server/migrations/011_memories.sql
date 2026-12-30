-- Text is immutable within one edition. Closing or replacing a published article never
-- repurposes its version number. family_members rows survive removal for audit purposes.
CREATE TABLE public.memory_editions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  family_id bigint NOT NULL,
  article uuid NOT NULL,
  version integer NOT NULL CHECK(version>0),
  base_version integer CHECK(base_version>0 AND base_version<version),
  author_id bigint NOT NULL,
  saved_by bigint NOT NULL,
  request_id varchar(128) COLLATE "C",
  kind text NOT NULL CHECK(kind IN ('家训','字辈','大事记')),
  title varchar(40) NOT NULL CHECK(btrim(title)<>''),
  body varchar(600) NOT NULL,
  source varchar(40) NOT NULL,
  branch varchar(24) NOT NULL,
  first_gen varchar(3) NOT NULL,
  event_year varchar(4) NOT NULL,
  note varchar(100) NOT NULL,
  state text NOT NULL DEFAULT 'draft' CHECK(state IN
    ('draft','timeout','failed','passed','published','withdrawn','archived')),
  checked_at timestamptz,
  approved_by bigint,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (family_id,article,version),
  UNIQUE (family_id,saved_by,request_id),
  FOREIGN KEY (family_id,author_id) REFERENCES public.family_members(family_id,account_id),
  FOREIGN KEY (family_id,saved_by) REFERENCES public.family_members(family_id,account_id),
  FOREIGN KEY (family_id,approved_by) REFERENCES public.family_members(family_id,account_id),
  FOREIGN KEY (family_id,article,base_version) REFERENCES public.memory_editions(family_id,article,version),
  CHECK (state NOT IN ('passed','published') OR checked_at IS NOT NULL),
  CHECK (state<>'published' OR (approved_by IS NOT NULL AND published_at IS NOT NULL))
);
CREATE UNIQUE INDEX memory_one_public ON public.memory_editions(family_id,article) WHERE state='published';
CREATE UNIQUE INDEX memory_one_draft ON public.memory_editions(family_id,article)
  WHERE state NOT IN ('published','archived');
CREATE INDEX memory_visible ON public.memory_editions(family_id,state,published_at DESC) WHERE state<>'archived';
GRANT SELECT,INSERT,UPDATE(state,checked_at,published_at,approved_by) ON public.memory_editions TO genealogy_api;

CREATE TABLE public.memory_feedback (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  family_id bigint NOT NULL,
  article uuid NOT NULL,
  version integer NOT NULL,
  reporter bigint NOT NULL,
  request_id varchar(128) COLLATE "C" NOT NULL,
  category text NOT NULL CHECK(category IN ('内容有误','涉及隐私','其他举报')),
  reason varchar(160) NOT NULL CHECK(btrim(reason)<>''),
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  closed_by bigint,
  UNIQUE(family_id,reporter,request_id),
  FOREIGN KEY (family_id,article,version) REFERENCES public.memory_editions(family_id,article,version),
  FOREIGN KEY (family_id,reporter) REFERENCES public.family_members(family_id,account_id),
  FOREIGN KEY (family_id,closed_by) REFERENCES public.family_members(family_id,account_id),
  CHECK((closed_at IS NULL)=(closed_by IS NULL))
);
CREATE INDEX memory_inbox ON public.memory_feedback(family_id,created_at DESC) WHERE closed_at IS NULL;
GRANT SELECT,INSERT,UPDATE(closed_by,closed_at) ON public.memory_feedback TO genealogy_api;
