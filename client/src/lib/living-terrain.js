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

/* Material library: hand-painted albedo paired with a northwest light.
 * All micro-geometry is compound paths in shared definitions, not filters or
 * individual particle nodes. Tile-local seeds vary the layout, not game state.
 */
const randomFor = seed => {
  let state=(seed|0)>>>0;
  return ()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
};
const f=n=>Number(n.toFixed(2));
const gradient=(id,stops,radial=false)=> {
  const tag=radial?'radialGradient':'linearGradient';
  const coords=radial?'cx="27%" cy="16%" r="96%"':'x1="0%" y1="0%" x2="100%" y2="100%"';
  return '<'+tag+' id="li-mat-'+id+'" '+coords+'>'+stops.map(parts=>'<stop offset="'+parts[0]+'" stop-color="'+parts[1]+'"'+(parts[2]!=null?' stop-opacity="'+parts[2]+'"':'')+'/>').join('')+'</'+tag+'>';
};
const material=(id)=>'url(#li-mat-'+id+')';

function grainPattern(id,w,h,count,seed,streak=false){
  const rng=randomFor(seed);
  const paths=['','',''];
  for(let i=0;i<count;i++){
    const x=f(rng()*w),y=f(rng()*h),a=f(.35+rng()*(streak?2.7:1.15)),b=f(.18+rng()*.55);
    paths[i%3]+='M'+x+' '+y+'l'+a+' '+(-b)+' '+f(a*.6)+' '+f(b*1.2)+' '+(-a)+' '+b+'z';
  }
  return '<pattern id="li-mat-'+id+'" width="'+w+'" height="'+h+'" patternUnits="userSpaceOnUse" patternTransform="rotate(-14)">'+
    path(paths[0],'#fff8cb','opacity=".23"')+path(paths[1],'#213d36','opacity=".17"')+path(paths[2],'#795c37','opacity=".18"')+'</pattern>';
}

const baseColors={
  forest:['#89bc72','#457c4c','#2a5638'],
  fields:['#f8d77c','#d5a13c','#9e6826'],
  pasture:['#c0df83','#7bb55b','#538d47'],
  hills:['#f4b37d','#c67949','#91513e'],
  mountains:['#a5b8b3','#6a8988','#425e66'],
  desert:['#fde0a3','#d5a462','#ae7747'],
  sea:['#82cfcb','#448e9e','#286c88'],
};
const palettes=Object.entries(baseColors).map(([kind,c])=>gradient('ground-'+kind,[[0,c[0]],[.56,c[1]],[1,c[2]]],true)).join('');
const castShadow=(x,y,rx,ry)=>ellipse(x+5,y+3,rx,ry,'#233f36',.18)+ellipse(x+2,y+1,rx*.67,ry*.68,'#263930',.26);
const asset=(id)=>'<use href="#li-mat-'+id+'"/>';
const pineArt=(id,peak,wide,colors) => {
  const a=wide; // silhouette, with layered natural branch tips
  const shape='M0 '+peak+' Q'+(-a*.24)+' '+(peak+7)+' '+(-a*.56)+' -24 l3 0 -'+f(a*.45)+' 12 4-1 -'+f(a*.24)+' 8 Q0 0 '+a+' -5 l-5-7 4 1 -'+f(a*.54)+' -12 h3 Q'+f(a*.24)+' '+(peak+7)+' 0 '+peak+'Z';
  return '<g id="li-mat-'+id+'">'+path('M-1.9 1L-1.2-15H1.4L2.1 1Z','#685039')+
    path(shape,material(colors))+
    path('M0 '+peak+'Q2-27 7-17L'+a+' -5 Q0 0 0-8Z','#173f34','opacity=".39"')+
    path('M0 '+peak+'Q-3-29-7-24L-4-24-11-14-7-15-15-6-1-9-2-17-1-25Z','#bddb83','opacity=".43"')+
    path('M-10-19q4 0 7-4 M-13-12q6 0 9-5 M-14-6q8 1 12-4 M4-20l6 3 M3-13l9 4 M4-7l9 2','none','stroke="#d5e4a8" stroke-width=".65" opacity=".26" stroke-linecap="round"')+'</g>';
};
const broadleafArt='<g id="li-mat-tree-broad">'+
  path('M-2.5 2L-1.5-18 2-18 3 2Z','#76543a')+
  path('M-1-14Q-15-8-17-20Q-23-29-12-34Q-13-45 0-44Q12-46 15-35Q28-31 20-18Q18-9 8-13Z',material('foliage-broad'))+
  path('M0-43Q-13-40-12-34Q-22-29-16-23Q-6-28-4-22Q1-23 0-43Z','#b4d88a','opacity=".53"')+
  path('M2-42Q16-41 15-35Q28-31 20-18Q17-8 8-13Q0-18 2-42Z','#1b5940','opacity=".27"')+
  path('M-13-31l4-3 M-15-24l5-2 M2-35l4 2 M9-27l5 1 M4-18l4 1','none','stroke="#d0e29a" stroke-width="1.3" opacity=".43" stroke-linecap="round"')+'</g>';
