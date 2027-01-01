# Archipelago v1 private playtest

This is an original Living Islands scenario, not a claim of compatibility with an official expansion. Classic is unchanged. At game creation enable the Archipelago expansion; no expansions is Classic (default). Citadel can independently be enabled for the combined variant.

- Archipelago uses the base 19/30 productive/desert land hexes, split into a larger home island and a smaller new island with a navigable channel between. The original resource inventory, number distribution, trade, robber, cards and victory target still apply. The home island always has all five productive resource types.
- Both initial settlements must be on the home island. You cannot build settlements in water. The robber stays on land.
- A link on a land-adjacent edge is a road; a link on a water-only edge is a fixed maritime route shown by your faction ship. It connects like a road. Both share the existing 15-link inventory, and both cost one wood and one brick; free setup links and route-building cards still work. Build onto the remote shore and place a legal settlement. Your first settlement there awards two extra victory points once per player. Later remote settlements earn normal points. Sea routes are permanent, no ship movement, fog-of-war, pirate mechanic, or copied official map/cards.
- The mode supports the same 2–4 / 2–6 small/large seat capacities, including any mix of humans and bots. No new paired-player implementation: existing legacy special-building option remains untouched. The bots can legally build routes and guard their decisions against sea settlements or robber placement.
- Mode and version are validated at creation and fixed in persisted room state. Existing saved rooms without metadata and old create clients default to classic; old clients can join classic but must refresh before joining an Archipelago room. Live state and replay retain static public map geometry; route type inferred from edge geometry, no hidden new state.
- Original local faction ship assets (from the separate maritime art commit) use stable color slots; SVG fallback on failed image load. New map uses existing ocean art and land-only coastline rendering. No public release or permissions change.

## Verification

Run `npm test` (includes `tests/test-expansions.js`), `npm run test:bots`, `npm run test:e2e` (includes create mode, independent expansion toggles, six-seat lobby, actual maritime route placement/reconnect), and Worker build checks. Existing classic tests must remain green. Before merging, review visual branch integration and test on actual target phones.

References and longer-term engine design are in the separate expansion architecture roadmap. Media and rule content are independent; retain all upstream MIT notices and existing private preview controls.
