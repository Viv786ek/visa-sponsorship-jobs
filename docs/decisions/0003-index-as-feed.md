# 3. The published index feeds the server

**Status:** accepted

**Context.** The scheduled GitHub Actions job already collects and enriches every source. On a free host with 512 MB of memory, the server doing the same work peaked at 564 MB.

**Decision.** The job also publishes complete records as a compressed file, one job per line. When `JOB_FEED_URL` is set, the server streams that file in batches of 250 instead of collecting.

**Consequences**

- Import peaked at 249 MB in the same test.
- Sources are contacted once, not once per deployment.
- Server data can be up to six hours behind, plus the import interval.
- If the workflow stops, both editions go stale together. The interface shows when the index was last updated.
