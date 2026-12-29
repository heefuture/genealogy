\set ON_ERROR_STOP on
\getenv owner_password OWNER_PASSWORD
\getenv api_password API_PASSWORD
BEGIN;
CREATE ROLE genealogy_owner LOGIN PASSWORD :'owner_password' NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE ROLE genealogy_api LOGIN PASSWORD :'api_password' NOSUPERUSER NOCREATEDB NOCREATEROLE;
REVOKE ALL ON DATABASE genealogy_dev FROM PUBLIC;
GRANT CONNECT ON DATABASE genealogy_dev TO genealogy_owner, genealogy_api;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO genealogy_owner;
GRANT USAGE ON SCHEMA public TO genealogy_api;
COMMIT;
