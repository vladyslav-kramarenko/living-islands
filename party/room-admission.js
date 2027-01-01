/** Public guest admission. Preview authentication is handled before this module.
 * No challenge is required to join, reconnect or play an existing game.
 * All public configuration is explicit and fails closed. Never log tokens, IPs,
 * tickets, invite codes or Cloudflare's raw verification response here.
 */
const enc = new TextEncoder();
const API = '/api/room-admission';
const DAY = 86_400_000;
const TTL = 120_000;
const ROOM = /^[A-HJ-KM-NP-RT-Z2-46-9]{4,8}$/;
const ALPHABET = 'ABCDEFGHJKMNPQRTUVWXYZ2346789';
export const ADMISSION_ACTION = 'create_room';
export const QUOTA = Object.freeze({active:30,daily:60,network:8});
export const publicMode = env => env?.PUBLIC_LAUNCH === 'true';
const json = (body,status=200,extra={}) => Response.json(body,{status,headers:{
  'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff', ...extra}});
const error = (code,status,extra) => json({error:code},status,extra);
const validSecret = s => typeof s==='string' && s.length>=32;
const legacyCodes = env => [...new Set((env?.LEGACY_ROOM_CODES||'').split(',').map(s=>s.trim()).filter(Boolean))];
const validLegacy = env => legacyCodes(env).length<=QUOTA.active && legacyCodes(env).every(code=>ROOM.test(code));
const configured = env => typeof env.PUBLIC_HOSTNAME==='string' && /^[a-z0-9.-]+$/.test(env.PUBLIC_HOSTNAME) &&
  typeof env.TURNSTILE_SITE_KEY==='string' && env.TURNSTILE_SITE_KEY.length>0 &&
  typeof env.TURNSTILE_SECRET_KEY==='string' && env.TURNSTILE_SECRET_KEY.length>0 &&
  !/^[123]x0{5}/.test(env.TURNSTILE_SITE_KEY) && !/^[123]x0{5}/.test(env.TURNSTILE_SECRET_KEY) &&
  validSecret(env.ROOM_ADMISSION_SECRET) && validLegacy(env) && env.ROOM_QUOTA && env.CREATE_LIMIT && env.CONNECT_LIMIT && env.CONNECT_GLOBAL_LIMIT;
const hex = bytes => Array.from(new Uint8Array(bytes), b=>b.toString(16).padStart(2,'0')).join('');
const unhex = s => Uint8Array.from(s.match(/../g), x=>parseInt(x,16));
async function key(secret) {
  return crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
}
async function sign(secret,value) {
  return hex(await crypto.subtle.sign('HMAC',await key(secret),enc.encode(value)));
}
function newCode() {
  // Rejection sampling avoids modulo bias. Eight characters for new public rooms.
  let result='';
  while(result.length<8) for(const b of crypto.getRandomValues(new Uint8Array(16))) {
    if(b>=Math.floor(256/ALPHABET.length)*ALPHABET.length)continue;
    result+=ALPHABET[b%ALPHABET.length];
    if(result.length===8)break;
  }
  return result;
}
export async function issueTicket(secret,roomCode,now=Date.now()) {
  const data=`${roomCode}.${now+TTL}.${crypto.randomUUID()}`;
  return `${data}.${await sign(secret,'create:'+data)}`;
}
export async function verifyCreationTicket(secret, roomCode, ticket, now=Date.now()) {
  if(!validSecret(secret)||typeof ticket!=='string'||ticket.length>160)return false;
  const match=/^([A-HJ-KM-NP-RT-Z2-46-9]{8})\.(\d{13})\.([0-9a-f-]{36})\.([0-9a-f]{64})$/.exec(ticket);
  if(!match||match[1]!==roomCode||Number(match[2])<=now||Number(match[2])>now+TTL)return false;
  const data=ticket.slice(0,-65);
  return crypto.subtle.verify('HMAC',await key(secret),unhex(match[4]),enc.encode('create:'+data));
}
async function boundedJson(request,max=4096) {
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))throw Error('content');
  if(Number(request.headers.get('content-length')||0)>max||!request.body)throw Error('size');
  const reader=request.body.getReader(),decoder=new TextDecoder();
  let length=0,raw='';
  try {
    for(;;) {
      const {done,value}=await reader.read();
      if(done)break;
      length+=value.byteLength;
      if(length>max){await reader.cancel();throw Error('size');}
      raw+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(raw+decoder.decode());
  } finally {reader.releaseLock();}
}
async function verified(token,request,env,fetchImpl) {
  if(typeof token!=='string'||!token.length||token.length>2048)return false;
  const resp=await fetchImpl('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
    method:'POST',body:new URLSearchParams({secret:env.TURNSTILE_SECRET_KEY,response:token,
      remoteip:request.headers.get('CF-Connecting-IP')}),
    signal:AbortSignal.timeout(8000),
  });
  if(!resp.ok)throw Error('verification unavailable');
  const result=await resp.json();
  return result.success===true && result.hostname===env.PUBLIC_HOSTNAME && result.action===ADMISSION_ACTION;
}
const limited = () => error('ROOM_RATE_LIMIT',429,{'Retry-After':'60'});
const unavailable = () => error('ROOM_PROTECTION_UNAVAILABLE',503);

