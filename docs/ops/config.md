# Configuration and secrets

Every environment variable, who uses it, and which ones are secret.

## How it works

The app reads configuration only from environment variables.
`src/config/env.ts` checks them at startup and exits if one is missing or
invalid. The api, the worker and `migrate` share that check, so each needs
every required variable, even the ones it never uses.

A value is a secret if posting it publicly would let someone act as us or read
our data.

## Where values come from

| Environment      | Source                                                  |
| ---------------- | ------------------------------------------------------- |
| dev              | Your `.env`, copied from `.env.example`. Git ignores it |
| CI               | `.env.example`. CI uses no secret                       |
| staging and prod | The hosting secret store (not set up yet)               |

Each environment gets its own value for every secret. Until the secret store
exists, keep staging and production secrets out of the repository, GitHub and
chat.

In dev, Compose replaces the URLs from `.env` with ones that work inside its
network. Run `docker compose config` to see what a container really gets.

## App variables

"Used by" is the process whose code reads the value today. Defaults and
meanings are in the [README](../../README.md).

| Variable               | Used by      | Secret | Changes per environment |
| ---------------------- | ------------ | ------ | ----------------------- |
| `DATABASE_URL`         | api, migrate | Yes    | Yes                     |
| `REDIS_URL`            | api, worker  | Yes    | Yes                     |
| `PORT`                 | api          | No     | No                      |
| `PROVIDERS_MODE`       | worker       | No     | Yes                     |
| `NODE_ENV`             | api          | No     | Yes                     |
| `BETTER_AUTH_SECRET`   | api          | Yes    | Yes                     |
| `BETTER_AUTH_URL`      | api          | No     | Yes                     |
| `GOOGLE_CLIENT_ID`     | api          | No     | Yes                     |
| `GOOGLE_CLIENT_SECRET` | api          | Yes    | Yes                     |
| `S3_ENDPOINT`          | Nothing yet  | No     | Yes                     |
| `S3_PUBLIC_ENDPOINT`   | Nothing yet  | No     | Yes                     |
| `S3_REGION`            | Nothing yet  | No     | No                      |
| `S3_BUCKET`            | Nothing yet  | No     | Yes                     |
| `S3_ACCESS_KEY_ID`     | Nothing yet  | Yes    | Yes                     |
| `S3_SECRET_ACCESS_KEY` | Nothing yet  | Yes    | Yes                     |

- The two URLs are secrets because they contain a password.
- The `S3_*` variables wait for the storage code. The api and the worker will
  both use them.
- `NODE_ENV=development` prints email sign-in codes to the log. Staging runs as
  `production`.
- Vendor API keys will be added with the real providers. Today everything is
  mocked.

The `POSTGRES_*`, `*_PORT` and `S3_CORS_ORIGINS` variables in `.env.example`
only configure the local Compose services. The app does not read them and none
is a secret.

## Naming

`UPPER_SNAKE_CASE`, starting with the service or vendor (`S3_`, `GOOGLE_`) and
ending with what the value is (`_URL`, `_ID`, `_BUCKET`). Secrets end in
`_SECRET`, `_SECRET_ACCESS_KEY` or `_API_KEY`. The name is the same in every
environment.

## Add a variable

In one pull request:

1. Add it to the schema in `src/config/env.ts`.
2. Add it to `.env.example` with a value that is safe to publish. CI fails
   without it.
3. Add it to the table here and in the README.
4. If it needs another value inside Compose, add it to `x-container-env` in
   `docker-compose.yml`.

## Rules for secrets

- Never commit one. CI and the pre-commit hook scan for them
  ([ci.md](ci.md#secret-scan)).
- Never print one in a log or a CI step, and never send one in chat.
- Pull request checks must not need a secret.
- If one leaks, revoke it first ([ci.md](ci.md#a-real-secret-was-pushed)).

## Rotation

Rotate a secret when it leaks or when someone who had access leaves.

1. Create the new value at the vendor. Leave the old one active.
2. Put the new value in the secret store, staging first.
3. Restart the api and the worker.
4. Check that the feature works, then revoke the old value.
5. Repeat for production.

Changing `BETTER_AUTH_SECRET` signs every user out. Better Auth documents a way
to avoid that (`BETTER_AUTH_SECRETS`), which we have not tried yet.
