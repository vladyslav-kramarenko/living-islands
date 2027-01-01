# Trading Dynasties — original module (v1)
Optional immutable game-creation selection, independently compatible with Classic and all other modules. Requires capability 3; v1/v2 clients still join their previously supported games. It does not alter the port/bank/player trade rules, map, ordinary resource production, clock, or existing rooms.

- Three public contracts, each a different original cargo order. Each asks for four resource cards (2 of one and 1 of each of two others).
- A player may fulfill one available contract on their own main phase after rolling (not during setup, special building, pending trade, discard or robber). Cards return to the regular bank; public +1 VP. Maximum two deliveries per player. Passing is always allowed.
- The delivered order is immediately replaced by a different type with a new unique offer ID. A stale/replayed command cannot buy another offer. No private contract deck, reserve, race-prone slot ID or hidden VP. Score uses the ordinary winner path.
- Three shared orders: Harbor (2 brick, lumber, wool), Granary (2 grain, brick, ore), Shipyard (2 lumber, wool, ore); Foundry and Textiles cycle in as orders are fulfilled. Server validates all costs, actor, phase, cap, active ID and resources; persists before notifying. Public projection explicitly copies orders and completed receipts, never rivals' hands.
- Compact map chip, visual repeated resource icons, one-screen dialog, localized EN/RU/UK labels, confirm, success receipt, public history count. Spectators can read only. Bots use public offers and their own hand, prioritizing a winning delivery or spare resources.

Provisional balancing: cost 4, cap 2 prevents contracts replacing settlement building as the dominant route. Test relative frequency and time-to-win in owner matches, especially stacked with Citadel/Discovery. No public release or real-device balance claim. Keep both graphic styles and private gate unchanged.
