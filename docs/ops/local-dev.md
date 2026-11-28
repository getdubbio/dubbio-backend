# Local development environment

What it is, how to run it, how to reset it, and how to roll it back.

## What it is

`docker-compose.yml` runs everything the backend needs on one machine. Services
marked one-shot run a single job, exit, and let the others start.

| Service        | Image                   | Role                                                                                  |
| -------------- | ----------------------- | ------------------------------------------------------------------------------------- |
| `db`           | `postgres:18`           | Application database                                                                  |
| `redis`        | `redis:7.4`             | BullMQ queues and events (AOF on, `noeviction`)                                       |
| `storage`      | `rustfs/rustfs:1.0.7`   | S3-compatible stand-in for Cloudflare R2 ([ADR 0001](../adr/0001-local-s3-rustfs.md)) |
| `storage-init` | `amazon/aws-cli:2.42.4` | One-shot: creates the bucket and applies CORS                                         |
| `migrate`      | `dubbio-api:dev`        | One-shot: `pnpm db:migrate` (already-applied migrations are skipped)                  |
| `seed`         | `postgres:18`           | One-shot: loads `src/database/seed.sql` (idempotent)                                  |
| `api`          | `dubbio-api:dev`        | NestJS API, runs from source (`pnpm dev`)                                             |
| `worker`       | `dubbio-api:dev`        | Queue worker, same image (`pnpm dev:worker`)                                          |

Start order: `db`, `redis` and `storage` become healthy, then `storage-init` and
`migrate` run, then `seed`, `api` and `worker` start. If `migrate` fails, `api`
and `worker` do not start. All ports are published on `127.0.0.1` only.

## Run it

```bash
cp .env.example .env              # first time only
docker compose up --build --watch
```

`--build` rebuilds the image so it contains the latest code and migrations.
`--watch` syncs edits in `src/` and `drizzle/` into the running containers. Stop
with Ctrl+C, or `docker compose down`.

Seed data: user `dev@dubbio.test` (sign in with email OTP; the code is in
`docker compose logs api`), owner of `Dev Studio`.

After pulling new migrations, run the same command again. To apply a migration
while the stack keeps running: `docker compose exec api pnpm db:migrate`.

## Reset it

```bash
docker compose down -v            # deletes database, Redis and storage data
docker compose up --build --watch # starts from empty, migrates and seeds
```

`.env` is kept.

## Storage

- S3 API: `http://localhost:9000`, bucket `dubbio-dev`, path-style addressing.
- Console: `http://localhost:9001`, user `dubbio`, password `dubbio-secret`.
- CORS: `GET`, `PUT`, `HEAD` from the origins in `S3_CORS_ORIGINS` (default
  `http://localhost:3000,http://localhost:5173`), all request headers, exposes
  `ETag`. Change the variable and run `docker compose up storage-init` to
  re-apply.
- Containers reach storage at `http://storage:9000`. Presigned URLs for the
  browser must be signed for `S3_PUBLIC_ENDPOINT` (`http://localhost:9000`),
  because the signature covers the host.

## Troubleshooting

| Symptom                                               | Fix                                                                                                                                                                                                                           |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `env file .env not found`                             | Run `cp .env.example .env`.                                                                                                                                                                                                   |
| `failed to bind host port ... address already in use` | Another process owns the port (often a host PostgreSQL on 5432). Change the `*_PORT` variable in `.env` and the matching URL: `DATABASE_URL` for `POSTGRES_PORT`, `REDIS_URL` for `REDIS_PORT`, `BETTER_AUTH_URL` for `PORT`. |
| A service exits with a Zod error                      | `.env` is missing a key or has an invalid value. Compare it with `.env.example` and add what is missing.                                                                                                                      |
| `ERR_PNPM_IGNORED_BUILDS` during the image build      | A dependency with a build script is not listed under `allowBuilds` in `pnpm-workspace.yaml`. Add it (`true` or `false`) and rebuild.                                                                                          |
| `migrate` fails with "relation already exists"        | The volume has tables created with `drizzle-kit push`, without migration history. Reset (see above).                                                                                                                          |
| Something failed and you want to know why             | `docker compose ps -a` shows which service exited; `docker compose logs <service>` shows why.                                                                                                                                 |

## Roll back

The local stack has no shared state. To go back to an earlier setup, check out
the earlier commit, then `docker compose down -v` and start again. Volumes from
an old setup that the new one doesn't declare can be listed with
`docker volume ls --filter name=dubbio_` and removed by hand.
