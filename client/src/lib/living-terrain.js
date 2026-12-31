// Original procedural illustration for the Living Isles working prototype.
// Pure SVG; no downloaded art, shaders, raster assets or external requests.
// Coordinate space: pointy-top hex, width 120, height 138.56.
// Art is deterministic and generated from trusted, fixed templates only.
export const HEIGHT = 138.564;
export const WIDTH = 120;
export const HEX_POINTS = '60,0 120,34.641 120,103.923 60,138.564 0,103.923 0,34.641';
const group = (x,y,s,body) => `<g transform="translate(${x} ${y}) scale(${s})">${body}</g>`;
const ellipse = (x,y,rx,ry,fill,opacity=1) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" opacity="${opacity}"/>`;
const path = (d,fill,extra='') => `<path d="${d}" fill="${fill}" ${extra}/>`;
const anim = (cls,phase,body) => `<g class="li-${cls}" style="animation-delay:calc(-${phase}s - var(--li-phase, 0s))">${body}</g>`;
const repeat = (n,fn) => Array.from({length:n},(_,i)=>fn(i)).join('');
const tree = (x,y,s,phase) => group(x,y,s,
  ellipse(2,1,12,4,'#163c37',.32)+
  anim('sway',phase,
  path('M-2 0 V-15 H2 V0Z','#775443')+
  path('M0 -40 -12 -21 -7 -22 -16 -8 0 -3 16 -8 7 -22 12 -21Z','#22664f')+
  path('M0 -40 0 -3 16 -8 7 -22 12 -21Z','#174c44')+
  path('M0 -40 -9 -22 -3 -24 0 -20Z','#6ba979')+
  path('M-12 -17 -16 -8 0 -3 0 -12Z','#38845f')));
const sheep = (x,y,s,phase) => group(x,y,s,
  anim('wander',phase,
    `<g data-pasture-sheep="true" transform="scale(${phase%2?-1:1} 1)">`+
    ellipse(0,4,13,4,'#3e5835',.23)+
    // Four hooves, not just rectangular pegs.
    path('M-7 0l-1 6h2.4L-4 0ZM-1 0v6h2L3 0ZM4 0l-1 5h2l2-5ZM8-1l1 6h2V-1Z','#786755')+
    path('M-8 6h2.4M-1 6h2M3 5h2M9 5h2','none','stroke="#4b4338" stroke-width="1.4" stroke-linecap="round"')+
    // Layered cream fleece with scalloped silhouette.
    path('M-11-3Q-15-7-11-10Q-12-14-6-14Q-3-18 2-15Q7-17 9-12Q14-12 14-7Q16-3 10 0Q7 3 2 1Q-2 4-7 1Q-12 2-11-3Z','#f8ebd2')+
    path('M-11-4Q-7-1-3-2Q1 1 5-2Q9-1 13-5Q14-1 10 0Q7 3 2 1Q-2 4-7 1Q-12 2-11-4Z','#c9b99a')+
    ellipse(-7,-9,3.9,3.4,'#fff4df',.72)+ellipse(2,-11,4.4,3.6,'#fff4df',.69)+
    anim('graze',phase,
      // Three-quarter face: two ears, two small eyes and a distinct muzzle.
      path('M7-10Q2-13 3-9Q4-6 8-7M15-10Q20-13 19-9Q18-6 15-7','#62574d','stroke="#4d473d" stroke-width=".55"')+
      path('M7-12Q10-15 14-12Q17-11 17-6Q16-1 12 0Q8 0 6-5Q5-9 7-12Z','#817367','stroke="#50483e" stroke-width=".7"')+
      path('M8-12Q10-15 14-12L14-10 9-10Z','#ead9ba')+
      ellipse(9,-7.4,.9,1.1,'#302d27')+ellipse(14.2,-7.4,.9,1.1,'#302d27')+
      ellipse(9.1,-7.7,.3,.3,'#fff5de')+ellipse(14.3,-7.7,.3,.3,'#fff5de')+
      ellipse(11.7,-2.9,3.3,2.3,'#b99d8a')+
      ellipse(10.6,-3.2,.55,.42,'#5a4d43')+ellipse(12.8,-3.2,.55,.42,'#5a4d43')+
      path('M11.7-2.5v1.1','none','stroke="#625047" stroke-width=".55" stroke-linecap="round"'))+
    '</g>'));
