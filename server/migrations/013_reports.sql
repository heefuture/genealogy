-- No free text, names, image copies or storage keys in reports.
ALTER TABLE families ADD COLUMN title_version bigint NOT NULL DEFAULT 1;
CREATE FUNCTION bump_title_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.title_version:=OLD.title_version+1;
  RETURN NEW;
END $$;
CREATE TRIGGER family_title_changed BEFORE UPDATE OF name ON families
  FOR EACH ROW WHEN (OLD.name IS DISTINCT FROM NEW.name) EXECUTE FUNCTION bump_title_version();
GRANT SELECT(title_version) ON families TO genealogy_api;

ALTER TABLE persons ADD COLUMN profile_version bigint NOT NULL DEFAULT 1;
CREATE FUNCTION bump_profile_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.profile_version:=OLD.profile_version+1;
  RETURN NEW;
END $$;
CREATE TRIGGER person_text_changed BEFORE UPDATE ON persons FOR EACH ROW
  WHEN ((to_jsonb(OLD) - ARRAY['version','photo_version','adult_confirmed_at','record_basis'])
     IS DISTINCT FROM (to_jsonb(NEW) - ARRAY['version','photo_version','adult_confirmed_at','record_basis']))
  EXECUTE FUNCTION bump_profile_version();
GRANT SELECT(profile_version) ON persons TO genealogy_api;

CREATE TABLE content_reports(
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  family_id bigint NOT NULL, reporter bigint NOT NULL, person_id bigint, photo_id bigint,
  subject text NOT NULL CHECK(subject IN ('family','person','photo')),
  category text NOT NULL CHECK(category IN ('涉及隐私','内容不当','资料有误','未经授权')),
  target_version bigint NOT NULL, request_id varchar(128) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), handled_by bigint, handled_at timestamptz,
  result text CHECK(result IN ('已调整或撤下','复核后保留')),
  FOREIGN KEY(family_id,reporter) REFERENCES family_members(family_id,account_id),
  FOREIGN KEY(family_id,handled_by) REFERENCES family_members(family_id,account_id),
  FOREIGN KEY(family_id,person_id) REFERENCES persons(family_id,id),
  FOREIGN KEY(family_id,person_id,photo_id) REFERENCES person_photos(family_id,person_id,id),
  CHECK((subject='family')=(person_id IS NULL) AND (subject='photo')=(photo_id IS NOT NULL)),
  CHECK((result IS NULL)=(handled_by IS NULL) AND (result IS NULL)=(handled_at IS NULL)),
  UNIQUE(family_id,reporter,request_id)
);
CREATE UNIQUE INDEX pending_reports ON content_reports(family_id,reporter,subject,person_id,photo_id)
  NULLS NOT DISTINCT WHERE result IS NULL;
CREATE INDEX report_inbox ON content_reports(family_id,id DESC);
GRANT SELECT,INSERT,UPDATE(result,handled_by,handled_at) ON content_reports TO genealogy_api;
