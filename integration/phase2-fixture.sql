-- Disposable database only; mirror current service role grants.
GRANT UPDATE,DELETE ON public.bookings TO service_role;
GRANT INSERT,UPDATE,DELETE ON public.closed_days,public.adore_special_hours TO service_role;
CREATE SCHEMA extensions;
CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
CREATE SCHEMA adore_backup_private;
CREATE TABLE adore_backup_private.credential(token_hash bytea PRIMARY KEY);
INSERT INTO adore_backup_private.credential VALUES(extensions.digest(repeat('a',64),'sha256'));
GRANT USAGE ON SCHEMA extensions,adore_backup_private TO service_role;
GRANT SELECT ON adore_backup_private.credential TO service_role;
