BEGIN;

-- Better Auth user. Sign in with email OTP as dev@dubbio.test; in development
-- the code is printed to the API log (docker compose logs api).
INSERT INTO "user" (id, name, email, email_verified)
VALUES ('00000000-0000-4000-8000-000000000001', 'Dev User', 'dev@dubbio.test', true)
ON CONFLICT DO NOTHING;

INSERT INTO studios (id, name)
VALUES ('00000000-0000-4000-8000-000000000101', 'Dev Studio')
ON CONFLICT DO NOTHING;

INSERT INTO studio_members (studio_id, user_id, role)
VALUES ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000001', 'owner')
ON CONFLICT DO NOTHING;

COMMIT;