/** Returns null only when the caller may continue with normal routing. */
export async function publicAdmission(request,env,fetchImpl=globalThis.fetch) {
  const url=new URL(request.url),path=url.pathname,api=path===API||path.startsWith(API+'/');
  // A production preview cannot accidentally become an unprotected public site.
  if(!publicMode(env)) {
    if(env.DEPLOYMENT_MODE==='production'&&env.PREVIEW_REQUIRED!=='true')return unavailable();
    if(api) return path===API+'/config'&&request.method==='GET'?json({required:false}):
      (path===API+'/create'||path===API+'/lookup')&&request.method==='POST'?json({required:false}):error('NOT_FOUND',404);
    return null;
  }
  if(!configured(env))return unavailable();
  if(url.host!==env.PUBLIC_HOSTNAME||url.protocol!=='https:')return error('NOT_FOUND',404);
  if(!api&&!path.startsWith('/parties/')&&!/^\/parties(?:$|%)/i.test(path))return null;
  const ip=request.headers.get('CF-Connecting-IP');
  const origin=request.headers.get('Origin');
  if(api&&path===API+'/config'&&request.method==='GET')return json({required:true,siteKey:env.TURNSTILE_SITE_KEY});
  if(origin!==url.origin||!ip||ip.length>64)return error('ROOM_ORIGIN',403);
  try {
    // Daily scoped HMACs prevent storing raw IPs or sharing stable identifiers
    // across days. Rotating IPs remain limited by the global creation ceiling.
    const network=await sign(env.ROOM_ADMISSION_SECRET,`network:${Math.floor(Date.now()/DAY)}:${ip}`);
    if(!api) {
      const parts=path.split('/');
      if(parts.length!==4||parts[1]!=='parties'||parts[2]!=='main'||!ROOM.test(parts[3])||
         request.method!=='GET'||request.headers.get('Upgrade')?.toLowerCase()!=='websocket')
        return error('NOT_FOUND',404);
      const local=await env.CONNECT_LIMIT.limit({key:network});
      if(!local.success)return limited();
      if(!(await env.CONNECT_GLOBAL_LIMIT.limit({key:'all'})).success)return limited();
      // Unknown codes never instantiate a room DO. Existing private games
      // can be retained by an explicitly configured, bounded legacy list.
      if(!legacyCodes(env).includes(parts[3])) {
        if(parts[3].length!==8)return error('NOT_FOUND',404);
        const known=await quotaRequest(env,'lookup',{roomCode:parts[3]});
        if(known.status===404)return error('NOT_FOUND',404);
        if(!known.ok)return unavailable();
      }
      return null;
    }
    if(path===API+'/lookup'&&request.method==='POST'){
      if(!(await env.CONNECT_LIMIT.limit({key:network})).success||!(await env.CONNECT_GLOBAL_LIMIT.limit({key:'all'})).success)return limited();
      let body;try{body=await boundedJson(request);}catch{return error('ROOM_BAD_REQUEST',400);}
      if(typeof body?.roomCode!=='string'||!ROOM.test(body.roomCode))return error('ROOM_NOT_FOUND',404);
      if(legacyCodes(env).includes(body.roomCode))return json({required:true});
      if(body.roomCode.length!==8)return error('ROOM_NOT_FOUND',404);
      const known=await quotaRequest(env,'lookup',{roomCode:body.roomCode});
      if(known.status===404)return error('ROOM_NOT_FOUND',404);
      return known.ok?json({required:true}):unavailable();
    }
    if(path!==API+'/create'||request.method!=='POST')return error('NOT_FOUND',404);
    if(!(await env.CREATE_LIMIT.limit({key:network})).success)return limited();
    let body;try{body=await boundedJson(request);}catch{return error('ROOM_BAD_REQUEST',400);}
    if(!(await verified(body?.token,request,env,fetchImpl)))return error('ROOM_CHALLENGE',403);
    const roomCode=newCode();
    const ticket=await issueTicket(env.ROOM_ADMISSION_SECRET,roomCode);
    const response=await quotaRequest(env,'reserve',{network,roomCode,ticketId:ticket.split('.')[2]});
    if(response.status===429)return error('ROOM_DAILY_LIMIT',429,{'Retry-After':'3600'});
    if(response.status===409)return error('ROOM_CAPACITY',429,{'Retry-After':'60'});
    if(!response.ok)return unavailable();
    console.log('[guest-admission] room reserved');
    return json({required:true,roomCode,ticket});
  } catch {
    // Don't expose upstream errors or secrets; fail closed, retryable.
    return unavailable();
  }
}

