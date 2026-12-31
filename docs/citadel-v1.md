# Citadel v1 private playtest

An independent civic-defense scenario in Living Islands, not an official expansion compatibility claim. Select Citadel at creation; Classic and Archipelago remain independent options. The combined mode is disabled until specifically implemented and verified. Uses the same small / large maps, 2–6 seats, resource economy and setup as Classic.

## Original rule additions
- Matching dice advance a visible raid meter; the third mark causes a raid before the current production, then resets the meter. Every city without a permanent garrison becomes damaged. A damaged city yields one card instead of two until restored. Raids never inspect or transfer a private hand, and no city pieces are removed.
- Own cities gain three projects during a legal build phase: garrison (1 brick + 2 ore, protects permanently and repairs current damage), workshop (2 grain + 1 wool, +1 victory point once per city, requires intact city), repair (1 brick + 1 wood, restores yield if damaged).
- Server validation checks mode, actability, cost, city ownership (including physical corner aliases), existing state and victory; invalid commands do not alter state. All statuses are public. Project payment goes through the existing bank-derived inventory.
- Bot planners evaluate affordable legal projects, prioritizing repair/defense near raids and workshop VP near victory. No private-information access. Existing cards and robber behavior are unchanged.

## UI
Localized creation and lobby rules, compact raid meter with city-project sheet, actual costs, damaged/guarded/workshop markers over either art style, public replay frames and statistics, exact production animations using damaged-city yields. City upgrade is still done on the map. No official progress cards, movable knight tokens, commodity system, or official combined scenario is represented as complete.

## Verification
`npm test` includes deterministic raid, damage, repair, garrison, one-time workshop scoring, invalid actions, old-mode isolation and 3/6-seat autonomous gameplay. `npm run test:e2e` includes Citadel mode creation, disabled combination, visible meter and reload. Maintain preview gate and upstream notices; no public release authorized.
