# CI pipeline

What it is, how to read a failure, how to run each check yourself, and how to
roll it back.

## What it is

`.github/workflows/ci.yml` runs on GitHub Actions for every pull request, every
push to `main`, and on demand (Actions tab, "Run workflow"). It uses no secrets:
every job that needs configuration copies `.env.example` to `.env`
([config.md](config.md)).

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
| `secrets`    | No commit of the branch or of `main` contains a secret ([Secret scan](#secret-scan))                      |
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
| `secrets`    | See [Secret scan](#secret-scan)                                                      |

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
| `secrets`: "leaks found"                               | See [Secret scan](#secret-scan). A new commit that deletes the line does not fix it.                |
| `secrets`: `sha256sum` reports a mismatch              | `BETTERLEAKS_VERSION` and `BETTERLEAKS_SHA256` in `ci.yml` do not belong to the same release.       |
| `ok` failed                                            | Another job failed or was cancelled. Fix that job; `ok` only reports.                               |

## Change the pipeline

- **Add a job:** add it to `ci.yml` and to `needs` of the `ok` job. It becomes
  required with no ruleset change.
- **Add a required environment variable:** add it to `.env.example` in the same
  pull request, or `migrations` and `stack` fail.
- **Review changes to `.github/` with care:** a pull request runs its own
  version of `ci.yml`, so a change there can weaken the checks behind `ok`.
- **Update an action:** actions are pinned to a commit, with the version in a
  comment. Dependabot opens the pull request that replaces both
  ([Dependency updates](#dependency-updates)).
- **Update Betterleaks:** change `BETTERLEAKS_VERSION` and
  `BETTERLEAKS_SHA256` in `ci.yml` together. The checksum is in
  `checksums.txt` on the release page. Stay on version 1.

## Secret scan

[Betterleaks](https://github.com/betterleaks/betterleaks) looks for keys,
tokens, passwords and URLs with a password in them. Its rules are in
`.betterleaks.toml`.

| Where               | Scans                                  | Stops      |
| ------------------- | -------------------------------------- | ---------- |
| `secrets` job in CI | Every commit of your branch and `main` | The merge  |
| Pre-commit hook     | The changes you staged                 | The commit |

The hook needs `betterleaks` 1.x on your machine. Without it you get a warning
and CI still checks.

It scans commits, not files. A secret added in one commit and removed in the
next still fails the job. It only knows common key formats, so a green job is
not proof.

GitHub secret scanning and push protection are also on (repository settings,
Advanced Security). Push protection refuses a push that contains a known key.

### The job reports a finding

The log shows the rule, file, line and commit, with the secret hidden.

- A real secret: see the next section.
- A fake value: change it so it does not look like a key, remove the old
  commit from your branch (`git rebase -i main`) and force-push.
- A fake value that must stay: allow that exact value in `.betterleaks.toml`.
  Never allow a whole file or turn off a rule.

A finding that is already on `main` cannot be removed from your branch, so the
job keeps failing for everyone. Revoke the secret, then add the fingerprint
printed with the finding to `.betterleaksignore` in a pull request that says
which key it was. Use this only for a revoked secret.

To run the same scan yourself:

```bash
betterleaks git --config .betterleaks.toml \
  --log-opts="HEAD --diff-merges=first-parent" --redact --verbose
```

### A real secret was pushed

This repository is public, so the secret is public from the moment of the
push. Deleting the commit does not undo that.

1. Revoke it at the vendor and create a new one
   ([config.md](config.md#rotation)).
2. Tell the team which key it was.
3. Check the vendor's usage log for calls you did not make.
4. Remove the commit from your branch so the job passes. If it is already on
   `main`, add its fingerprint to `.betterleaksignore` (see above).

If the hook caught it before the push, remove it and carry on.

### Check that the scan works

Commit this file on a throwaway branch and open a draft pull request. The
`secrets` job must fail. The value is random and belongs to no account.

```bash
printf 'GITHUB_TOKEN=ghp_%s\n' "$(openssl rand -hex 18)" > fake-secret.txt
```

## Dependency updates

Dependabot (`.github/dependabot.yml`) opens pull requests once a week for the
actions in `.github/workflows/`, the npm packages and the Dockerfile base
image. Each one needs a green `ok` and one approval. Read the linked release
notes before you approve a major update.

Updated by hand: `drizzle-orm` and `drizzle-kit`, new major versions of Node,
the images in `docker-compose.yml`, and Betterleaks in `ci.yml`.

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
- **Turn off the secret scan:** remove `secrets` from `needs` of the `ok` job
  and delete the job. The hook is the Betterleaks block in `.husky/pre-commit`.
- **Stop dependency updates:** delete `.github/dependabot.yml` and close the
  open Dependabot pull requests.
- **Remove CI:** first remove the `required_status_checks` rule from the
  ruleset (edit the file, then the `PUT` command above), then delete
  `.github/workflows/ci.yml`. In the other order no pull request can merge.
