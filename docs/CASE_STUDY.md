# Case study: Job Copilot

## Who it is for

Software and data professionals who need a visa to take the job. They apply widely, hear back rarely, and often learn about sponsorship in the first call.

## The bet

Matching tools compete on resume rewriting. For this group the first question is different: *can this employer hire me at all?* Answer that reliably, with evidence, and everything after it saves more time.

## What was built, and why in this order

1. **A real job index.** Without real openings nothing else can be judged. Public career-board APIs were chosen over scraping: legal, stable and free.
2. **Visa reading with evidence.** Each label shows the sentence it came from, so a wrong label is easy to spot.
3. **An explainable score.** Rules rather than a model, so "why is this 62?" has an answer.
4. **Documents with guardrails.** Useful only if they don't invent experience, so generated text is compared with the original resume in code.
5. **A demo without sign-up.** The browser edition removes the account, the upload and the hosting bill at once.

## Trade-offs

| Chose | Gave up |
|---|---|
| Public boards only | LinkedIn-only roles; users can paste those in |
| Rules for scoring | Nuance a language model might catch |
| "Not mentioned" when unsure | Some real offers go unlabelled (18% in the test) |
| The resume stays on the device in the demo | Any usage data about what visitors do |

## What the evidence says

- Few postings offer sponsorship openly. In a December 2026 snapshot of 17,638 jobs, about 390 did, from about 50 employers, and roughly 1,300 ruled it out. Most say nothing.
- So the useful product is as much "skip these" as "apply here", which is why catching refusals was the first accuracy target.

## What is not known

There are no user numbers here because none have been collected. The open questions:

- Do people trust the label enough to skip a job?
- Is a list of sponsoring employers more useful than a ranked feed?
- Would someone pay for alerts?

## Next

1. Interview ten people who are searching with a visa constraint.
2. Host the server edition and measure one number: the share of new users who save or open a sponsoring job in their first session.
3. Have a second person label the evaluation set, then add German and French postings.
4. Add sponsor registers beyond the UK and the Netherlands.
