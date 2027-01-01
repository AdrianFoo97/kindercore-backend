# 0097. The full suite runs on GitHub Actions, sharded and paired; production needs it green on both repos' exact `dev`; the local full run is the backup

- **Status:** Accepted 2027-01-01 (the user's decision: "after implementing a feature, run related unit tests; push to test;
  let the full test run in GitHub").
  - **Built:** `tests.yml` in both app repos, replacing `test.yml`, and the guard's GitHub route, parser and fail-closed
    checks in the workspace repo. None of it committed yet (checked 2027-01-01).
  - **Extends:** 0005 (real MySQL tests). Each shard gets its own throwaway MySQL 8, so "one run at a time" now holds per
    database.
- **Recorded:** 2027-01-01

## Context
A push to production needs the full suite passed on exactly the commits going out. Until now that meant
`run-all-tests.cjs` on the user's computer. The backend alone took about 106 minutes, one run at a time, on the shared
`kindercore_test` database. The old `.github/workflows/test.yml` ran on push to `test` in a single job. It was only a
signal, and nothing tied it to a release. Both app repos are public on GitHub (checked 2027-01-01), so Actions minutes
cost nothing.

## Decision
1. **One workflow per app repo, `.github/workflows/tests.yml`** (replaces `test.yml`). It runs on push to `test` and by hand
   (`workflow_dispatch`), with `permissions: contents: read` and no secrets. Its jobs run side by side:
   - `type-check`: `tsc --noEmit`.
   - `pair`: after 60 s on a push (so a push of the other repo just after lands first), it reads the other repo's `test`
     head with `git ls-remote`. Every other job that needs the other repo uses exactly that commit.
   - `tests`: Vitest `--shard`, `fail-fast: false`. Backend: 4 shards, each with its own `mysql:8.0` service and
     `TEST_WORKERS=1`. Each checks out the frontend at the paired commit and runs `npm ci` there for the `*.parity` tests.
     Frontend: 3 shards.
   - Frontend only, `catalog`: `check-test-catalog.cjs` against the backend checked out at the paired commit.
   - `full-suite`: `if: always()`. It passes only if every other job succeeded, and then leaves the notice
     `tested-with` = `<other repo>@<sha>`.
   The file name `tests.yml` and the job name `full-suite` are load-bearing: the guard looks for them. If either is renamed,
   the GitHub route closes.
2. **The GitHub route to production** (`guard-git.cjs` with `lib/github-checks.cjs`, read through the `gh` CLI):
   - The command is one git push to `production`, and nothing else.
   - The pushed ref is that repo's `dev`.
   - Both repos' `dev` equal their `origin/test`.
   - For both repos, the newest `tests.yml` run on that commit has `full-suite` concluded success. Its latest jobs count,
     so "Re-run failed jobs" works.
   - Each run's `tested-with` names the other repo's exact `dev`.
3. **The local full run stays as the backup route.** `run-all-tests.cjs` writes `.claude/.last-full-run.json` and can now
   resume: it keeps a journal in `.claude/.full-run-progress.jsonl`, and a pass holds only while nothing reaching that test
   changed. Two exceptions stay as they were (user, 2026-12-31): commits that change only test files, and the one-time
   pass `rerun-failed-for-production.cjs` when the user says the full run isn't needed.
4. **The guard reads commands, and when in doubt it blocks.**
   - `lib/git-command.cjs` parses Bash and PowerShell. It finds every git call behind wrappers, nested shells and command
     substitutions, and expands git aliases.
   - A part it can't read with certainty is treated strictly: the words decide, and the command is checked as an app
     repo's.
   - `merge`, `cherry-pick`, `revert`, `am`, `rebase` and `pull` get the commit checks, except their `--abort`, `--quit`
     and `--skip` forms.
   - The GitHub lookups have 20 s of the hook's 30 s. Any error or timeout blocks.

## Consequences
- A production check takes about 11 minutes on GitHub instead of about 106 on one computer, and the computer stays free.
  A red shard is re-run on its own.
- Push both repos to `test` within a minute. Otherwise `pair` tests beside the older commit, the guard refuses, and the
  fix is "Re-run all jobs" on that run.
- The pairing needs both repos public: `git ls-remote` and the cross-repo checkout use no token. If a repo goes private,
  `pair` fails, `full-suite` turns red and only the local route is left. Being public also means every committed file,
  docs included, can be read by anyone.
- The GitHub route needs `gh` installed and signed in on the machine that pushes. Without it, the guard blocks and names
  the local route.
- Shards split the test files across separate databases. A test that depends on another file's leftovers may pass in one
  layout and fail in the other. As `TESTING.md` says, such a failure is a real bug.
- CI runs MySQL 8. Production runs Hostinger's MariaDB, as before (`SECURITY.md`, hosting traps).

## Alternatives rejected
- **Local full run only.** It takes about 106 minutes, one at a time, and ties up the user's computer.
- **One unsharded CI job, as `test.yml` was.** It was slow, and it couldn't prove which commit of the other repo the
  parity and catalog checks ran beside.
- **Any green run on the `test` branch.** A run on a different commit, or one paired with a different commit of the other
  repo, proves nothing about what goes out. The guard needs the exact SHA and the exact pair.
- **Private repos with paid minutes, or a self-hosted runner.** They cost money or upkeep for no gain while the code can
  be public.
