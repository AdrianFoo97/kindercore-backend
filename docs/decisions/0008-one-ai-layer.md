# 0008. All AI goes through one layer, and its output is checked in code

- **Status:** Accepted
- **Recorded:** 2026-11-29

## Context
Several features use AI (P&L import, message writing). Calling a provider SDK from each feature would scatter
API keys, limits, fallbacks and cost tracking, and AI output can be wrong in ways that matter (money).

## Decision
- Every AI call goes through `services/ai/` — **never a provider SDK from a feature**. A feature registers in
  `AI_FEATURES` (`registry.ts`) and runs with `runAiTask(featureKey, task, { userId, parse, passes })` (`run.ts`).
- The runner applies on/off, provider + model choice, the backup provider, the monthly request limit, and logs
  every request (`AiRequest`). Keys are stored encrypted (`secretBox.ts`), write-only; an env key wins.
- **AI output is checked in code before use** (`parse` + `passes`) — e.g. a P&L reading must prove every
  amount is printed in the PDF.
- Tests use `useAiForTests(...)` fakes — never a real AI call.

## Consequences
- One place to switch providers, cap cost and audit usage (Settings → AI).
- A feature can't trust AI blindly; it has to define what "correct" means.

## Alternatives rejected
- **Direct SDK calls per feature** — duplicated keys / limits / logging, no fallback.
- **Trusting AI output** — wrong figures would enter the books.