const wheat = (x,y,s,phase) => group(x,y,s,anim('wheat',phase,
  path('M0 0 Q-2 -12 1 -24 M0 -8 L-6 -14 M0 -13 L6 -19','none','stroke="#a8772c" stroke-width="1.4" stroke-linecap="round"')+
  path('M1 -24Q-4 -25 -2 -18Q2 -15 1 -24ZM-1 -15Q-8 -20 -7 -13Q-4 -9 -1 -15ZM2 -17Q9 -23 8 -16Q5 -12 2 -17Z','#ffe09a')+
  path('M0 -8Q-7 -13 -6 -7Q-3 -4 0 -8ZM2 -10Q9 -16 8 -10Q5 -6 2 -10Z','#edbd65')));
const rock = (x,y,s) => group(x,y,s,ellipse(2,2,11,4,'#433a40',.18)+path('M-11 -1 -7 -10 3 -13 11 -6 9 2 -4 4Z','#9b9f99')+path('M3 -13 1 -2 9 2 11 -6Z','#69787a')+path('M-7 -10 3 -13 1 -2 -11 -1Z','#d1d2c4'));
const mountain = (x,y,s) => group(x,y,s,ellipse(5,4,35,10,'#29474c',.23)+path('M-39 0 -19 -30 -5 -24 10 -67 39 -1 4 12Z','#6a8791')+path('M10 -67 4 12 39 -1Z','#435e72')+path('M10 -67 -5 -24 4 -18 10 -27 16 -18 23 -39Z','#f5f1e7')+path('M10 -67 16 -18 23 -39Z','#c6d7dd')+path('M-19 -30 -39 0 -10 1Z','#96a7a1')+path('M-19 -30 -5 -24 -10 1Z','#577d83'));
const hill = (x,y,s) => group(x,y,s,ellipse(2,6,45,13,'#754b39',.24)+path('M-47 7 -38 -9 -24 -20 -2 -24 14 -20 35 -7 47 8 4 23Z','#d58b5a')+path('M-47 7 -2 -24 14 -20 4 23Z','#edac71')+path('M14 -20 35 -7 47 8 4 23Z','#b96b45')+path('M-33 1 -17 -9 9 -11 26 -2 10 4 -11 5Z','#f6c28d')+path('M-19 10 -4 6 26 6 35 10 5 19Z','#9f593e'));
const bird = (x,y,phase) => group(x,y,1,anim('bird',phase,path('M-8 0Q-4 -4 0 0Q4 -4 8 0','none','stroke="#674f42" stroke-width="1.2" stroke-linecap="round"')));
const ground = (base,light,dark) => `<rect width="120" height="139" fill="${base}"/>`+
  path('M0 49 Q34 17 63 32T120 30V0H0Z',light)+
  path('M0 100 Q25 86 53 104T120 92V139H0Z',dark)+
  path('M-15 79Q35 51 78 66T135 50','none',`stroke="${light}" stroke-width="2.2" opacity=".48"`)+
  path('M-8 117Q30 101 53 116T128 96','none',`stroke="${light}" opacity=".45"`);

