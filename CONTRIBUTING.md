# Contributing

Bug reports are the most useful contribution, especially a job with the wrong visa label or a match that makes no sense. Please include the link to the posting.

## Making a change

1. Set up the project with [docs/SETUP.md](docs/SETUP.md).
2. Keep each pull request to one change and explain why it is needed.
3. Run the checks:

```bash
npm run build -w @copilot/shared && npm run build -w @copilot/connectors
npm run typecheck
npm test -w @copilot/api && npm test -w @copilot/connectors
npm run eval:visa -w @copilot/shared
```

## Rules of the project

- **Wrong label or ranking?** Add the case first, to [visa-labels.jsonl](packages/shared/eval/visa-labels.jsonl) or [quality.spec.ts](apps/api/src/modules/matching/quality.spec.ts), then fix the rule. Don't tune against the held-out half.
- **New job source?** Only public APIs, feeds or pages that allow it. No logins, and no working around bot protection.
- **Generated text** must never add facts that aren't in the person's resume.
- **Never commit** real resumes, keys or personal data.
