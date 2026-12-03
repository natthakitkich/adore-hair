-- Only for the disposable PostgreSQL service in CI.
CREATE ROLE authenticator LOGIN NOINHERIT PASSWORD 'fixture-only-rest-password';
GRANT anon, authenticated, service_role TO authenticator;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
