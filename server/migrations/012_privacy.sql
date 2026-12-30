-- Person numbers remain stable even after personal attributes are erased.
ALTER TABLE persons ADD COLUMN hidden_at timestamptz;
GRANT UPDATE (hidden_at,withdrawn_at) ON persons TO genealogy_api;

CREATE TABLE privacy_codes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  family_id bigint NOT NULL, person_id bigint NOT NULL, issuer bigint NOT NULL,
  digest bytea UNIQUE NOT NULL CHECK(octet_length(digest)=32),
  expires_at timestamptz NOT NULL DEFAULT now()+interval '72 hours',
  used_at timestamptz, revoked_at timestamptz,
  UNIQUE(family_id,person_id,id),
  FOREIGN KEY(family_id,person_id) REFERENCES persons(family_id,id),
  FOREIGN KEY(family_id,issuer) REFERENCES family_members(family_id,account_id)
);
CREATE INDEX privacy_codes_person ON privacy_codes(family_id,person_id);
CREATE TABLE privacy_requests (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  family_id bigint NOT NULL, person_id bigint NOT NULL,
  applicant bigint, code_id bigint UNIQUE, kind text NOT NULL CHECK(kind IN ('hide','delete','appeal')),
  note varchar(100) NOT NULL, request_id varchar(128) NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','verified','rejected','cancelled','cleaning','done')),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1, target_version bigint NOT NULL,
  verified_by bigint, verified_at timestamptz, method text CHECK(method IN ('本人当面核实','已知渠道回访','授权代理核实')),
  handled_by bigint, result varchar(100) NOT NULL DEFAULT '',
  CHECK((applicant IS NULL)<>(code_id IS NULL)),
  CHECK(status NOT IN ('verified','cleaning','done') OR (verified_by IS NOT NULL AND verified_at IS NOT NULL AND method IS NOT NULL)),
  CHECK(status<>'cleaning' OR kind='delete'),
  FOREIGN KEY(family_id,person_id) REFERENCES persons(family_id,id),
  FOREIGN KEY(family_id,applicant) REFERENCES family_members(family_id,account_id),
  FOREIGN KEY(family_id,verified_by) REFERENCES family_members(family_id,account_id),
  FOREIGN KEY(family_id,handled_by) REFERENCES family_members(family_id,account_id),
  FOREIGN KEY(family_id,person_id,code_id) REFERENCES privacy_codes(family_id,person_id,id),
  UNIQUE(family_id,applicant,request_id)
);
CREATE INDEX privacy_inbox ON privacy_requests(family_id,status,id DESC);
CREATE INDEX privacy_receipts ON privacy_requests(applicant,id DESC);
CREATE UNIQUE INDEX privacy_one_pending ON privacy_requests(family_id,applicant,person_id,kind)
  WHERE status IN ('pending','verified','cleaning');
GRANT SELECT,INSERT,UPDATE(used_at,revoked_at) ON privacy_codes TO genealogy_api;
GRANT SELECT,INSERT,UPDATE(note,status,updated_at,version,target_version,verified_by,verified_at,method,
  handled_by,result) ON privacy_requests TO genealogy_api;

-- The same family transaction redacts affected suggestions and withdraws referenced editions.
GRANT UPDATE(before_value,proposed_value,evidence) ON issues TO genealogy_api;
GRANT UPDATE(reason) ON issue_revisions,memory_feedback TO genealogy_api;
GRANT UPDATE(title,body,source,branch,note) ON memory_editions TO genealogy_api;
