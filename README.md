# Living Islands
Private browser multiplayer island-building game prototype, up to six seats.
Built on Preact, Cloudflare Workers and SQLite-backed Durable Objects. Original
animated SVG terrain. This is an invitation-only playtest, not a public release.

See [PROTOTYPE.md](PROTOTYPE.md) for setup, staging and the intellectual-property
review checklist, and [LICENSE](LICENSE) for upstream MIT notices.
The upstream README is retained at [UPSTREAM-README.md](UPSTREAM-README.md).

## Local
`npm ci && npm ci --prefix client && npm run dev`

## Private deployment
Existing Worker: `living-islands`, custom domain `islands.kramarenko.info`.
The Worker fails closed unless a strong `PREVIEW_PASSWORD` secret is configured.
Use the manual GitHub Actions workflow or Cloudflare Workers Builds as described
in PROTOTYPE.md. Do not publicly release this prototype without rights review.

## Friendly table pace and resume
The host can set a decision clock from 0 (off, default) to 24 hours, with
second-level precision, before starting. All clocks are advisory: timeouts never
pass a turn, discard a card, or forfeit a seat. The deadline is saved with the
server game, not with the local page. Discards and special-building decisions
have their own clocks. Rooms with a clock of at least one hour expire after 30 days without a game mutation;
other rooms after 7 days. The existing device-local **Your games** rejoin list
retains the private seat credential so players can close the tab and return on
the same browser, provided the room has not expired.

Players may explicitly enable hidden-tab turn alerts in Board Settings when the
browser supports notifications. These are local alerts while the game remains
open and connected, not background push or email. A completely closed/suspended
tab cannot receive them. Bots still pause in empty rooms and resume when an
actual player or spectator reconnects.
