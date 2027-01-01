# Original maritime art asset pack

Six player-owned scouting vessels, separate from the cosmetic neutral merchant
ship. Generated as an original isolated raster model, then colorized and
optimized locally. No third-party or official board-game art is used.

| Stable colorIndex | Sail | Asset |
|---|---|---|
| 0 | red | `scout-ship-0.webp` |
| 1 | blue | `scout-ship-1.webp` |
| 2 | gold | `scout-ship-2.webp` |
| 3 | green | `scout-ship-3.webp` |
| 4 | purple | `scout-ship-4.webp` |
| 5 | teal | `scout-ship-5.webp` |

All six sprites are 256 × 192 transparent WebP, combined 75,152 bytes.
They share the cream-sail hull model and differ only in the cloth colors.
The source vessel was generated for Living Islands with image generation,
with transparent background, horizontal bow east, plain triangular cloth
sail, and warm timber details. No logo/emblem/text or copied asset.

## Renderer integration

Import `SCOUT_SHIP_PHOTOS` from `client/src/lib/maritime-art.js`; index
with stable owner `colorIndex`, not current shuffled turn position. In
the realistic art mode, use the existing optional asset-preload hook
(`useArtAsset(photo)`) and keep the current SVG ship icon as fallback if
not selected, loading, unavailable/offline, or undefined. Do not modify
the authoritative edge state or hit region.

Render a sprite centered (not top-left aligned) on the existing midpoint
translate + edge rotation:

```jsx
<image href={photo} x={-24} y={-18} width={48} height={36}
  preserveAspectRatio="xMidYMid meet" pointerEvents="none" />
```

The bow points right. For undirected edges, normalize angle into
[-90°, 90°) before rendering so the mast is never flipped upside down.
The colored piece is decorative; retain existing route hit-target and
owner information for accessibility. Use the same piece in ghost, built,
and move-preview paths. Do not reuse this ship as a neutral port merchant
animation; its bright sail identifies an owned route, not a transient event.

Both 44 × 33 px overview and 60° rotated preview were visually validated.
All WebPs were reopened and alpha corners checked. This branch intentionally
contains assets and the import map only, not engine/runtime changes.
