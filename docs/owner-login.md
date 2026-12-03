# Owner login configuration (development branch)

The current production password mode is unchanged unless OWNER_PIN is configured. OWNER_PASSWORD (at least 12 characters), SESSION_SECRET (at least 32 characters), Supabase settings and APP_URL remain required as before.

To enable four-digit PIN mode **after approval and deployment**, set OWNER_PIN to four ASCII digits in the hosting environment, not GitHub. Leave OWNER_PASSWORD configured as a recovery option; remove OWNER_PIN and restart to return to password mode. While PIN mode is enabled, only the PIN is accepted. Existing signed sessions keep their 365-day behavior; switching credentials does not revoke existing cookies. Rotate SESSION_SECRET only after approval if existing sessions must be invalidated.

PIN protection: constant-time comparison for four digits; five failures per IP in a rolling 15-minute window; ten failures globally in 15 minutes; twenty globally in 24 hours. A blocked login returns HTTP 429 with Retry-After. The caps count failures and are not reset by a successful login. The limiter is in-process: restarts reset it, and instances do not share it. A public four-digit PIN is weaker than a long password and global caps can temporarily block legitimate logins. Use a non-obvious PIN and verify deployment topology, HTTPS and external durable rate limiting before enabling in production.

Run npm test in an isolated checkout. No database calls or production credentials are needed for the current unit/static tests. Before merging, test login, incorrect PIN, lockout, cookie renewal, logout, all booking flows, mobile/desktop rendering and backups. No production database modifications or deployment are authorized by this branch.
