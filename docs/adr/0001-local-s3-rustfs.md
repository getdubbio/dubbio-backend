# 0001. RustFS as the local S3 stand-in for Cloudflare R2

- **Status:** Proposed
- **Date:** 2026-11-27
- **Author:** Amir Shaban

## Context

Staging and production store every object (source videos, voice samples, stems,
segment audio, exports) in Cloudflare R2. Browsers upload directly to the
bucket with presigned multipart PUTs, which requires bucket CORS rules that
expose the `ETag` header (the client needs each part's ETag to complete the
upload).

Local development and CI need an S3-compatible server in `docker-compose.yml`
that behaves like R2 for those calls, so no developer needs a cloud account to
work on uploads.

MinIO was the original plan for this. The MinIO community edition stopped
publishing binaries and Docker images in October 2025, entered maintenance mode
in December 2025, and its repository was archived in February 2026. Known
vulnerabilities in the last community release will not be fixed upstream.

Two maintained, Apache-2.0 alternatives were tested on 2026-11-27 with the same
script (boto3, SigV4, path-style): create bucket, set/get bucket CORS, preflight
from an allowed origin, preflight from a rejected origin, presigned PUT that
exposes `ETag`, presigned GET round trip, multipart upload with presigned part
URLs, abort multipart, batch delete.

| Store          | Result | Config                       | Processes | Idle RAM | Image   |
| -------------- | ------ | ---------------------------- | --------- | -------- | ------- |
| RustFS 1.0.7   | 10/10  | 2 environment variables      | 1         | ~120 MiB | 503 MB  |
| SeaweedFS 4.55 | 10/10  | Mounted IAM JSON config file | 4         | ~205 MiB | 1.11 GB |

The SeaweedFS config file also needed a `:z` relabel on SELinux hosts.

## Options considered

| Option           | Pros                                                            | Cons                                                                                  |
| ---------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| MinIO community  | The original plan; widely known                                 | Archived; no official images or security fixes                                        |
| Chainguard MinIO | Real MinIO, patched image                                       | Free tier only offers `:latest`, so it can't be pinned                                |
| RustFS           | MinIO-compatible API; env-only config; single process; lightest | Young project (GA in 2026)                                                            |
| SeaweedFS        | Most mature (since 2015)                                        | Needs a mounted IAM file; four internal servers; heavier                              |
| Real R2 bucket   | Exactly production behaviour                                    | Needs a cloud account and network for every developer and CI run; costs; shared state |

## Decision

Use RustFS (`rustfs/rustfs:1.0.7`) as the local and CI stand-in for R2. A
one-shot `storage-init` service (`amazon/aws-cli`) creates the bucket and applies
its CORS rules on every `docker compose up`.

Reasons:

- The MinIO community edition is archived, so we can't depend on it.
- It only stands in for R2 locally and in CI, so production maturity matters
  less. Swapping it later is cheap because the app speaks plain S3.
- The spike above showed it handles what we need from R2 (presigned multipart
  and CORS that exposes `ETag`) before we chose it.
- It is the lightest local setup: one container and two environment variables,
  which keeps `docker compose up` fast for new developers.

## Consequences

- The app talks to storage only through the S3 API with the `S3_*` variables
  (`S3_ENDPOINT`, `S3_PUBLIC_ENDPOINT`, `S3_REGION`, `S3_BUCKET`,
  `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`). Moving between RustFS, R2 or
  another S3 server changes configuration, not code.
- The storage adapter (not built yet) must use path-style addressing and SigV4 so the same
  code works against both.
- RustFS is not R2. Behaviour R2 adds or lacks (lifecycle rules, token scoping,
  CORS details) must be verified against a real R2 bucket when staging is set
  up, not locally.
- The RustFS version is pinned; upgrades are deliberate and should re-run the
  spike checks.
- To undo: replace the `storage` service in `docker-compose.yml` and this ADR
  with a superseding one. The app needs no code change.
