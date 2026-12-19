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

## 5. A BOM in app/events/krillion/package.json breaks tooling that searches upward

```
[CONTRACT] app/events/krillion/package.json starts with a UTF-8 BOM, which
makes anything that parses it as plain JSON.parse (not all parsers skip
the BOM) throw. I hit this via Vite's postcss-config search, which walks
up from any subfolder and crashed on it. Easy fix whenever someone who
owns that file is making a change anyway: re-save it as UTF-8 without a
BOM.
```

## How I'm running my own code and tests for now

Since nobody has set up a pnpm workspace for krillion yet (item 4 above),
I added a small, self-contained `package.json` + `tsconfig.json` +
`vitest.config.ts` **inside my own `verification/` folder only** — its
own `node_modules/` (gitignored) holds zod, p-limit, openai, pg-boss,
vitest, and friends. I tested that this does NOT touch or break the root
build: root `npx tsc --noEmit` still resolves everything fine (TypeScript
finds packages in my nested node_modules via normal upward lookup), and
nothing outside `verification/` changed. Run my tests with:
```
cd app/events/krillion/apps/server/src/verification
npm install   # first time only
npm test
```
This is meant to be throwaway scaffolding — once the real pnpm workspace
(item 4) exists, these files should be deleted and my dependencies moved
into it.

## Test runner status (update)

Nobody has set up Vitest at the root or for the whole krillion folder
yet — see the scoped, throwaway setup described above, which I'm using
just for my own module until the real workspace exists. Phase 1 onward
(`decide.ts` and later) has real passing Vitest tests. Phase 0 (`fake.ts`)
predates this setup and was checked by hand instead — worth a quick look
once there's a shared test runner everyone can run it with.
