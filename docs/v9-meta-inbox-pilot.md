# V9 Smart Booking Inbox (pilot; NOT enabled in production)

Owner-only feature behind OWNER_META_INBOX=true and managed sessions. No home page widget, no public booking, no automated messages, no direct booking writes. Opening Settings > แชตจองคิว initiates a read-only scan and explicit draft review. The current booking form remains the only save path.

## Meta prerequisites
1. Create/select a Meta app with business login and Messenger/Instagram messaging permissions. Register exact OAuth callback https://adore-hair.onrender.com/owner/meta-inbox/callback.
2. Configure business login (if required, use META_LOGIN_CONFIG_ID for a business login configuration with user access token and selected Page assets). Grant pages_show_list, pages_read_engagement, pages_manage_metadata, pages_messaging, instagram_basic, instagram_manage_messages; verify exact approved permissions and API version in app dashboard. Instagram Professional account must be linked to the selected Page in this pilot. App Review/Advanced Access and business verification may be required for real customers.
3. Set Render secrets privately: META_APP_ID, META_APP_SECRET, META_PAGE_ID (only approved shop Page), optionally META_LOGIN_CONFIG_ID and META_GRAPH_VERSION (default v27.0). Do not commit secrets or request passwords. OWNER_META_INBOX stays off until live verification.
4. Owner authorizes in Meta's browser flow, then finishes from the initiating authenticated owner session. Tokens and OAuth state are only in server memory; pilot connections expire at most after 8h, and server restart requires reconnection. Persistent encrypted token store, data deletion workflow and cross-device sharing are not implemented. Review privacy notice and Meta terms before enabling real customer data.

## Pilot scan
Read most recent 20 conversations/channel and 20 messages/conversation; only customer messages within 30 days; deterministic Thai keyword matching, conservative explicit extraction, no AI calls. Relative Thai dates and ambiguous details left for human review. A result is NOT proof of an unbooked or confirmed appointment. Existing booking matches are warnings when explicit appointment date and exact phone/name or same stylist/time match; not exhaustive deduplication. No storage of raw messages, no webhook or background polling. Add a persistent imported-message/booking link and stronger intent detection before wider launch.

## Release gates
Mock tests only until shop authorizes. Verify app review, both real inboxes, OAuth callback, page selection, token expiry, source excerpts, duplicate warnings, draft handoff, no automatic write, no extra page controls, mobile and existing booking regressions. Never enable feature flag until these are checked.
