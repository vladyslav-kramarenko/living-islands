/**
 * Lightweight inline-SVG icon set. We don't pull Material Symbols because:
 *  - It's 200+ KB of glyph data.
 *  - We only need ~15 icons across the app.
 *  - Inline SVG ships with the precache and always renders (no FOUC).
 *
 * Each component accepts `size` (default 20) and passes through any SVG props.
 * `stroke-linecap="round"` + `linejoin="round"` matches the naturalist aesthetic.
 */
import {useArtAsset} from '../../lib/art-preference.jsx';
import {RESOURCE_PHOTOS} from '../../lib/realistic-art.js';

function base(d, size, props) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      {d}
    </svg>
  );
}

export const Icons = {
  Play: ({ size = 20, ...p }) => base(<polygon points="6 4 20 12 6 20 6 4" fill="currentColor" stroke="none" />, size, p),
  ArrowLeft: ({ size = 20, ...p }) => base(<><path d="M19 12H5" /><path d="M12 19l-7-7 7-7" /></>, size, p),
  Copy: ({ size = 20, ...p }) => base(<><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></>, size, p),
  Check: ({ size = 20, ...p }) => base(<polyline points="20 6 9 17 4 12" />, size, p),
  Clock: ({ size = 20, ...p }) => base(<><circle cx="12" cy="12" r="9" /><polyline points="12 7 12 12 15 14" /></>, size, p),
  Settings: ({ size = 20, ...p }) => base(<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></>, size, p),
  Dice: ({ size = 20, ...p }) => base(<><rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="8.5" cy="8.5" r="1.25" fill="currentColor" stroke="none" /><circle cx="15.5" cy="15.5" r="1.25" fill="currentColor" stroke="none" /><circle cx="15.5" cy="8.5" r="1.25" fill="currentColor" stroke="none" /><circle cx="8.5" cy="15.5" r="1.25" fill="currentColor" stroke="none" /></>, size, p),
  Workshop: ({size=20,...p}) => base(<><path d="M3 20V10l6 3V8l6 4V3h4v17z"/><path d="M7 17h2m4 0h2"/></>,size,p),
  Hammer: ({ size = 20, ...p }) => base(<><path d="M14 4l6 6-4 4-6-6z" /><path d="M10 8l-7 7 3 3 7-7" /></>, size, p),
  Swap: ({ size = 20, ...p }) => base(<><polyline points="17 1 21 5 17 9" /><path d="M3 11V9a4 4 0 0 1 4-4h14" /><polyline points="7 23 3 19 7 15" /><path d="M21 13v2a4 4 0 0 1-4 4H3" /></>, size, p),
  Cards: ({ size = 20, ...p }) => base(<><rect x="3" y="6" width="12" height="16" rx="2" transform="rotate(-8 9 14)" /><rect x="9" y="4" width="12" height="16" rx="2" /></>, size, p),
  People: ({ size = 20, ...p }) => base(<><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></>, size, p),
  Grid: ({ size = 20, ...p }) => base(<><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="14" y="14" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /></>, size, p),
  Road: ({size=20,...p}) => base(<><path d="M4 21L10 3h4l6 18z"/><path d="M12 6v3m0 3v3m0 3v2"/></>,size,p),
  Home: ({ size = 20, ...p }) => base(<><path d="M3 11l9-7 9 7v10a2 2 0 0 1-2 2h-4v-7H9v7H5a2 2 0 0 1-2-2z" /></>, size, p),
  Book: ({ size = 20, ...p }) => base(<><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20v3H6.5A2.5 2.5 0 0 1 4 17.5z" /><path d="M6.5 2H20v15H6.5A2.5 2.5 0 0 1 4 14.5v-10A2.5 2.5 0 0 1 6.5 2z" /></>, size, p),
  X: ({ size = 20, ...p }) => base(<><path d="M18 6L6 18" /><path d="M6 6l12 12" /></>, size, p),
  UserPlus: ({ size = 20, ...p }) => base(<><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="8.5" cy="7" r="4" /><line x1="20" y1="8" x2="20" y2="14" /><line x1="23" y1="11" x2="17" y2="11" /></>, size, p),

  // Shared illustrated resource tokens, readable without text or colour alone.
  Brick: ({ size = 20, ...p }) => base(
    <g stroke="#783e2d" strokeWidth="1.15">
      <path d="M2 8l4-3h15v5l-4 3H2z" fill="#dc8b63"/><path d="M2 8h15v5H2z" fill="#b55738"/><path d="M17 8l4-3v5l-4 3" fill="#94442e"/>
      <path d="M4 15l4-3h14v5l-4 3H4z" fill="#e39a70"/><path d="M4 15h14v5H4z" fill="#c46b46"/><path d="M18 15l4-3v5l-4 3" fill="#97462f"/>
    </g>, size, p),
  Wood: ({ size = 20, ...p }) => base(
    <g stroke="#284b35" strokeWidth="1.1">
      <path d="M12 2l6 8h-3l6 7h-7v4h-4v-4H3l6-7H6z" fill="#3e8a57"/><path d="M12 2v15h9l-6-7h3z" fill="#2c6944"/><path d="M10 17h4v4h-4z" fill="#a37648"/>
    </g>, size,p),
  Sheep: ({ size = 20, ...p }) => base(
    <g stroke="#6b5944" strokeWidth="1.2">
      <path d="M6.4 15.5v4m7-4v4" stroke="#4e4538" strokeWidth="2"/>
      <path d="M3 11a3.4 3.4 0 0 1 2.5-3.3 3.4 3.4 0 0 1 5.1-1.5 3.8 3.8 0 0 1 5.6 1.2 3.3 3.3 0 0 1 1.4 5.7 3.5 3.5 0 0 1-5 3.5 4.2 4.2 0 0 1-5.9-.4A3.7 3.7 0 0 1 3 11z" fill="#fff5dd"/>
      <path d="M16 7q3-2 4 1l1 3q1 2-1 3l-3 1q-2 0-2-2z" fill="#716250"/><circle cx="19" cy="10" r=".6" fill="#fff" stroke="none"/>
    </g>,size,p),
  Hay: ({ size = 20, ...p }) => base(
    <g stroke="#8d600e" strokeWidth="1.15">
      <path d="M12 3v19" stroke="#9b721b" strokeWidth="1.8"/>
      <path d="M12 8Q6 8 6 3q6 0 6 5m0 1q6 0 6-5-6 0-6 5M12 13Q5 13 5 8q7 0 7 5m0 1q7 0 7-5-7 0-7 5M12 18Q5 18 5 13q7 0 7 5m0 1q7 0 7-5-7 0-7 5" fill="#eac35f"/>
    </g>,size,p),
  Ore: ({ size = 20, ...p }) => base(
    <g stroke="#42556a" strokeWidth="1.2">
      <path d="M2 19l4-8 5-3 3 5-3 7z" fill="#8ca3ad"/><path d="M10 20l4-11 6-2 3 12z" fill="#5d788a"/><path d="M6 11l5-3 3 5-4 3z" fill="#cfdbdd"/><path d="M14 9l6-2 3 12-5-4z" fill="#a7bec3"/>
    </g>,size,p),
  Anchor: ({size=20,...p}) => base(<g stroke="#315569" strokeWidth="2.1"><circle cx="12" cy="5" r="2.5"/><path d="M12 8v12M7 10h10M3 14c0 4 4 6 9 6s9-2 9-6M2 17l1-3 3 1m16 2-1-3-3 1"/></g>,size,p),

  // Trophy: cup on a short base, for VP dev cards.
  Trophy: ({ size = 20, ...p }) => base(
    <>
      <path d="M7 3h10v4a5 5 0 0 1-10 0Z" />
      <path d="M7 5H4a2 2 0 0 0 0 4h3" />
      <path d="M17 5h3a2 2 0 0 1 0 4h-3" />
      <path d="M10 13h4v3a2 2 0 0 1-2 2 2 2 0 0 1-2-2Z" />
      <path d="M8 21h8" />
    </>,
    size, p
  ),
};

// Convenient map from resource id → icon component (for data-driven rows).
function resourceIcon(resource,Vector){
  return function ResourcePicture({size=20,...props}){
    const photo=RESOURCE_PHOTOS[resource],ready=useArtAsset(photo);
    // Keep the SVG API: x/y are used by port signs and animated resources.
    if(!ready)return <Vector size={size} {...props}/>;
    return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" {...props}>
      <image data-resource-photo={resource} href={photo} width="24" height="24" preserveAspectRatio="xMidYMid meet"/>
    </svg>;
  };
}
export const ResourceIcons = {
  brick: resourceIcon('brick',Icons.Brick),
  lumber: resourceIcon('lumber',Icons.Wood),
  wool: resourceIcon('wool',Icons.Sheep),
  grain: resourceIcon('grain',Icons.Hay),
  ore: resourceIcon('ore',Icons.Ore),
};

export default Icons;
