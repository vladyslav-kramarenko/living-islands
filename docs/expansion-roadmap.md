# Living Islands: expansion architecture and delivery roadmap

**Status:** proposal, 2026-12-31; reviewed against main `6a1cb9de8cb33008958f2acfb1f994a8142d07c0`. Documentation only. Keep current invitation-only deployment, original artwork and base-game behavior.

## Recommendation

Build the extensibility foundation first, then an original **Archipelago** private-test mode (maritime routes) and **Citadel** (city specialization and defense). These working names are not trademark-cleared. The official expansion product pages are research references, not licenses. Water routes naturally build on our existing animated coast and hex geometry; a city-defense economy affects almost every subsystem. Do not attempt both at once. A combined mode is a late, separately tested scenario, not two unchecked switches.

### Primary research references

- [Seafarers official overview](https://www.catan.com/seafarers): variable island maps, maritime links, exploration, resource choices, sea hazards, scenario objectives; 5–6 player extension exists. Its official overview distinguishes supported and unsuitable combinations.
- [Cities & Knights official overview](https://www.catan.com/cities-knights): city specialization, commodities, deployed knight units, shared attack threat, event die, progress-card economy. Its 5–6 player extension exists. More than a base-game visual reskin.
- [Official edition compatibility notes](https://www.catan.com/compatibility) and [official turn policy update](https://www.catan.com/catan-fans/news/new-5-6-player-extensions-rule-available-download-now): 2025 edition's large-table mode uses paired turns, replacing the older special-building rotation. Pin the edition for any future conformance test. Do not silently label the current legacy rotation as modern official behavior.
- [Rightsholder IP policy](https://www.catan.com/guidelines-dealing-intellectual-property-catan) (indexed excerpt available at review time, live page could not be opened), [imprint](https://www.catan.com/imprint), [CIPO copyright guide](https://ised-isde.canada.ca/site/canadian-intellectual-property-office/en/guide-copyright). CIPO distinguishes unprotected ideas from protected expression; this does not itself clear a particular implementation or distribution.
- If authorized compatibility is ever in scope, consult edition-specific rules and FAQ links on the official product pages for behavior verification. Never commit copied text, card inventories, scans, layouts or illustrations.

## Current engine audit

| Area | Verified current implementation | Required expansion seam |
|---|---|---|
| Modes and map | `shared/gameLogic.js` `createGame(gameId, hostPlayer, isExtended, enableSpecialBuild, settings)` switches fixed 19/30 land-tile coordinate sets, token/port definitions, 4/6 slots, base card supply. `isExtended` only means large board. | Ruleset, map scenario, player capacity and turn policy must be separate. Don't overload `isExtended`. |
| Geometry | Axial coordinates, `normalizeVertex`, equivalent edge/corner keys; vertices store building/owner; edges store road/owner. | Single canonical topology graph for land/water, classify edge adjacency; avoid construction in water and alias duplication. |
| Routes | `canPlaceRoad`, `placeRoad`, internal `calculateRoadLength` traverse deduplicated physical graph with enemy-building barriers, current bound 15 roads/player. | Route kind and transition policy, movable endpoint, possible new blockers; mixed graph and increased piece count can make the current DFS exponential. |
| Economy | 5 fixed `RESOURCE_KEYS`, bank derived from hands against 19/24 card supplies. Trade, production, discard, costs and cards embedded in engine/validation. | Mode-specific card registry/supply, production, allowed trade map and conservation, no phantom inventory or private data leak. |
| Turn flow | waiting/setup/playing/finished; main/roll/robber/discard and optional legacy special-building rotation. Setup snake advances after road. | Mode-owned setup steps, turn actor policy, explicit required/optional obligations (who, what, when, blocking scope). |
| Scoring | `checkWinner` uses active player's visible+hidden VP and target; base road/army bonuses embedded. | Mode-scoped score sources, objective and eligibility; not UI-derived. |
| Transport and state | `party/server.js`: WebSocket + single Durable Object per room, validated commands, storage persist, state on wake, seven-day idle TTL. Bots and cleanup share one durable alarm. | Retain infrastructure, persist explicit versions and decisions. New deadlines must cooperate with one scheduler. |
| Privacy | `getPlayerView` filters player fields but spreads remaining top-level state except dice deck. | Explicit allowlisted top-level projections before adding hidden decks/fog. Distinct seat, spectator and replay views. |
| Validation and bots | `party/validate.js` strict registry and resource/card validators; `party/bots.js` `nextBotWork` is phase-specific, easy/medium/hard planner uses filtered view. | New action registry capabilities, no arbitrary payload; human and bot use same legal commands; bots must resolve all compulsory mode choices. |
| UI | `client/src/components/board/HexBoard.jsx`, `client/src/lib/game-ui.js`, `client/src/components/settings/TableRules.jsx` SVG map/camera, fixed resource/settings registries, local animation controls. | Keep existing board-first layout. Owned ships are real graph links, not decorative merchant ships triggered by port trade. |

## Proposed interfaces (not existing code)

Preserve exported entry points as compatibility adapters; don't rewrite the entire 106 KB engine. Pure mode modules under `shared/rules/` with a known registry, not code supplied from clients or room state.

```js
// Example metadata on new room (illustrative)
{
  schemaVersion: 2,
  ruleset: { id: 'base', version: 1, turnPolicy: 'legacy-special' },
  scenario: { id: 'base-small', version: 1 },
  maxPlayers: 4,
  modeState: {}
}
```

- `resolveRules(ruleset)`: versioned capabilities, action schemas, valid settings, card registries, setup, turn/production/cost/scoring policies, migration and filtered view functions. Scenario descriptor selects original map profile, seat range and objective; mode fixed after room creation, validated options changeable by host before start. Unknown mode/version/options rejected.
- Shared `topology`: compute canonical corners/edges and classify adjacency land-land/coast/sea-sea. Edge entity `{kind: null | 'road' | 'ship', owner}`; migrate old `road:true` via read adapter, preserve aliases during transition; stable IDs for reconnect/replay. Cache transient geometry, not hidden state in client.
- `reduce(state, command, context)`: validate before committing, stage atomic changes, emit typed domain events. Context binds authenticated actor and expected revision, injectable server RNG (secure production, deterministic fixtures). Failure preserves prior state: no payment, piece, turn or RNG advancement on rejected actions. Record random outcomes instead of re-rolling on replay.
- `obligations(state)` and `legalActions(view, actor)`: pending actor/action kinds, required and optional decisions; shared enumerator for highlighting and bot planner. Base mutators remain authoritative and revalidate. Use revision/decision ID for stale taps/retries.
- `viewFor(state, seatOrSpectator)`: positively allowlist public/private fields. Never leak unrevealed islands, deck order, opponents' hands, bot memory, future decisions or reconnect credentials. Replay only public events/snapshots with mode version and sequence; not raw requests. Preserve existing current-seat hidden views.
- Protocol: lobby create accepts known mode/profile/seat capacity/turn policy. Old create calls still produce base. New mode actions through same authenticated dispatcher and checks. Older client rejects/refreshes on unsupported mode rather than mutating. No switch midgame.
- Alarm: one arbiter selects next due bot obligation, trade deadline and room expiry; persist authoritative changes and deadlines before scheduling. Preserve audience-based bot pause and friendly no-forfeit default. Restore from storage after eviction; no timers requiring open player tabs.

## Prioritized implementation backlog and acceptance gates

| Phase | Deliverable | Acceptance gate |
|---|---|---|
| P0 | Characterize base with golden stored snapshots and actions for 3/4/5/6 seats, legacy special-build and off. Add mode metadata, migration, explicit state projections without changing behavior. | Existing unit/client/full-game/playtest/browser suite unchanged. No secrets in views, events, logs or history. Legacy in-progress room reconnects and continues same rules. |
| P0b | General turn obligations and separately named current paired policy, not automatic migration. | Verify active/paired 5+6 ordering against chosen rules, forbidden actions, ability to restart mid-obligation, mixed human/bot seats; legacy policy stays available and labelled. |
| P1a | Archipelago topology, original simple multi-island scenario, land/water tile kinds, maritime route occupancy, persistent ship visuals; 3–4 players under feature flag. | Aliased edge can't duplicate a route; land/sea/coast restrictions; no sea buildings/disconnected links; real player-owned ships distinct from cosmetic trade vessels. Hit targets and zoom work on phone. |
| P1b | Movable maritime links and mixed-route scoring; alternate production/placement obligations; original sea hazard and expedition objectives; mode-specific AI route/choice planner. | Atomic costs, route locks/blocks/loops/forks, piece conservation, legal transitions, no unrevealed tiles in view. Full seeded simulations either finish or report explicit diagnostic, never silent stall. Measure route algorithm worst-case before broad maps. |
| P1c | Archipelago 5–6 seat profile and bot support; fog/exploration only after stable basic mode. Original layouts/objectives. | Six full slots, e.g. 2 humans + 4 bots; reconnect interrupted ship/choice actions, bank conservation, public replay; CPU/payload budgets met. |
| P2a | Citadel economy: typed commodities and supply, production, discard/trade registry, mode-scoped setup/scoring; don't assume base card purchases or army bonus. | Conservation across every type, no negative balance, private affordability, mode currency UI; same base rules as before. |
| P2b | Citadel original board guard units/upgrade state, city improvements and defense structures, event-die threat, attack outcome policy; original progress effects and card text. Implement threat+defense before card library. | Authorized unit targets/range, blockers, ties, consequences when entities vanish, attack resolution persisted across restart; every effect legal/atomic. AI plans for defense risk and economic specialization, not blind roads. |
| P2c | Citadel 5–6 seats with explicit supported turn policy; balance, localized UI. | All levels and mixed groups resolve every compulsory response; deterministic simulations plus real-browser full matches. No hidden-information cheats. |
| P3 | Combined modes as independently tested scenario profile with explicit conflict policies (sea/land guard routes, hazards, scoring/commodity interactions). | Standalone modes stable first; only verified combinations allowed. Never expose unchecked combinations. |

## Quality and UI

- Mode cards/description and scenario selection localized EN/RU/UK, precise supported capacity, complexity and turn policy. Base stays default; unsupported settings hidden/disabled with reason. No official compatibility claim.
- Board remains large and interactive; own-color routes/units and distinct shapes, clear dice/numbers. Original artwork, no copied tiles; camera and placement confirmation consistent. Mode-only context panels, compact progress/defense indicators and accessible choices. Motion preferences normal/fast/off, reduced-motion support. Distinguish pending/confirmed actions.
- Replay/statistics use same typed events with mode/scenario versions; public paginated event/snapshot history, no raw submissions or hidden data. Particle effects correspond to actual authoritative event. No fictitious pre-replay history.
- Existing test entry points: `npm test`, `npm run test:bots`, `npm run test:smoke`, `npm run test:restart`, `npm run test:e2e`, `npm run build`, `npm run check:wrangler`. Extend them with version/migration, resource/piece conservation, graph invariants, failure purity, stale command, spectator privacy, deterministic simulator and Worker-alarm tests.
- Matrix: base 2 (house option), 3/4/5/6; each new mode 3/4 then 5/6; all-bot seeded engine, one human+AI, 2 humans+4 bots via real WS; Chromium and WebKit desktop/mobile. Reload/network loss/eviction mid-decision and incompatible-client handling; assert actual outcomes and no duplicate charges. Worst graph traversal measured at max pieces.
- Measure actual 6-seat maximum map on target mobile hardware: initial render, zoom/pan frame times and tap-to-preview latency. Proposed goals 60 fps modern phone, usable 30 fps fallback, p95 local preview under 100 ms, no overlay intercepting taps. Measure Worker CPU, durable writes, WS payload and history growth. Use bounded deltas/caching only when measurements justify it. Goals are not achieved benchmarks.

## Release and rights gates

- **Rights:** existing MIT LICENSE covers upstream code and requires its notices; it does not provide rights to rightsholder or BGA names/logos, art, card text, rulebooks, scenario maps or code. Preserve provenance and audit dependencies. Private/fan/noncommercial/disclaimer status is not a blanket legal exception. No copying protected material, public release or branded official compatibility without appropriate IP review/written authorization. Consult qualified IP counsel if public release is contemplated; see `PROTOTYPE.md`.
- **Decision:** confirm future mode is original inspired by general mechanical concepts, or authorized edition-specific compatibility. Original mode/scenario names, objectives, card text and design should have independent identity; no scraping BGA/private game assets. No legal claim from technical plan.
- **Engineering:** avoid `isExtended` overload, exponential path search, incompatible saves, hidden-deck leakage, competing bot/trade/timer changes to `persist()/onAlarm()`. Coordinate with current BGA-inspired trade/history/mode features and keep one durable alarm arbiter.
- **Private rollout:** feature flags default off; select only in new rooms. Lossless migration or previous compatible reducer for old saves; unsupported versions retain room and prompt compatible client, not delete. Rollback disables new mode creation while preserving existing matches. Verify existing preview password/access (direct assets/WS denied unauthenticated; authorized play/reconnect/six seats) without circumventing it. Green CI + review before merge/deploy.

This is a docs-only architecture backlog. Neither official expansion is implemented or licensed by this change.
