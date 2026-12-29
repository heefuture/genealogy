-- IDs, family membership and person numbers are immutable through the API.
GRANT UPDATE (initial_person_id) ON public.families TO genealogy_api;
GRANT SELECT ON public.persons TO genealogy_api;
GRANT INSERT (family_id, person_no, display_name, alias, generation, sex, life, branch,
  birth_year, birth_precision, birth_month, birth_scope, death_year, death_precision,
  source, bio, adult_confirmed_at, record_basis) ON public.persons TO genealogy_api;
GRANT UPDATE (display_name, alias, generation, sex, life, branch, birth_year,
  birth_precision, birth_month, birth_scope, death_year, death_precision,
  source, bio, adult_confirmed_at, record_basis, version) ON public.persons TO genealogy_api;
GRANT SELECT, DELETE ON public.relations TO genealogy_api;
GRANT INSERT (family_id, kind, from_id, to_id, parent_role) ON public.relations TO genealogy_api;