const wheatAsset='<g id="li-mat-wheat-stalk">'+
  path('M0 0 Q-2 -12 1 -24 M0 -8 L-6 -14 M0 -13 L6 -19','none','stroke="#99662a" stroke-width="1.4" stroke-linecap="round"')+
  path('M1 -24Q-4 -25 -2 -18Q2 -15 1 -24ZM-1 -15Q-8 -20 -7 -13Q-4 -9 -1 -15ZM2 -17Q9 -23 8 -16Q5 -12 2 -17Z',material('wheat-grain'))+
  path('M0 -8Q-7 -13 -6 -7Q-3 -4 0 -8ZM2 -10Q9 -16 8 -10Q5 -6 2 -10Z','#edb845')+
  path('M-1-24v5M-7-16l4 2M7-20l-3 4','none','stroke="#fff1ae" stroke-width=".8" stroke-linecap="round"')+'</g>';
export const terrainMaterials = palettes+
  gradient('foliage-pine',[[0,'#a4ce75'],[.30,'#4d9861'],[.64,'#226748'],[1,'#17473c']])+
  gradient('foliage-spruce',[[0,'#9ac4a1'],[.35,'#477d62'],[1,'#1e513f']])+
  gradient('foliage-broad',[[0,'#b1d86f'],[.45,'#6da85b'],[1,'#317747']])+
  gradient('wheat-grain',[[0,'#fff2ad'],[.45,'#f7cf65'],[1,'#c98a30']])+
  gradient('rock',[[0,'#c6cbc0'],[.5,'#889d9b'],[1,'#526f72']])+
  gradient('mountain-sun',[[0,'#a3b9b8'],[.48,'#849f9f'],[1,'#496d6a']])+
  gradient('mountain-shadow',[[0,'#7899ac'],[.55,'#4f6c81'],[1,'#385664']])+
  gradient('snow',[[0,'#fffdf3'],[.45,'#e5f0ec'],[1,'#9bbecb']])+
  gradient('clay',[[0,'#ffd29c'],[.46,'#de9262'],[1,'#a45a42']])+
  gradient('clay-shadow',[[0,'#ce8d5a'],[.65,'#9d543e'],[1,'#7b4037']])+
  gradient('dune',[[0,'#ffe6ad'],[.57,'#edbb75'],[1,'#ba8148']])+
  gradient('sun-veil',[[0,'#fff2c2',.19],[.42,'#fff5cc',.045],[1,'#273e3d',.12]])+
  grainPattern('grain',47,37,106,72813)+grainPattern('sediment',61,51,74,3387,true)+
  pineArt('tree-pine',-42,17,'foliage-pine')+pineArt('tree-spruce',-48,13,'foliage-spruce')+broadleafArt+wheatAsset;

const tree = (x,y,s,phase,kind='pine') => group(x,y,s,
  castShadow(5,0,14,5)+anim('sway',phase,asset('tree-'+kind)));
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
const wheat = (x,y,s,phase) => group(x,y,s,anim('wheat',phase,asset('wheat-stalk')));

const rock = (x,y,s) => group(x,y,s,castShadow(2,0,11,4)+
  path('M-11 -1 -7 -10 3 -13 11 -6 9 2 -4 4Z',material('rock'))+
  path('M3 -13 1 -2 9 2 11 -6Z','#506b70')+
  path('M-7 -10 3 -13 1 -2 -11 -1Z','#ced1bc')+
  path('M-6-9l7 7M-3-7l3-2M2 1l6-4','none','stroke="#718a86" stroke-width=".6" opacity=".65"'));
