-- Keep request tokens independent of family names. Only the digest is retained for replay checks.
ALTER TABLE public.request_records
  ADD COLUMN request_hash varchar(64);
CREATE INDEX request_records_by_account ON public.request_records (account_id, action, created_at);

GRANT SELECT, INSERT (name), UPDATE (name, default_theme, version, access_version, graph_version)
  ON public.families TO genealogy_api;
GRANT SELECT, INSERT (family_id, account_id, role),
  UPDATE (role, status, me_person_id, focus_person_id, theme_override, version)
  ON public.family_members TO genealogy_api;
GRANT SELECT (id, family_id, person_no, withdrawn_at) ON public.persons TO genealogy_api;
GRANT SELECT, INSERT (account_id, action, scope, request_id, request_hash, result_family_id, expires_at)
  ON public.request_records TO genealogy_api;
GRANT INSERT (family_id, account_id, action, target_type, target_id, target_version)
  ON public.operation_logs TO genealogy_api;
