# Living Isles — private working prototype

Original procedural animated terrain study, based on the MIT-licensed
[ClubCatan 1.2.0](https://github.com/piyushd1/clubcatan) engine. Working name,
not a cleared trademark. The intended deployment is a password-gated private playtest at islands.kramarenko.info.

## Try the terrain study
Open `client/public/terrain-preview.html` as a local file in a modern browser.
It needs no server or internet. The board-size example shows how number
tokens remain legible. Pause or resume the environmental animation.
Regenerate with `node scripts/terrain-preview.mjs`.

## Try the game locally
Node.js 22+ recommended. Run `npm ci`, `npm ci --prefix client`,
`npm test`, then `npm run dev`. Share rooms only in an authorized private
environment. The board uses the same original SVG terrain module as the study.
The source continues to use the upstream game UI, terminology, and PWA
branding; this is not a finished independent release.

Cloudflare design: one SQLite-backed Durable Object per room; validate
every move server-side, stream filtered player state over WebSockets,
persist state before broadcasting. The Worker configuration targets the existing private-playtest domain; upstream automatic deployment has been disabled.

## Next engineering steps
1. Confirm six seats, complete extended-board play, reconnect, restart, and
   simultaneous actions using real clients. Check tablet/mobile rendering.
2. Implement and test the modern paired-player turn variant, or explicitly
   label the existing optional special-build/house rules; the upstream release
   disables special-building in its UI. Do not advertise official compatibility yet.
3. Add consistent original buildings, ports, UI, icons, and board backgrounds;
   measure frame times on midrange mobile hardware; offer motion controls.
4. Add private access controls before a hosted test; configure production only
   after IP review and explicit approval.

## License and publication boundary
The root LICENSE contains the required upstream copyright and MIT notices.
The new illustrated terrain templates are original procedural SVGs and contain
no downloaded art or official game assets. MIT licenses the covered code, not
third-party trademarks, artwork, rulebook text or other IP. Do not imply affiliation.
An upstream disclaimer and a free/non-commercial release are not a substitute
for checking rights. Audit remaining UI/labels/art and npm dependency licenses,
including bundled font notices, before publishing. Consult Canadian IP counsel
if releasing an online implementation publicly.

- Official IP guidelines: https://www.catan.com/guidelines-dealing-intellectual-property-catan
- Canadian trademark record: https://ised-isde.canada.ca/cipo/trademark-search/1472400?lang=eng
- CIPO copyright overview: https://ised-isde.canada.ca/site/ised/en/about-copyright
- US Copyright Office games overview: https://www.copyright.gov/register/tx-games.html

## Private Cloudflare staging (Living Islands)
The `Private Cloudflare preview` workflow is manual only (`workflow_dispatch`).
Add three repository Actions secrets: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` (Workers edit for your account), and `PREVIEW_PASSWORD` (random, at least 16 characters; preferably 24+). Never commit credentials. The preview config targets the existing Worker `living-islands` at `islands.kramarenko.info`. It checks a signed, expiring secure cookie before any static asset or WebSocket request. If the secret is missing, requests fail closed. Workers preview URLs for individual versions are disabled. Local development uses wrangler.local.jsonc. Set a Cloudflare rate-limit rule or Access policy before broad invite distribution. For Workers Builds, set the build command to `npm ci --prefix client && npm run build` and deploy command to `npx wrangler deploy`; set PREVIEW_PASSWORD as a secret on the Worker itself before deploying.

After deployment verify the published URL in an unauthenticated browser: login is shown; direct JS/assets and WebSockets return 401. Sign in and create a game, test join link, reconnect and six seats. This is an invitation-only playtest rather than production release.