const mountain = (x,y,s) => group(x,y,s,
  castShadow(7,9,40,12)+
  path('M-42 1 -27 -25 -21 -22 -11 -40 -3 -25 11 -70 23 -39 29 -35 42 -2 22 5 4 12 -18 8Z',material('mountain-sun'))+
  path('M11 -70 8 -38 4 -10 4 12 22 5 42 -2 29 -35 23 -39Z',material('mountain-shadow'))+
  path('M-21-22-11-40-3-25-9-13-27 4-18-10Z','#9baea3')+
  path('M-42 1-27-25-21-22-28-3-17 8Z','#6d8881')+
  path('M11 -70 -3 -25 4-30 8-24 11-33 20-26 23-39Z',material('snow'))+
  path('M11-70 11-33 20-26 23-39Z','#c1d8df')+
  path('M-11-40l-6 12 5-2 5 2 4-3Z','#e0eae3')+
  path('M3-26-9-9-16-2M-4-18-3-9-7-4M-17-10-29-1M7-16l11 14M18-25l8 8 7 12M22-14l5 4M27-6l5 4','none','stroke="#d7ddd0" stroke-width="1.1" stroke-linecap="round" opacity=".42"')+
  path('M10-30 8-19 1-3 4 12M-16-14l-3 9-6 4M24-27l-2 11 8 12','none','stroke="#344e58" stroke-width="1.1" opacity=".4" stroke-linecap="round"'));
const hill = (x,y,s) => group(x,y,s,castShadow(7,8,45,13)+
  path('M-47 7Q-41-12-22-20Q-5-31 13-21Q34-10 47 8L31 16 4 23 -27 17Z',material('clay'))+
  path('M13-21Q34-10 47 8L31 16 4 23 7 8Z',material('clay-shadow'))+
  path('M-37-1Q-24-14-8-17Q5-22 19-11L26-2 10 4-11 5Z','#f7c18b')+
  path('M-33 2Q-19-4-7-6T24-3M-35 9Q-13 6 3 10T34 9M-17 15Q1 12 15 16','none','stroke="#9e583d" stroke-width="1.2" stroke-linecap="round" opacity=".68"')+
  path('M-35 0Q-22-12-8-14T17-9M-28 9Q-10 5 6 9M-11 13l17 2','none','stroke="#ffe2ab" stroke-width=".9" opacity=".63" stroke-linecap="round"')+
  path('M-15-15l-3 2M-7-12l5 1M4-6l7 2M-26 11l5-1M16 14l8-2','none','stroke="#a86347" stroke-width="1.3" opacity=".53" stroke-linecap="round"'));
const bird = (x,y,phase) => group(x,y,1,anim('bird',phase,path('M-8 0Q-4 -4 0 0Q4 -4 8 0','none','stroke="#674f42" stroke-width="1.2" stroke-linecap="round"')));

