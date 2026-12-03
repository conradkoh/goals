# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## 1.3.4 - 2026-12-03

### Fixed

- `goals auth login` with no flags now uses the production domain, `https://goals.duskfare.com`, as its default webapp origin. The approval URL is printed on that host and the credential stores it, instead of the Vercel host `https://goals-ten.vercel.app`. The default Goals HTTP origin is unchanged. Upgrade with `npm i -g goals-cli@latest`; `--webapp-url` with `--convex-url` still works for self-hosted deployments.

## 1.3.3 - 2026-12-03

### Fixed

- `goals auth login` with no flags now uses the production custom Convex domain, `https://goals-site.duskfare.com`, as its Goals HTTP origin. The default webapp origin is unchanged. Upgrade with `npm i -g goals-cli@latest`; `--webapp-url` with `--convex-url` still works for self-hosted deployments.

## 1.3.2 - 2026-12-03

### Fixed

- `goals auth login` with no flags no longer fails with `HTTP 404`. The default Goals HTTP origin now points at the live production deployment, `https://fine-buffalo-516.convex.site`, instead of a deleted one. Upgrade with `npm i -g goals-cli@latest`; `--webapp-url` with `--convex-url` still works for self-hosted deployments.

## 1.3.1 - 2026-11-20

### Changed

- Re-release to prove the `master` Production Deployment publish path end to end. There is no CLI behaviour change since 1.3.0; the production deploy fix that unblocked the pipeline is backend-only.

## 1.3.0 - 2026-11-20

### Changed

- Version aligned with the rest of the workspace at 1.3.0. There is no functional change since 0.1.0.
- Publishing moved into the master `deploy-prod.yml` pipeline, gated on a version newer than npm. This is release tooling only; CLI behaviour is unchanged.

## 0.1.0 - 2026-11-20

### Added

- Browser-approved login with a verification code, plus multiple named identities that can be
  listed, selected and revoked.
- `goals goal` commands to list, read, create, rename, complete, reopen and delete quarterly,
  weekly, daily and adhoc goals.
- `goals initiative` commands to list initiatives and the goals tagged with them.
- `goals export markdown` for a whole year or one quarter, matching the webapp markdown export.
- `goals skill activate`, which prints the versioned agent skill stub and full reference.
- Production endpoints as the default for `goals auth login`, so logging in needs no flags.
