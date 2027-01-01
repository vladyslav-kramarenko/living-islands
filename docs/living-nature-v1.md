# Living Nature — original optional module, v1

A small, predictable weather cycle adds seasonal planning without an additional
mandatory action or overlay over the island. It is off by default and can be
combined with Archipelago, Citadel, and both map sizes.

- The weather changes when the full seating rotation is complete (main-game
  turn number and player count). Setup previews the first weather. The cycle:
  warm rain (grain), forest breeze (wood), sunshine (wool), mountain air (ore),
  dry spell (brick), then repeat.
- On a productive dice roll each seat already receiving the favored resource
  is eligible for one extra card **total**, regardless of cities or tiles.
  First satisfy the normal bank shortage rules; grant extras only if the
  remaining bank can pay all eligible seats. Thus the weather never reduces a
  normal payout. Robber-struck tiles do not produce; setup grants, theft,
  trades and development-card effects do not trigger the bonus.
- The map shows a small weather and resource +1 chip. Tap it for the whole
  cycle and next weather. Both existing art styles are retained. No new turn
  phase, timer, persisted weather counter or client-controlled weather.
- Public weather is derived deterministically from authoritative turn state,
  so reconnects and restarts don't reroll it. Bonus cards are included in
  existing distribution messages, history totals and private hand data.
- Tuning is intentionally gentle for an initial private playtest. Assess
  resource supply, game length, the effect of the first weather and whether
  map controls remain reachable on small screens before adding hazards.

## Module contract

Create requests can supply a canonicalized array of registered `modules` and
`moduleVersion:1`. The server validates the full array, rejects unknown or
duplicate IDs and inconsistent legacy mode aliases. Existing `mode` and
`modeVersion` still define the original map and city features; new modules
need not enumerate every possible combination. Legacy rooms without arrays
continue unchanged. Joining/spectating/reconnecting to a room using a new
module requires a client capability version that supports it. No module
selection may be edited after room creation. Future additions extend the
registry and introduce higher capabilities when required, while new clients
continue to support older rooms.