const surface=(id,opacity=1,extra='')=>'<rect width="120" height="139" fill="'+material(id)+'" opacity="'+opacity+'" '+extra+'/>';
const ground=(kind,light,dark,seed=0)=>{
  const rng=randomFor(seed+991);
  const a=f(rng()*13-6),b=f(rng()*14-7);
  // Muted macro contour bands add relief; lighter top-left and darker lower
  // right are true of every material, so the tiles read as one landscape.
  return surface('ground-'+kind)+
    path('M-8 '+(48+a)+'Q30 '+(18+a)+' 65 '+(31+a)+'T128 23V0H-8Z',light,'opacity=".36"')+
    path('M-8 '+(100+b)+'Q25 '+(81+b)+' 52 '+(97+b)+'T128 87V139H-8Z',dark,'opacity=".31"')+
    path('M-10 '+(78+a)+'Q36 '+(50+a)+' 78 '+(65+a)+'T132 47','none','stroke="'+light+'" stroke-width="1.7" opacity=".36"')+
    path('M-8 '+(117+b)+'Q30 '+(101+b)+' 53 '+(116+b)+'T128 96','none','stroke="'+light+'" opacity=".29"')+
    '<g transform="translate('+f(-rng()*12)+' '+f(-rng()*12)+')"><rect width="138" height="153" fill="'+material('grain')+'" opacity=".82"/></g>';
};
const jitter=(seed,points,range=4)=> {
  const rng=randomFor(seed);
  return points.map(([x,y,s,phase],i)=>[f(x+(rng()-.5)*range),f(y+(rng()-.5)*range),f(s*(.9+rng()*.21)),phase,i]);
};
const flowerTufts=(seed,n=22)=>{
  const rng=randomFor(seed+9173);
  let stems='',cream='',gold='';
  for(let i=0;i<n;i++){
    const x=f(9+rng()*102),y=f(10+rng()*120),h=f(1+rng()*2.3);
    stems+='M'+x+' '+y+'l-.7 '+(-h)+'m.7 '+h+'l1.7 -2.1';
    if(i%3===0)gold+='M'+x+' '+f(y-h)+'h1.1';
    else cream+='M'+x+' '+f(y-h)+'h.8';
  }
  return path(stems,'none','stroke="#466f3d" opacity=".43" stroke-width=".58" stroke-linecap="round"')+
    path(cream,'none','stroke="#fff0c7" stroke-width="1.25" stroke-linecap="round"')+
    path(gold,'none','stroke="#f6ce4b" stroke-width="1.45" stroke-linecap="round"');
};
const scenes = {
  forest: seed => ground('forest','#b0ce88','#234a35',seed)+
    path('M-6 113Q40 94 41 72Q42 46 69 17','none','stroke="#294f35" stroke-width="15" opacity=".38" stroke-linecap="round"')+
    path('M-6 112Q40 94 41 72Q42 46 69 17','none','stroke="#c8af77" stroke-width="9" opacity=".8" stroke-linecap="round"')+
    path('M-6 110Q38 94 39 71Q40 48 67 16','none','stroke="#e9d19a" stroke-width="2.1" opacity=".7"')+
    flowerTufts(seed,15)+
    jitter(seed,[[23,42,.64,1],[46,39,.66,0],[68,35,.57,2],[91,49,.73,1],[12,69,.78,2],[32,65,.86,1],[99,73,.96,3],[81,83,.77,1],[22,92,.84,0],[42,102,.82,2],[13,118,.82,1],[55,123,.78,0],[94,121,.98,3],[82,108,.77,2]],7).sort((a,b)=>a[1]-b[1]).map(([x,y,s,phase,i])=>tree(x,y,s,phase,['pine','spruce','pine','broad','pine','spruce'][(i+Math.abs(seed%6))%6])).join('')+bird(65,18,2),
  fields: seed => ground('fields','#ffe8a4','#a36e2b',seed)+
    path('M-10 48 67 12 130 43 55 90Z','#a9752d','opacity=".42"')+
    path('M-10 82 66 46 130 76 55 123Z','#f0c565','opacity=".6"')+
    repeat(8,i=>path('M'+(-16+i*13)+' 51q23-12 63-30 M'+(-16+i*13)+' 88q23-12 63-30 M'+(-16+i*13)+' 125q23-12 63-30','none','stroke="#936329" stroke-width="1.8" opacity=".44"'))+
    repeat(8,i=>path('M'+(-15+i*13)+' 49q23-12 63-30 M'+(-15+i*13)+' 86q23-12 63-30 M'+(-15+i*13)+' 123q23-12 63-30','none','stroke="#ffe8a2" stroke-width=".8" opacity=".66"'))+
    surface('sediment',.75)+
    repeat(6,i=>repeat(5,j=>wheat(15+j*21+(i%2)*7,31+i*17,0.56+(i%3)*.08,((i+j)%5)*.65)))+
    // Only round straw bales in the fields; decorative houses resemble game pieces.
    [[90,98,.83],[77,111,.65],[101,112,.56]].map(([x,y,s])=>group(x,y,s,
      '<g data-field-bale="true">'+ellipse(1,4,12,4,'#90672c',.25)+
      path('M-9-7Q-2-12 6-7L10-2Q11 5 3 7L-6 7Q-11 2-9-7Z','#c49a42')+
      ellipse(-6,0,6.7,7.5,'#edcc78')+
      path('M-8-3q6-5 7 2q-2 5-5 2q-2-2 1-3','none','stroke="#b58b3d" stroke-width=".9" stroke-linecap="round"')+
      path('M0-7l7 3M1-4l8 3M1 0l8 3M0 4l6 2','none','stroke="#f6dc8b" stroke-width=".9" opacity=".65"')+
      '</g>')).join(''),
  pasture: seed => ground('pasture','#cde9a3','#4e8845',seed)+
    path('M-5 50Q42 68 77 41T126 35','none','stroke="#426c48" stroke-width="11" opacity=".5"')+
    path('M-5 49Q42 67 77 40T126 34','none','stroke="#7fc3bb" stroke-width="8"')+
    path('M-5 49Q42 67 77 40T126 34','none','stroke="#d8eed4" stroke-width="1.4" opacity=".8"')+
    [[35,35,.72,0],[89,50,.85,2],[22,77,.95,1],[92,99,1,3],[43,113,.92,4]].map(a=>sheep(...a)).join('')+
    flowerTufts(seed,31)+
    path('M10 106L58 130 113 101','none','stroke="#c7a779" stroke-width="2.1"')+
    repeat(7,i=>path(`M${12+i*8} ${103+i*3.9}v-7`,'none','stroke="#85684b" stroke-width="2"')),
  hills: seed => ground('hills','#f9c08e','#8b4e3d',seed)+surface('sediment',.8)+
    hill(70,39,.9)+hill(27,76,.79)+hill(84,102,.94)+
    group(25,111,.8,anim('cart',2,ellipse(3,4,17,5,'#4d392b',.25)+path('M-14 -10H3L9 0H-20Z','#744f38')+path('M-14 -10H3L7 -4H-16Z','#d9ad75')+ellipse(-10,1,4,4,'#4e4b43')+ellipse(3,1,4,4,'#4e4b43')))+
    group(84,29,1,anim('dust',1,ellipse(0,0,8,3,'#f2ccaa',.5)+ellipse(8,-3,5,2.5,'#f2ccaa',.4)))+
    repeat(4,i=>rock(18+i*15,82+(i%2)*10,.37)),
  mountains: seed => ground('mountains','#c4d2c3','#506f70',seed)+surface('sediment',.72)+
    mountain(38,58,.82)+mountain(82,64,.89)+mountain(55,96,1.05)+
    path('M5 119Q33 98 68 116T119 109','none','stroke="#d0e5d9" stroke-width="3.5" opacity=".75"')+
    repeat(5,i=>rock(15+i*22,113+(i%2)*10,.57))+
    group(75,18,1,anim('cloud',1,ellipse(-8,0,12,4,'#e9f0e5',.62)+ellipse(0,-3,9,4,'#e9f0e5',.57)+ellipse(10,0,10,3,'#e9f0e5',.7)))+
    bird(26,22,3),
  desert: seed => ground('desert','#ffe9ba','#bc884b',seed)+
    path('M-10 58 Q29 23 64 54T132 38L132 77Q75 96 36 72T-10 80Z',material('dune'))+
    path('M-10 110Q32 75 70 99T132 85V105Q79 130 33 113T-10 125Z',material('dune'))+
    surface('sediment',.48)+
    path('M-10 58 Q29 23 64 54T132 38 M-10 110Q32 75 70 99T132 85','none','stroke="#ae7953" stroke-width="1.5" opacity=".5"')+
    [[30,75,.7],[84,60,.9],[72,116,.65]].map(([x,y,s])=>group(x,y,s,ellipse(2,1,7,3,'#936f50',.3)+path('M0 0V-21 M0 -8Q-11 -7 -11 -19 M0 -13Q9 -10 9 -22','none','stroke="#497d64" stroke-width="5" stroke-linecap="round"')+path('M0 0V-21','none','stroke="#7bb07a" stroke-width="1.6"'))).join('')+
    group(37,99,1,anim('dust',2,path('M-16 1Q3 -5 14 -1 M-10 5Q9 0 23 3','none','stroke="#fae7c3" stroke-width="1.3" opacity=".85"'))),
  sea: seed => ground('sea','#94d6c9','#2a7184',seed)+
    repeat(8,i=>group(0,i*19+5,1,anim('wave',i*.55,path('M-10 0Q6 -4 22 0T54 0T86 0T118 0T150 0','none','stroke="#9bd0cc" stroke-width="1.8" opacity=".8"'))))+
    group(67,76,1,anim('bob',1,ellipse(0,10,22,6,'#286574',.35)+path('M-19 2H20L11 12H-11Z','#9f724b')+path('M0 -28V3','none','stroke="#584a40" stroke-width="2"')+path('M-2 -26 -2 -2 -18 -2Z','#fff1d1')+path('M2 -20 2 -2 17 -2Z','#f0c596')))
};
export const terrainTypes = Object.keys(scenes);
export const terrainArt = (kind,seed=0) => {
  const normalizedSeed=Number.isFinite(seed)?Math.trunc(seed):0;
  return (Object.hasOwn(scenes,kind)?scenes[kind](normalizedSeed):scenes.desert(normalizedSeed))+
    '<g pointer-events="none" data-terrain-lighting="northwest">'+surface('sun-veil',.65)+
    path('M0 103.923V34.641L60 0 120 34.641','none','stroke="#f9ead2" stroke-opacity=".45" stroke-width="2.8"')+
    path('M120 34.641V103.923L60 138.564 0 103.923','none','stroke="#294938" stroke-opacity=".32" stroke-width="2.8"')+'</g>';
};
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
