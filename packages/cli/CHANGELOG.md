# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## 1.3.7 - 2026-12-03

### Fixed

- `goals goal list` no longer shows a linked parent or domain id that the account does not own, for `--initiative` and for weekly and daily lists. `goals initiative get` applies the same rule. Owned links, the order of the rows and the truncation note are unchanged.
- The empty-list note suggests `goals auth status --as=<label>`. The space form read a label that starts with a dash, such as `--help`, as a missing value, so the suggested command failed.
- Recipe f in the bundled skill reference passes one explicit `--week`, taken from the parent's quarter, to both its weekly and daily commands, instead of the implicit current week.

Upgrade with `npm i -g goals-cli@latest`.

## 1.3.6 - 2026-12-03

### Fixed

- Help and the bundled skill reference now derive the current period from the ISO week year (`date +%G`) and the ISO week (`date +%V`), with the quarter taken from the week number: weeks 1-13 are Q1, 14-26 Q2, 27-39 Q3 and 40-53 Q4. They include a 2027-01-01 boundary example, `goals goal list --scope weekly --year 2026 --quarter 4 --week 53`, and each recipe uses one period throughout.
- The empty-list note names the `--initiative` filter and the identity it read, and suggests `goals auth status --as <label>`. With `--initiative`, the gateway filters weekly and daily goals by year and quarter only, so the note says `--week` was not applied instead of naming a week it did not use. Adhoc goals still honour `--week`.
- An empty `goals goal list` now says that no goals matched the selected filters, and asks you to verify the intended period and identity before reporting no goals. It no longer implies the period or account is usually wrong.

Upgrade with `npm i -g goals-cli@latest`.

## 1.3.5 - 2026-12-03

### Changed

- An empty `goals goal list` now explains itself on stderr: a note names the scope, the period (year, quarter and week where they apply) and the identity it read, and says that an empty list usually means a different period or account rather than no goals. stdout and the exit code are unchanged, for text (`No goals found.`) and `--json` (`[]`). Non-empty lists print no note.
- `goals goal list` help and the bundled skill reference explain how to find the current year, quarter and ISO week (`date +%Y`, `date +%m`, `date +%V`, `date +%G`), what an empty list means, and use the current period in their examples.
- `goals auth status` shows the account: an `Account` line with the email, or `anonymous (no email)`; `--json` gains `email` and `anonymous`. `goals auth login` names the account it stored, with the email when the approver has one. No token or credential handle is printed.

Upgrade with `npm i -g goals-cli@latest`.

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
