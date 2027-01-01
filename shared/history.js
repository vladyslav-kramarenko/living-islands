/**
 * Durable, public-only match journal. A frame contains the sparse physical
 * board and public scores; never the game object, hands, deck, reconnect
 * credentials, or private action payload. The static board layout is fixed
 * from start. Aggregate stats survive journal retention.
 */
export const HISTORY_LIMIT = 2048;
export const HISTORY_PAGE = 40;
export const HISTORY_META_KEY = 'history:meta';
export const HISTORY_SCHEMA = 1;
export const historyKey = seq => 'history:frame:' + String(seq).padStart(8, '0');
const RESOURCES = ['brick','lumber','wool','grain','ore'];
const ACTIONS = new Set(['gameStarted','diceRolled','settlementPlaced','roadPlaced','cityBuilt','cityDeveloped','siteSurveyed','contractFulfilled','facilityBuilt','facilityRun','robberMoved','cardsDiscarded','devCardBought','devCardPlayed','bankTrade','portTrade','tradeProposed','tradeAccepted','tradeDeclined','tradeCancelled','tradeVoided','turnEnded','specialBuildEnded']);
const emptyResources = () => Object.fromEntries(RESOURCES.map(r=>[r,0]));
function playerStats() {
  return {rolls:0,production:emptyResources(),settlements:0,cities:0,roads:0,cityProjects:0,devCards:0,bankTrades:0,portTrades:0,playerTrades:0};
}
export function newHistory(game, complete = false) {
  return {schema:HISTORY_SCHEMA,last:0,first:1,partial:!complete,
    startedAt:Date.now(),stats:{dice:Array(13).fill(0),players:Object.fromEntries(game.players.map(p=>[p.id,playerStats()]))}};
}
export function publicFrame(game) {
  return {
    phase:game.phase,turn:game.turnNumber??0,turnPhase:game.turnPhase,
    currentPlayerIndex:game.currentPlayerIndex, robber:game.robber,
    vertices:Object.entries(game.vertices??{}).filter(([,v])=>v.building).map(([k,v])=>[k,v.building,v.owner,...(v.citadel?[{garrison:!!v.citadel.garrison,workshop:!!v.citadel.workshop,damaged:!!v.citadel.damaged}]:[])]),
    roads:Object.entries(game.edges??{}).filter(([,e])=>e.road).map(([k,e])=>[k,e.owner]),
    scores:game.players.map(p=>p.victoryPoints??0),
    ...(game.discovery?{discovery:{surveyed:game.discovery.sites.filter(s=>s.owner).length}}:{}),
    ...(game.dynasties?{dynasties:{completed:game.dynasties.completed.length}}:{}),
    ...(game.industry?{industry:{facilities:game.industry.facilities.length,runs:game.industry.facilities.reduce((n,f)=>n+f.runs,0)}}:{}),
    ...(game.citadel?{citadel:{marks:game.citadel.marks,raids:game.citadel.raids}}:{}),
  };
}
/** Only explicit allowlisted action fields leave the game engine. The event
 * argument comes from validated successful server handlers, not client JSON. */
export function appendHistory(prior, game, event) {
  if(!event||!ACTIONS.has(event.type)||!['setup','playing','finished'].includes(game.phase))return null;
  const meta=structuredClone(prior??newHistory(game,event.type==='gameStarted'));
  if(meta.schema!==HISTORY_SCHEMA)return null;
  const playerId=game.players.some(p=>p.id===event.playerId)?event.playerId:null;
  const counterpartyId=game.players.some(p=>p.id===event.counterpartyId)?event.counterpartyId:null;
  const stats=meta.stats;
  const player=playerId?(stats.players[playerId]??=playerStats()):null;
  const type=event.type;
  const total=type==='diceRolled'&&Number.isInteger(event.total)&&event.total>=2&&event.total<=12?event.total:null;
  if(total!==null) {
    stats.dice[total]++;
    if(player)player.rolls++;
    // Only aggregate publicly distributed production, never resources held,
    // stolen/discarded/card draws or spent amounts. Results are indexed by
    // the server's shuffled seat order, which is fixed throughout a match.
    for(const [i,p] of game.players.entries()){
      const ps=stats.players[p.id]??=playerStats();
      for(const r of RESOURCES){
        const n=event.gains?.[i]?.[r];
        if(Number.isInteger(n)&&n>0)ps.production[r]+=n;
      }
    }
  }
  if(player){
    const counter={settlementPlaced:'settlements',roadPlaced:'roads',cityBuilt:'cities',cityDeveloped:'cityProjects',siteSurveyed:'surveys',contractFulfilled:'contracts',facilityBuilt:'facilities',facilityRun:'factoryRuns',devCardBought:'devCards',bankTrade:'bankTrades',portTrade:'portTrades',tradeAccepted:'playerTrades'}[type];
    if(counter)player[counter]=(player[counter]??0)+1;
  }
  if(type==='tradeAccepted'&&counterpartyId&&counterpartyId!==playerId)(stats.players[counterpartyId]??=playerStats()).playerTrades++;
  const seq=++meta.last;
  meta.first=Math.max(1,seq-HISTORY_LIMIT+1);
  const record={seq,at:Date.now(),type,playerId,frame:publicFrame(game)};
  if(total!==null)record.total=total;
  if(type==='siteSurveyed'&&Number.isInteger(event.siteId)){const site=game.discovery?.sites[event.siteId];if(site?.owner===playerId){record.siteId=site.id;record.islandType=site.type;}}
  if(type==='contractFulfilled'&&Number.isInteger(event.contractId)){const c=game.dynasties?.completed.find(c=>c.id===event.contractId&&c.playerId===playerId);if(c){record.contractId=c.id;record.contractKind=c.kind;}}
  if(type==='facilityBuilt'||type==='facilityRun'){const f=game.industry?.facilities.find(f=>f.playerId===playerId);if(f&&RESOURCES.includes(f.output))record.output=f.output;}
  if(type==='cityDeveloped'&&['workshop','garrison','repair'].includes(event.project))record.project=event.project;
  if(type==='tradeAccepted'&&counterpartyId)record.counterpartyId=counterpartyId;
  return {meta,record,prune:seq>HISTORY_LIMIT?historyKey(seq-HISTORY_LIMIT):null};
}
export function historyPageBounds(meta,before) {
  if(!meta?.last)return {start:1,end:0};
  const end=Math.max(0,Math.min(meta.last,before==null?meta.last:before-1));
  return {start:Math.max(meta.first,end-HISTORY_PAGE+1),end};
}