/** A single internal DO serializes the hard global budget across all regions.
 * Pending reservations count against the cap. A room can claim its ticket once.
 * Claimed slots are never expired by guesswork: only room deletion releases one.
 */
async function quotaRequest(env,action,payload) {
  const stub=env.ROOM_QUOTA.get(env.ROOM_QUOTA.idFromName('guest-creation'));
  return stub.fetch('https://quota.internal/'+action,{method:'POST',body:JSON.stringify(payload)});
}
export async function claimRoom(env,roomCode,ticket) {
  const response=await quotaRequest(env,'claim',{roomCode,ticketId:ticket.split('.')[2]});
  return response.status===204;
}
export async function releaseRoom(env,roomCode) {
  if(!env.ROOM_QUOTA)return;
  const response=await quotaRequest(env,'release',{roomCode});
  if(response.status!==204)throw new Error('Room quota release unavailable');
}
function prunePending(slots,now) {
  for(const [code,slot] of Object.entries(slots))if(!slot.active&&slot.expires<=now)delete slots[code];
}
export class RoomAdmissionQuota {
  constructor(ctx,env){this.ctx=ctx;this.env=env;}
  async fetch(request) {
    const action=new URL(request.url).pathname.slice(1);
    if(!['reserve','claim','release','lookup'].includes(action)||request.method!=='POST')return new Response(null,{status:404});
    let value;
    try{value=await request.json();}catch{return new Response(null,{status:400});}
    const {network,roomCode,ticketId}=value||{};
    if(typeof roomCode!=='string'||roomCode.length!==8||!ROOM.test(roomCode)) {
      // Legacy 4–7 character private rooms were never registered.
      return new Response(null,{status:action==='release'&&ROOM.test(roomCode||'')?204:400});
    }
    if(['reserve','claim'].includes(action)&&!/^[0-9a-f-]{36}$/.test(ticketId||''))return new Response(null,{status:400});
    if(action==='reserve'&&!/^[0-9a-f]{64}$/.test(network||''))return new Response(null,{status:400});
    const now=Date.now(),day=Math.floor(now/DAY);
    if(action==='lookup'){
      const slot=(await this.ctx.storage.get('slots'))?.[roomCode];
      return new Response(null,{status:slot&&(slot.active||slot.expires>now)?204:404});
    }
    const legacy=legacyCodes(this.env);
    const status=await this.ctx.storage.transaction(async txn=>{
      const slots=(await txn.get('slots'))||{};
      prunePending(slots,now);
      if(action==='release') {
        if(slots[roomCode]?.active)delete slots[roomCode];
        await txn.put('slots',slots);
        return 204;
      }
      if(action==='claim'){
        const slot=slots[roomCode];
        if(!slot||slot.active||slot.ticketId!==ticketId)return 403;
        slot.active=true;
        await txn.put('slots',slots);
        return 204;
      }
      if(new Set([...Object.keys(slots),...legacy]).size>=QUOTA.active||slots[roomCode]||legacy.includes(roomCode))return 409;
      const previous=await txn.get('quota');
      const state=previous?.day===day?previous:{day,total:0,networks:{}};
      if(state.total>=QUOTA.daily||(state.networks[network]||0)>=QUOTA.network)return 429;
      state.total++;state.networks[network]=(state.networks[network]||0)+1;
      slots[roomCode]={ticketId,active:false,expires:now+TTL};
      await txn.put('quota',state);
      await txn.put('slots',slots);
      return 204;
    });
    // Pending reservations are also pruned on every reserve/claim. The daily
    // alarm removes abandoned counters even if nobody returns.
    if(action==='reserve')await this.ctx.storage.setAlarm((day+1)*DAY+1000);
    return new Response(null,{status});
  }
  async alarm(){
    await this.ctx.storage.transaction(async txn=>{
      const record=await txn.get('quota');
      if(record&&record.day<Math.floor(Date.now()/DAY))await txn.delete('quota');
      const slots=(await txn.get('slots'))||{};
      prunePending(slots,Date.now());
      await txn.put('slots',slots);
    });
  }
}

/** Keep abuse accounting across hibernation and role changes. */
export function socketBudget(state, message, now=Date.now()) {
  if(typeof message!=='string'||message.length>16_384||enc.encode(message).byteLength>16_384)return {close:1009};
  const prev=state?._guestBudget;
  const bucket=prev&&now-prev.start<10_000?{start:prev.start,count:prev.count+1}:{start:now,count:1};
  if(bucket.count>60)return {close:1008};
  return {state:{...state,_guestBudget:bucket}};
}
