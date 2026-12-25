# Evaluation

Two things are measured: visa detection and match ranking. Both run in CI.

## Visa detection

`npm run eval:visa -w @copilot/shared` scores [`assessVisa`](../packages/shared/src/visa.ts) against [440 labelled postings](../packages/shared/eval/visa-labels.jsonl).

**Data.** Two random draws from the live index, at most one posting per company:

- 240 postings that contain any visa, sponsorship or work-rights word. Most use it in another sense ("executive sponsors", "Visa and Mastercard").
- 200 that name visas, immigration or sponsorship directly.

Each entry holds the lines on the subject, up to five. Labels are `sponsors`, `refuses` (including "must already have the right to work"), `silent`, or `ambiguous`. The 25 ambiguous ones are not scored. Postings alternate between a tuning half and a held-out half.

**Results** on the held-out half, 209 postings:

| Label | Precision | Recall | Postings |
|---|---|---|---|
| Sponsors | 100% | 82% | 22 |
| Refuses | 99% | 90% | 84 |
| Silent | 90% | 99% | 103 |

Overall: 93.8% correct, up from 78.5% with the previous rules on the same labels. The exact figures are in [results.json](../packages/shared/eval/results.json), which also feeds the product's accuracy page. CI fails if that file is stale or a score falls below the floor in [visa.mjs](../packages/shared/eval/visa.mjs).

**Limits**

- 22 sponsoring postings is a small number. One miss moves recall by about 5 points.
- One AI-assisted pass produced the labels, by the author of the rules. Nobody has checked them independently.
- Held-out *mistakes* were never inspected, but the held-out *score* was visible while the rules changed, and all postings were read for labelling. The true figure is probably somewhat lower.
- Three labels were corrected after the first run, when a review of postings cut short during labelling (in both halves, without looking at predictions) found lines that had been missed.
- Text is almost all English. Postings that never touch the subject are not included.

**What it taught us.** The first rules added up weighted phrases and mostly failed by staying silent: "sponsorship is not available" was missed while "we cannot sponsor" was caught. The rewrite works sentence by sentence with a fixed order: a refusal beats an offer, and an offer beats a general right-to-work line.

## Match ranking

[quality.spec.ts](../apps/api/src/modules/matching/quality.spec.ts) holds 28 hand-written cases: jobs a given candidate would or would not want near the top. A test fails if a good job scores below 75, a bad one scores 75 or more, or any bad job outranks a good one. When a ranking looks wrong, it becomes a case first and a fix second. For example, "Manager, Applied AI" once scored 100 for an engineer.

## Not measured yet

The quality of AI-written documents. The guardrails that remove invented facts are unit-tested, but no set of real model outputs has been scored.
