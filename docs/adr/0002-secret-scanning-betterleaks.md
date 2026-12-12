# 0002. Betterleaks for secret scanning

- **Status:** Proposed
- **Date:** 2026-12-12
- **Author:** Amir Shaban

## Context

This repository is public, so a pushed secret can be read by anyone at once. We
want a pull request check that fails when a commit contains one.

The check must fit the pipeline ([docs/ops/ci.md](../ops/ci.md)): it sits
behind the single required check `ok`, it needs no secret (runs from forks and
Dependabot get none), and the tool is pinned to a version.

We ran Betterleaks 1.10.1 and gitleaks 8.30.1 on this repository with their
built-in rules on 2026-12-12.

## Options considered

| Option                                      | Pros                                                                                                                                                           | Cons                                                                                         |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| A. Betterleaks 1.x in CI and the hook       | Actively developed. Found the database URL and password in our files. Has rules for URLs with a password and for ElevenLabs keys. No secret or license needed. | First published in 2026. Version 2 (not stable yet) changes the config and the commands.     |
| B. gitleaks in CI and the hook              | Widely used. Same commands and config format as Betterleaks 1.x.                                                                                               | Security patches only, no new rules. Did not report the database URL or password.            |
| C. `gitleaks-action`                        | Less YAML.                                                                                                                                                     | Needs a license key stored as a secret.                                                      |
| D. GitHub secret scanning + push protection | Nothing to maintain. Blocks the push itself. Free for public repositories.                                                                                     | A repository setting: not reviewed in pull requests, not behind `ok`. Paid if we go private. |

## Decision

A and D together. Betterleaks 1.10.1, pinned by version and checksum, runs in
the `secrets` job of `ci.yml` and in the pre-commit hook. GitHub secret
scanning and push protection are on as a second layer.

Betterleaks is the maintained tool and it found more on our own files. We use
version 1 because version 2 is not stable yet.

## Consequences

- A pull request is scanned over its whole history, so a secret removed in a
  later commit still fails.
- A false positive needs a change to `.betterleaks.toml`, reviewed like code.
- The version and checksum in `ci.yml` are updated by hand.
- The hook only helps developers who installed Betterleaks. CI is the rule.
- Moving to version 2 later means a new config file and new commands.
- To undo: remove the `secrets` job and its entry in `needs` of `ok`, the
  Betterleaks block in `.husky/pre-commit`, `.betterleaks.toml` and
  `.betterleaksignore`.
