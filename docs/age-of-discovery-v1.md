# Age of Discovery — original optional module, v1

Independent expedition atlas, not a replacement board or a copy of another
game's discovery scenarios. Default off; compatible with any combination of
Archipelago, Citadel and Living Nature.

* The server generates and persists a separate ordered 4×3 chart (small map)
  or 4×5 chart (large map) with a balanced shuffled set of five island habitats.
  Uncharted sectors expose only their IDs; neither players, spectators, bot
  planners nor history receive hidden island types. No random seed is exposed.
* Players can survey an uncharted sector on the western edge or orthogonally
  adjacent to any previously surveyed sector. The shared frontier grows
  organically. Survey only on one's normal main turn after rolling, once per
  turn, no active trade, for one wool and one grain. No owned port is required.
* A successful survey publicly reveals and claims the island, returning one
  sample card of its habitat's resource if available in the bank after paying.
  Every second survey grants one visible victory point; four surveys per seat
  maximum (two points), with a finite shared atlas. The base winner rule
  determines victory as usual. No extra mandatory phase or build graph.
* The map's small compass chip opens a compact fog chart; the user selects a
  highlighted frontier and confirms the supply cost. Revealed islands show
  the resource icon and player-colored claim. Localized rules and history.
* Version 2 capability is required for Discovery; v1 clients can still play
  rooms containing only the prior modules. Existing stored v1 and legacy
  rooms do not change. The survey action, sample, cost and claim persist
  atomically before the reveal is broadcast. Unrevealed sites remain hidden
  even after a game ends. No client can supply the island type.
* Initial balance (two supplies, optional sample, one point per pair) is
  provisional for private playtesting. Observe turn length and point economy.
