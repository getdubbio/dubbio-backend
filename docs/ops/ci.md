# CI pipeline

What it is, how to read a failure, how to run each check yourself, and how to
roll it back.

## What it is

`.github/workflows/ci.yml` runs on GitHub Actions for every pull request, every
push to `main`, and on demand (Actions tab, "Run workflow"). It uses no secrets:
every job that needs configuration copies `.env.example` to `.env`.

A new push to a pull request cancels the run of the previous push. Runs on
`main` always finish.

All jobs run in parallel on `ubuntu-24.04` with Node 26 and the pnpm version
from `packageManager` in `package.json`.

| Job          | What it proves                                                                                            |
| ------------ | --------------------------------------------------------------------------------------------------------- |
| `lint`       | `pnpm lint` and `pnpm format:check` pass                                                                  |
| `typecheck`  | `pnpm typecheck` passes                                                                                   |
| `test`       | `pnpm test` passes. Until `package.json` has a `test` script, this job does nothing and passes            |
| `build`      | `pnpm build` produces `dist/main.js` and `dist/main.worker.js`                                            |
| `migrations` | Snapshots are consistent, every migration applies to an empty PostgreSQL 18, and the schema has no drift  |
| `image`      | The production image (Dockerfile target `runtime`) builds, contains both entry points, and runs as `node` |
| `stack`      | The local stack from `docker-compose.yml` starts from empty, the API answers, and the worker is running   |
| `ok`         | Every job above succeeded. This is the only check the `main` ruleset requires                             |

"No drift" means the Drizzle schema in `src/database/schema/` and the committed
migrations in `drizzle/` describe the same database. If you change the schema
and forget the migration, `migrations` fails.

`stack` starts the same services a developer runs
([local-dev.md](local-dev.md)): `db`, `redis`, `storage` (RustFS),
`storage-init`, `migrate`, `api` and `worker`, with `PROVIDERS_MODE=mock`. It
then calls `GET /api/auth/ok`. End-to-end tests will run in this job once they
exist.

Nothing is pushed or deployed. Images are built and thrown away.

## Run a check yourself

With the local stack running:

| Job          | Command                                                                              |
| ------------ | ------------------------------------------------------------------------------------ |
| `lint`       | `docker compose exec api pnpm lint`                                                  |
|              | `docker compose exec api pnpm format:check`                                          |
| `typecheck`  | `docker compose exec api pnpm typecheck`                                             |
| `test`       | `docker compose exec api pnpm run --if-present test`                                 |
| `build`      | `docker compose exec api pnpm build`                                                 |
| `migrations` | `docker compose exec api pnpm db:check`                                              |
|              | `pnpm db:generate --name=drift` on the host; it must print "No schema changes"       |
|              | Apply to an empty database: see below                                                |
| `image`      | `docker build --target runtime -t dubbio-api:ci .`                                   |
| `stack`      | `docker compose up --build --wait`, then `curl -f http://localhost:3000/api/auth/ok` |

Inside the container `format:check` covers `src/` and `drizzle.config.ts`.
`README.md` is not in the image; CI checks it too.

To fix formatting, run `pnpm format` on the host. Inside the container the
fixed files stay in the container and cannot be committed.

These commands check the copy of the code inside the `api` container. That
copy follows your edits to `src/` and `drizzle/` only when the stack was started
with `--watch` ([local-dev.md](local-dev.md)). An edit to `drizzle.config.ts` is
never copied. To refresh the copy without running migrations:

```bash
docker compose up -d --build --no-deps api
```

If `pnpm db:generate --name=drift` writes a folder under `drizzle/`, that
folder is the migration you forgot. Delete it and generate it again with a
real name.

To apply every migration to an empty database, run this from the repository
root. Your stack can be running or stopped, but `.env` must exist.

```bash
(
  export POSTGRES_PORT=0
  docker compose -p dubbio-scratch down -v || exit
  docker compose -p dubbio-scratch run --rm --build migrate
  rc=$?
  docker compose -p dubbio-scratch down -v
  exit "$rc"
)
```

`-p dubbio-scratch` makes a separate Compose project with its own database
volume, so your data is not touched and `down -v` deletes only scratch volumes.
Never run these `down -v` lines without `-p`. The first one clears anything an
interrupted run left behind. `POSTGRES_PORT=0` gives the scratch database a free
port, so it does not collide with your stack.

The block fails if a migration fails. Run it before any `docker compose up`,
including the `stack` command above, that would apply a new migration to your
own database.

## When a job fails

Open the failed job from the pull request's "Checks" tab. The failing step is
expanded.

| Failure                                                | Fix                                                                                                 |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `format:check` lists files                             | Run `pnpm format` and commit.                                                                       |
| `pnpm install` fails with `ERR_PNPM_OUTDATED_LOCKFILE` | `package.json` changed without `pnpm-lock.yaml`. Run `pnpm install` and commit the lockfile.        |
| `migrations`: "changed without a migration"            | Run `pnpm db:generate --name=<name>` on the host and commit the new folder.                         |
| `migrations`: a `.env` Zod error                       | A new required variable is missing from `.env.example`. Add it with a value that passes validation. |
| `stack`: timeout or a service exited                   | The "Show logs" step prints `docker compose ps --all` and every service's logs.                     |
| `ok` failed                                            | Another job failed or was cancelled. Fix that job; `ok` only reports.                               |

## Change the pipeline

- **Add a job:** add it to `ci.yml` and to `needs` of the `ok` job. It becomes
  required with no ruleset change.
- **Add a required environment variable:** add it to `.env.example` in the same
  pull request, or `migrations` and `stack` fail.
- **Review changes to `.github/` with care:** a pull request runs its own
  version of `ci.yml`, so a change there can weaken the checks behind `ok`.
- **Update an action:** actions are pinned to a commit, with the version in a
  comment. Replace both the commit and the comment.
- **Node or pnpm version:** Node is `NODE_VERSION` at the top of `ci.yml` (keep
  it equal to the Dockerfile base image). pnpm comes from `package.json`.

## Rules on `main`

`.github/rulesets/main.json` is the ruleset for `main`:

- Changes reach `main` only through a pull request with one approving review.
  A new push dismisses earlier approvals.
- The `ok` check must pass, and the branch must be up to date with `main`.
- Squash merge only.
- No force push, no deletion.
- Repository admins can bypass these rules. Use it only for emergencies.

A repository admin applies it once. Do it only after the `ok` check has passed
on a pull request and on `main`: if GitHub never receives a passing `ok`, no
pull request can merge.

```bash
gh api --method POST repos/getdubbio/dubbio-backend/rulesets \
  --input .github/rulesets/main.json
```

To change it later, edit the file in a pull request, then (with `<id>` from
`gh api repos/getdubbio/dubbio-backend/rulesets`):

```bash
gh api --method PUT repos/getdubbio/dubbio-backend/rulesets/<id> \
  --input .github/rulesets/main.json
```

GitHub does not read the file by itself. The file is the record; the commands
make GitHub match it.

## Roll back

- **A broken job blocks every pull request:** an admin merges the pull request
  that fixes it, using the bypass. The ruleset stays active, so approvals and
  the force-push and deletion rules keep working. Then check that `ok` passes
  on `main`.
- **Remove CI:** first remove the `required_status_checks` rule from the
  ruleset (edit the file, then the `PUT` command above), then delete
  `.github/workflows/ci.yml`. In the other order no pull request can merge.