const scenes = {
  forest: () => ground('#578e68','#76ae79','#3b745c')+
    path('M-6 112 Q40 94 41 72 Q42 46 69 17','none','stroke="#c1ad83" stroke-width="11" opacity=".75"')+
    [[30,44,.72,1],[57,34,.69,2],[85,43,.7,0],[16,72,.91,2],[38,72,1,1],[96,77,1.1,3],[76,93,.85,1],[23,115,.98,0],[52,120,.82,2],[91,119,1.08,3]].map(a=>tree(...a)).join('')+bird(65,18,2),
  fields: () => ground('#d2aa59','#edce89','#ba8e49')+
    path('M-10 48 67 12 130 43 55 90Z','#b58546')+
    path('M-10 82 66 46 130 76 55 123Z','#dfbc66')+
    repeat(8,i=>path(`M${-16+i*13} 51l63 -30 M${-16+i*13} 88l63 -30 M${-16+i*13} 125l63 -30`,'none','stroke="#9d703d" stroke-width="1.6" opacity=".58"'))+
    repeat(6,i=>repeat(5,j=>wheat(15+j*21+(i%2)*7,31+i*17,0.56+(i%3)*.08,((i+j)%5)*.65)))+
    // Only round straw bales in the fields; decorative houses resemble game pieces.
    [[90,98,.83],[77,111,.65],[101,112,.56]].map(([x,y,s])=>group(x,y,s,
      '<g data-field-bale="true">'+ellipse(1,4,12,4,'#90672c',.25)+
      path('M-9-7Q-2-12 6-7L10-2Q11 5 3 7L-6 7Q-11 2-9-7Z','#c49a42')+
      ellipse(-6,0,6.7,7.5,'#edcc78')+
      path('M-8-3q6-5 7 2q-2 5-5 2q-2-2 1-3','none','stroke="#b58b3d" stroke-width=".9" stroke-linecap="round"')+
      path('M0-7l7 3M1-4l8 3M1 0l8 3M0 4l6 2','none','stroke="#f6dc8b" stroke-width=".9" opacity=".65"')+
      '</g>')).join(''),
  pasture: () => ground('#83ad6b','#b3ca83','#689359')+
    path('M-5 49Q42 67 77 40T126 34','none','stroke="#a0c7ac" stroke-width="8"')+
    path('M-5 49Q42 67 77 40T126 34','none','stroke="#d8eed4" stroke-width="1.4" opacity=".8"')+
    [[35,35,.72,0],[89,50,.85,2],[22,77,.95,1],[92,99,1,3],[43,113,.92,4]].map(a=>sheep(...a)).join('')+
    repeat(14,i=>ellipse((i*37+17)%114,22+(i*23)%99,1.2,.8,i%3?'#e3d5a0':'#f8efdf'))+
    path('M10 106L58 130 113 101','none','stroke="#c7a779" stroke-width="2.1"')+
    repeat(7,i=>path(`M${12+i*8} ${103+i*3.9}v-7`,'none','stroke="#85684b" stroke-width="2"')),
  hills: () => ground('#b8734d','#dcaa83','#9b5b42')+
    hill(70,39,.9)+hill(27,76,.79)+hill(84,102,.94)+
    group(25,111,.8,anim('cart',2,ellipse(3,4,17,5,'#4d392b',.25)+path('M-14 -10H3L9 0H-20Z','#744f38')+path('M-14 -10H3L7 -4H-16Z','#d9ad75')+ellipse(-10,1,4,4,'#4e4b43')+ellipse(3,1,4,4,'#4e4b43')))+
    group(84,29,1,anim('dust',1,ellipse(0,0,8,3,'#f2ccaa',.5)+ellipse(8,-3,5,2.5,'#f2ccaa',.4)))+
    repeat(4,i=>rock(18+i*15,82+(i%2)*10,.37)),
  mountains: () => ground('#6d9693','#9bb5a6','#527f7d')+
    mountain(38,58,.82)+mountain(82,64,.89)+mountain(55,96,1.05)+
    path('M5 119Q33 98 68 116T119 109','none','stroke="#d0e5d9" stroke-width="3.5" opacity=".75"')+
    repeat(5,i=>rock(15+i*22,113+(i%2)*10,.57))+
    group(75,18,1,anim('cloud',1,ellipse(-8,0,12,4,'#e9f0e5',.62)+ellipse(0,-3,9,4,'#e9f0e5',.57)+ellipse(10,0,10,3,'#e9f0e5',.7)))+
    bird(26,22,3),
  desert: () => ground('#d9ad77','#f2d4a1','#be8c5f')+
    path('M-10 58 Q29 23 64 54T132 38L132 77Q75 96 36 72T-10 80Z','#f0c78d')+
    path('M-10 110Q32 75 70 99T132 85V105Q79 130 33 113T-10 125Z','#f5ce96')+
    path('M-10 58 Q29 23 64 54T132 38 M-10 110Q32 75 70 99T132 85','none','stroke="#ae7953" stroke-width="1.5" opacity=".5"')+
    [[30,75,.7],[84,60,.9],[72,116,.65]].map(([x,y,s])=>group(x,y,s,ellipse(2,1,7,3,'#936f50',.3)+path('M0 0V-21 M0 -8Q-11 -7 -11 -19 M0 -13Q9 -10 9 -22','none','stroke="#497d64" stroke-width="5" stroke-linecap="round"')+path('M0 0V-21','none','stroke="#7bb07a" stroke-width="1.6"'))).join('')+
    group(37,99,1,anim('dust',2,path('M-16 1Q3 -5 14 -1 M-10 5Q9 0 23 3','none','stroke="#fae7c3" stroke-width="1.3" opacity=".85"'))),
  sea: () => ground('#448c9c','#69aeb1','#357888')+
    repeat(8,i=>group(0,i*19+5,1,anim('wave',i*.55,path('M-10 0Q6 -4 22 0T54 0T86 0T118 0T150 0','none','stroke="#9bd0cc" stroke-width="1.8" opacity=".8"'))))+
    group(67,76,1,anim('bob',1,ellipse(0,10,22,6,'#286574',.35)+path('M-19 2H20L11 12H-11Z','#9f724b')+path('M0 -28V3','none','stroke="#584a40" stroke-width="2"')+path('M-2 -26 -2 -2 -18 -2Z','#fff1d1')+path('M2 -20 2 -2 17 -2Z','#f0c596')))
};
export const terrainTypes = Object.keys(scenes);
export const terrainArt = (kind) => (Object.hasOwn(scenes,kind) ? scenes[kind]() : scenes.desert())+
  path('M60 0L120 34.641V103.923L60 138.564 0 103.923V34.641Z','none','stroke="#fff" stroke-opacity=".18" stroke-width="3"');
