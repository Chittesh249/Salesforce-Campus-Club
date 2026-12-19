# Notes for the team (M3 — Verification)

Short messages Shashank can copy into the group chat, prefixed `[CONTRACT]`
as the plan asks (section C3).

## 1. IRepo needs a recovery-sweep method

```
[CONTRACT] IRepo (A6) has no way to find submissions that are missing a
verdict, which the verification recovery sweep needs on startup and every
~30s. Can M6 add something like getUnverifiedSubmissions(questionId)
-> list of submissions with no matching row in getVerdicts()?
```

## 2. forceContinue needs a way to invalidate all pending answers

```
[CONTRACT] RoundManager.forceContinue() (A6/A10 step 5) needs every
still-pending review group to become invalid, but IVerification has no
method for "reject everything pending for this question." Either M2 calls
reject() once per pending group it gets from getPendingGroups(), or we add
a single rejectAllPending(questionId) to IVerification. Which do we want?
```

## 3. Confirm the AI provider and model

```
[CONTRACT] The plan (A13 #... / M3 Phase 2) says OpenAI Structured
Outputs, but .env only has LLM_API_KEY and LLM_MODEL (provider-agnostic
names). Before I write the real llmClient.ts: are we using OpenAI, or
should the client be provider-swappable from day one?
```

## 4. Root CI / tsconfig will break once I add real npm packages

```
[CONTRACT] Heads up before anyone adds real npm dependencies inside
app/events/krillion: the root tsconfig.json includes **/*.ts across the
whole repo, and root CI runs `npm ci && npm run build && npx tsc
--noEmit`. There's no root `workspaces` field, and krillion's own
pnpm-workspace.yaml/package.json files are still empty. The moment any of
us adds a package (zod, ioredis, p-limit, pg-boss, openai, etc.) that only
lives inside app/events/krillion, root `tsc --noEmit` will fail to resolve
it and break CI for everyone — not just that person's PR.

Safest fix I can see (but this is M6's/the whole team's call per A1, not
something I should just change on my own branch): give
app/events/krillion its own tsconfig.json + package.json/pnpm workspace
(per A2/A6 step 1, which was M1+M6's job) and have the ROOT tsconfig
exclude "app/events/krillion" so the two typecheck separately, each in
its own CI job. Until that's in place, I'll hold off installing any real
npm packages in my folder and keep verification/_contract.ts dependency
-free, so I don't break root CI for everyone else.
```

## Also: no test runner anywhere yet

Nobody has set up Vitest (or any test runner) at the root or inside
app/events/krillion yet — there's no node_modules, no lockfile for the
krillion folder, nothing to run `pnpm test` with. I can't "run tests after
every change" until that exists. This is blocked on the same root-CI
question above (item 4): once we know whether krillion gets its own
tsconfig/package.json, I'll add Vitest there and start running real tests
from Phase 1 onward. Phase 0 (`fake.ts`) has no automated test yet for
this reason — I checked its logic by hand instead.
