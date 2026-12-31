export const TRADE_RESOURCES=['brick','lumber','wool','grain','ore'];
export const DEFAULT_TRADE_PREFS=Object.freeze({receive:[],give:[],autoDecline:false,declineUnaffordable:false,quiet:false});
export const normalizeTradePrefs=p=>{
  const picks=v=>Array.isArray(v)?TRADE_RESOURCES.filter(r=>v.includes(r)):[];
  return {receive:picks(p?.receive),give:picks(p?.give),autoDecline:p?.autoDecline===true,declineUnaffordable:p?.declineUnaffordable===true,quiet:p?.quiet===true};
};
export function readTradePrefs(playerId){
  try{return normalizeTradePrefs(JSON.parse(localStorage.getItem('islands-trade:'+playerId)));}catch{return normalizeTradePrefs(null);}
}
export function writeTradePrefs(playerId,prefs){
  try{localStorage.setItem('islands-trade:'+playerId,JSON.stringify(normalizeTradePrefs(prefs)));}catch{}
}
export function tradeShortfall(hand,bundle){
  return Object.fromEntries(TRADE_RESOURCES.map(r=>[r,Math.max(0,(bundle?.[r]??0)-(hand?.[r]??0))]).filter(([,n])=>n>0));
}
export function wantedTrade(offer,prefs){
  const matches=(selected,bundle)=>!selected.length||selected.some(r=>bundle?.[r]>0);
  // From the recipient's perspective: they receive the offer and give request.
  return matches(prefs.receive,offer?.offer)&&matches(prefs.give,offer?.request);
}
export function shouldAutoDecline(offer,prefs,hand){
  return (prefs.autoDecline&&!wantedTrade(offer,prefs)) ||
    (prefs.declineUnaffordable&&Object.keys(tradeShortfall(hand,offer?.request)).length>0);
}
export const onlineTradeKey=offer=>offer?.id??null;
