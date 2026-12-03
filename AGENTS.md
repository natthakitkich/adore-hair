# Adore Hair development rules

- Owner-only booking website. Customer self-booking, public queue display, queue audio and LINE approval are retired.
- Preserve existing owner UI, CSS cascade, responsive layout, behavior, API contracts, session security and booking rules unless the owner explicitly authorizes a change.
- Never remove or modify production customer records, tables, columns, functions, policies, cron jobs, backup routines or credentials as part of code cleanup. Do not run destructive SQL or use real customer data for tests. Existing owner booking operations and existing retention policy are not changed by this instruction.
- Keep historical online booking records and compatibility checks unless a separate verified migration is approved.
- Keep secrets in server-side environment variables; never commit real credentials.
- Work on a separate branch, test against isolated fixtures, and request approval before merging to main or deploying.
- Report every changed/deleted file, rationale, verification and remaining risks. Provide complete replacement files via the branch, not manual snippets.

- Optional PIN authentication must be server-side only, rate-limited, and configured in the hosting environment. Never commit the owner's PIN or weaken session signing.
