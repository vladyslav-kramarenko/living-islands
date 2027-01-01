# Living Islands — guest public launch readiness

2026-12-31. Feature preparation; the production preview stays locked and noindexed.
No email, registration, account or challenge on normal game actions is introduced.

## Initial conservative budgets

| Control | Initial value |
|---|---|
| Maximum publicly accessible rooms, including pending creation reservations and explicitly retained private rooms | 30 globally (durable singleton) |
| New creation reservations per UTC day | 60 globally |
| New creation reservations per network/IP per UTC day | 8 |
| Creation attempts before Turnstile verification | 5 per IP / minute / Cloudflare location |
| Connection + lookup attempts | 30 per IP and 300 total per minute / Cloudflare location |
| Room connections | 16, of which at most 6 unbound; existing-room idle unbound sockets expire after ~30 s |
| Client frames | UTF-8 text max 16 KiB, 60 per 10 seconds per connection |
| Creation ticket | Signed, room-bound, 2 minutes, atomically claimed once |
| Room retention | Public unstarted/finished rooms expire after 48 hours of inactivity; ordinary running rooms 7 days, async running rooms 30 days; daily checks can add up to ~24 h |
| Pending unclaimed reservation | 2 minutes; pruned on the next reservation/claim or daily alarm |

These are operational guardrails, not monetary caps. Cloudflare native rate limits
are approximate and location-scoped, unlike the transactional global room/daily
caps. Rate-limited lookup rejects unknown room codes before a game Durable Object
is contacted; network requests, lookup calls, stored games, bots, assets, and
logs still consume platform resources. Shared NATs may encounter the IP limit;
changing IPs can evade that individual limit but not the global creation cap.
Legacy active private rooms remain stored until existing expiry and can be
explicitly retained in the public cap via a secret list (below). No public room
directory is added. Keep existing username/seat secret model. Legacy seats without
secrets cannot be claimed from public mode. A failed claimed slot remains counted
until cleanup; do not blindly delete the quota DO.

## Launch gates (owner-controlled)

1. Review exact PR and green build, unit tests, Wrangler bundle checks, bots and
   browser tests. Run real Cloudflare preflight behind the preview perimeter:
   create, join, reconnect, full/expired room, network interruption, frame limits,
   repeated challenge, wrong origin, concurrent reservations/claims, and release
   after empty-lobby deletion and idle cleanup. Test EN/RU/UK on phones and tablets.
2. In Cloudflare dashboard, create a **free** Turnstile managed widget restricted to
   islands.kramarenko.info. Set the site key as `TURNSTILE_SITE_KEY` (nonsecret
   variable or secret), and install `TURNSTILE_SECRET_KEY` and
   `ROOM_ADMISSION_SECRET` (at least 32 random characters) as Worker secrets.
   Do not put credentials into GitHub, screenshots or chats. Use the same Worker
   environment; real site and action `create_room` must match. Production refuses
   dummy Turnstile keys. Verify SQLite DO migration v2 and rate limit bindings.
3. If preserving currently active private games, set `LEGACY_ROOM_CODES` as a
   Worker secret containing the comma-separated room codes you explicitly wish
   to retain; omit if none. Every distinct retained code consumes one of the 30
   slots. Unlisted private games are not accessible in public mode, but are not
   deleted by launch. Keep the list small; manually remove expired legacy codes
   promptly. Do not include private codes in repo or monitoring logs.
4. Preflight with `PUBLIC_LAUNCH=true` AND `PREVIEW_REQUIRED=true`; no exposure
   to outside visitors. Confirm dashboard request/DO/storage/CPU/log usage and
   alarms; verify actual account plan and limits, configure available free usage
   alerts. Start with Cloudflare Free if suitable. Do not upgrade or incur paid
   credits without approval; if on Paid, budget alerts aren't a hard spend cap.
   Monitor 429/503, challenge failures, room allocation/cleanup, bot usage, and
   abnormal WebSocket traffic. Use coarse aggregate logs only; never log invite
   codes, IPs, tokens, seat secrets or raw request bodies. Verify platform logs'
   own retention/access policies separately. 
5. Rights/attribution: review original game name, commercial use of every source
   asset, fonts, third-party notices/licenses, and any upstream branding; owner
   sign-off on distribution. Confirm privacy notice and contact/abuse reporting.
6. Only after owner approval: release public metadata and canonical/indexing for
   the **public landing page**, not room URLs/session data; test robots/sitemap
   and Search Console per #22. Keep preview gate until the preflight passes,
   then explicitly set `PREVIEW_REQUIRED=false` while leaving `PUBLIC_LAUNCH=true`.
   If config missing, production fails closed. Disable alternate public Worker
   host if appropriate. Confirm production HTTP, live challenge, real invite
   flow, full-room limits, no exposed secret, and no unintended indexing.
7. Rollback: change `PREVIEW_REQUIRED=true` first to restrict visitors without
   destroying games. Leave quota schema intact; never delete the quota state
   to recover capacity without reconciling live rooms. Then diagnose/repair
   before reopening. Don't roll back the durable-object migration blindly.

## Guest-facing privacy notice draft (review before publication)

Players enter a nickname and receive an invite code. We store game state and
seat credentials to restore sessions; device storage remembers the session.
Invites grant access to the room, so share them only with intended players.
Cloudflare Turnstile checks new-room requests to mitigate automated abuse;
Cloudflare processes the challenge/network data. The admission service keeps
daily keyed network digests and coarse counts, not raw IP addresses in its quota
store; daily counters are removed on the next daily alarm (or reset on the next
reservation). Cloudflare infrastructure logs may separately handle network data.
Inactive game data is deleted after the retention windows above, with a daily
cleanup check. No account or email is necessary. Provide owner contact and
privacy policy link before launch; this draft is not a legal compliance review.

## Verification status

Local security tests cover signed tickets, challenge failure/mismatch/replay,
missing configuration, origin, limits, registry/unknown-room denial, one-time
claim and release, daily/global capacity and bounded frame size. CI runs these
in the existing test chain; actual Cloudflare configuration, managed widget,
browser/DO race and live usage remain preflight gates. The preview configuration
and its noindex metadata remain unchanged until explicit approval.

References: https://developers.cloudflare.com/turnstile/get-started/server-side-validation/
; https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/
; https://developers.cloudflare.com/durable-objects/platform/pricing/