export const terrainCss = `
.li-sway,.li-wheat,.li-graze{transform-box:fill-box;transform-origin:center bottom}
.li-sway{animation:li-sway 3.8s ease-in-out infinite}
.li-wheat{animation:li-sway 2.6s ease-in-out infinite}
.li-wander{animation:li-wander 8s ease-in-out infinite}
.li-graze{animation:li-graze 5s ease-in-out infinite}
.li-cloud{animation:li-drift 8s ease-in-out infinite}
.li-dust{animation:li-dust 5s ease-in-out infinite}
.li-bird{animation:li-bird 6s ease-in-out infinite}
.li-wave{animation:li-drift 4s ease-in-out infinite}
.li-cart{animation:li-cart 9s ease-in-out infinite}
@keyframes li-cart{0%,100%{transform:translateX(-4px)}50%{transform:translateX(14px)}}
.li-bob{animation:li-bob 4s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
@keyframes li-sway{0%,100%{transform:rotate(-7deg)}50%{transform:rotate(9deg)}}
@keyframes li-wander{0%,100%{transform:translate(0,0)}45%,60%{transform:translate(17px,7px)}}
@keyframes li-graze{0%,100%{transform:rotate(0)}45%,65%{transform:rotate(16deg)}}
@keyframes li-drift{0%,100%{transform:translateX(-16px)}50%{transform:translateX(19px)}}
@keyframes li-dust{0%,100%{transform:translateX(-16px);opacity:.15}50%{transform:translateX(20px);opacity:.85}}
@keyframes li-bird{0%,100%{transform:translate(-19px,5px)}50%{transform:translate(22px,-7px)}}
@keyframes li-bob{0%,100%{transform:translateY(-1px) rotate(-2deg)}50%{transform:translateY(2px) rotate(2deg)}}
@media(prefers-reduced-motion:reduce){[class^="li-"]{animation:none!important}}
.living-paused [class^="li-"]{animation-play-state:paused!important}
`;
