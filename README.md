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
