# 2. One domain package, two editions

**Status:** accepted

**Context.** A demo should need no account and no server bill. The product needs accounts, background work and email. Two separate codebases would soon disagree.

**Decision.** Both editions are the same Next.js app. In the browser edition, `lib/local/backend.ts` answers the API's routes on the device, using the same `packages/shared` code as the server.

**Consequences**

- A resume never leaves the device in the demo.
- A scoring or visa fix reaches both editions in one change.
- API routes used by the app must be answered twice. Features that need a server, such as email, exist only in the server edition.
- Browser storage limits how much one person can keep.
