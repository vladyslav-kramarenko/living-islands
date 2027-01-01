# Industrial Era — independently selectable module (v4 capability)

A long-term economy choice, not another point track. Each player may build one permanent workshop for one brick, one wood and one ore. Choose one of five specializations at construction; each takes two *different* resources and supplies a third. The bank pays the output; inputs return to the bank. The workshop gives no VP and does not run until the player's next main turn. At most one run per own main turn; cannot build/run during setup, roll, robber, discard, special building, another player's turn or an open trade. Ordinary trade, ports, construction and all other modules remain unchanged.

| Inputs (one each) | Output (one) |
|---|---|
| Wood, wool | Brick |
| Wool, grain | Wood |
| Grain, ore | Wool |
| Ore, brick | Grain |
| Brick, wood | Ore |

Each resource participates in exactly two input recipes and one output recipe. Mixed inputs deliberately complement rather than replace same-resource port trades. Recipe selection is permanent, public, and bound to the seat, not a physical building or Citadel project. Cost, bank availability and replay/phase guards are server authoritative; hidden bank counts remain hidden. Legacy rooms and protocol versions 1–3 continue to work without Industry; clients need v4 only to enter rooms with Industry. No change to gate, access, artwork, base victory target or compulsory phases. The compact pictogram opens a small modal with repeated resource icons, explicit build/run confirmation, success receipt, and public workshop roster. Both graphics modes retain their existing icons. Costs and conversion pacing are provisional until real playtests.

Verification: local engine checks all 64 combinations, old capabilities, valid/invalid actions, failure purity, bank conservation, hidden bank, save/reload, public history, scoring, and 3/6-seat autonomous games. Actual mobile Chromium/WebKit and Worker socket tests required before merge. No deployment claim in this document.
