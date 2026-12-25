# 1. Rules, not an LLM, for scoring and visa labels

**Status:** accepted

**Context.** Every user is scored against every job, about 17,000 at a time, and each new job is scored against every user. People make real decisions on the result, so they need to see why.

**Decision.** Matching and visa detection are plain TypeScript rules in `packages/shared`. Language models are optional and used only for reading and writing prose, with their output validated and checked against the source resume.

**Consequences**

- The same input always gives the same score, and each point can be explained.
- Scoring costs nothing per job and also runs in the browser.
- Accuracy can be tested in CI without keys or network access.
- Rules miss unusual phrasing. The [evaluation set](../EVALUATION.md) shows how much, and tells us when a model would be worth its cost.
