import assert from 'node:assert/strict';
import { publicAdmission, issueTicket, verifyCreationTicket, RoomAdmissionQuota, socketBudget, claimRoom, releaseRoom, QUOTA } from '../party/room-admission.js';
import { validate } from '../party/validate.js';
const origin='https://islands.kramarenko.info';
const secret='a'.repeat(48);
const allow={limit:async()=>({success:true})};
const deny={limit:async()=>({success:false})};
const storageMap=new Map();
let queue=Promise.resolve();
const storage={
  async get(k){return structuredClone(storageMap.get(k));},
  async put(k,v){storageMap.set(k,structuredClone(v));},
  async delete(k){storageMap.delete(k);},
  transaction(fn){const next=queue.then(()=>fn(this));queue=next.catch(()=>{});return next;},
  async setAlarm(t){this.alarmTime=t;},
};
const quota=new RoomAdmissionQuota({storage},{LEGACY_ROOM_CODES:'ABCDEF'});
const env={PUBLIC_LAUNCH:'true',PUBLIC_HOSTNAME:'islands.kramarenko.info',DEPLOYMENT_MODE:'production',
  LEGACY_ROOM_CODES:'ABCDEF',TURNSTILE_SITE_KEY:'test-site',TURNSTILE_SECRET_KEY:'test-secret',ROOM_ADMISSION_SECRET:secret,
  CREATE_LIMIT:allow,CONNECT_LIMIT:allow,CONNECT_GLOBAL_LIMIT:allow,
  ROOM_QUOTA:{idFromName:s=>s,get:()=>({fetch:(url,init)=>quota.fetch(new Request(url,init))})}};
let verifications=0;
const consumed=new Set();
const verifier=async(url,{method,body})=>{
  assert.equal(url,'https://challenges.cloudflare.com/turnstile/v0/siteverify');
  assert.equal(method,'POST');
  assert.equal(body.get('secret'),'test-secret');
  assert.equal(body.get('remoteip'),'192.0.2.1');
  verifications++;
  const token=body.get('response');
  const success=token!=='bad'&&!consumed.has(token);
  consumed.add(token);
  return Response.json({success,hostname:token==='wrong-host'?'other.test':env.PUBLIC_HOSTNAME,
    action:token==='wrong-action'?'join_room':'create_room'});
};
const req=(path,opts={})=>new Request(origin+path,{...opts,headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.1',...opts.headers}});
const config='/api/room-admission/config',create='/api/room-admission/create';
const post=(token,headers={})=>req(create,{method:'POST',body:JSON.stringify({token}),headers:{'Content-Type':'application/json',...headers}});
const invoke=(r,e=env,v=verifier)=>publicAdmission(r,e,v);
const codeStatus=async(r,status,error)=>{const res=await r;assert.equal(res.status,status);assert.equal((await res.json()).error,error);};
assert.deepEqual(await (await invoke(req(config),{})).json(),{required:false});
assert.deepEqual(await (await invoke(post(null),{PREVIEW_REQUIRED:'true',DEPLOYMENT_MODE:'production'})).json(),{required:false});
await codeStatus(invoke(req('/'),{DEPLOYMENT_MODE:'production'}),503,'ROOM_PROTECTION_UNAVAILABLE');
await codeStatus(invoke(req(config),{...env,ROOM_ADMISSION_SECRET:'short'}),503,'ROOM_PROTECTION_UNAVAILABLE');
const cfg=await invoke(req(config));
assert.deepEqual(await cfg.json(),{required:true,siteKey:'test-site'});
assert.equal(cfg.headers.get('Cache-Control'),'no-store');
assert.equal(await invoke(req('/')),null);
await codeStatus(invoke(new Request('https://alternate.workers.dev'+config)),404,'NOT_FOUND');
await codeStatus(invoke(post('ok',{Origin:'https://evil.test'})),403,'ROOM_ORIGIN');
await codeStatus(invoke(post('ok'),{...env,CREATE_LIMIT:deny}),429,'ROOM_RATE_LIMIT');
await codeStatus(invoke(req(create,{method:'POST',body:'x'.repeat(5000),headers:{'Content-Type':'application/json'}})),400,'ROOM_BAD_REQUEST');
assert.equal(verifications,0);
await codeStatus(invoke(post('bad')),403,'ROOM_CHALLENGE');
await codeStatus(invoke(post('wrong-host')),403,'ROOM_CHALLENGE');
await codeStatus(invoke(post('wrong-action')),403,'ROOM_CHALLENGE');
await codeStatus(invoke(post('x'.repeat(2049))),403,'ROOM_CHALLENGE');
await codeStatus(invoke(post('network-down'),env,async()=>{throw Error('network');}),503,'ROOM_PROTECTION_UNAVAILABLE');
assert.equal(storageMap.size,0);
const response=await invoke(post('valid'));
assert.equal(response.status,200);
const {roomCode,ticket}=await response.json();
assert.match(roomCode,/^[A-HJ-KM-NP-RT-Z2-46-9]{8}$/);
assert.equal(await verifyCreationTicket(secret,roomCode,ticket),true);
assert.equal(await verifyCreationTicket(secret,'ABCDEFGH'===roomCode?'JKLMNPQR':'ABCDEFGH',ticket),false);
assert.equal(await verifyCreationTicket('b'.repeat(48),roomCode,ticket),false);
assert.equal(await verifyCreationTicket(secret,roomCode,ticket.slice(0,-1)+(ticket.endsWith('a')?'b':'a')),false);
assert.equal(await verifyCreationTicket(secret,roomCode,await issueTicket(secret,roomCode,Date.now()-121000)),false);
assert.equal(await verifyCreationTicket(secret,roomCode,undefined),false);
assert.equal(validate('createGame',{playerName:'Guest',creationTicket:ticket}).payload.creationTicket,ticket);
assert.equal(validate('createGame',{playerName:'Guest',creationTicket:'x'.repeat(161)}).ok,false);
assert.equal(validate('createGame',{playerName:'Guest'}).ok,true);
await codeStatus(invoke(post('valid')),403,'ROOM_CHALLENGE');
assert.equal(await claimRoom(env,roomCode,ticket),true);
assert.equal(await claimRoom(env,roomCode,ticket),false); // one-time even if room later empties

const socket=(path='/parties/main/ABCDEF',headers={})=>req(path,{headers:{Upgrade:'websocket',...headers}});
assert.equal(await invoke(socket()),null);
assert.equal(await invoke(socket('/parties/main/'+roomCode)),null);
await codeStatus(invoke(socket('/parties/main/BCDEFG')),404,'NOT_FOUND');
await releaseRoom(env,roomCode);
assert.equal(await claimRoom(env,roomCode,ticket),false);
assert.equal(Object.keys(storageMap.get('slots')).length,0);
await codeStatus(invoke(socket('/parties/main/'+roomCode)),404,'NOT_FOUND');
await codeStatus(invoke(socket('/parties/room-quota/ABCDEF')),404,'NOT_FOUND');
await codeStatus(invoke(socket('/parties/main/../bad')),404,'NOT_FOUND');
await codeStatus(invoke(req('/parties/main/ABCDEF')),404,'NOT_FOUND');
await codeStatus(invoke(socket('/parties/main/ABCDEF',{Origin:'https://evil.test'})),403,'ROOM_ORIGIN');
await codeStatus(invoke(socket(),{...env,CONNECT_LIMIT:deny}),429,'ROOM_RATE_LIMIT');
await codeStatus(invoke(socket(),{...env,CONNECT_GLOBAL_LIMIT:deny}),429,'ROOM_RATE_LIMIT');
for(let i=1;i<QUOTA.network;i++)assert.equal((await invoke(post('valid-'+i))).status,200);
await codeStatus(invoke(post('over-network')),429,'ROOM_DAILY_LIMIT');
const nowDay=Math.floor(Date.now()/86_400_000);
const record=storageMap.get('quota');assert.equal(record.total,QUOTA.network);
assert.equal(Object.keys(record.networks).length,1);
assert.ok(!JSON.stringify(record).includes('192.0.2.1'));
record.total=QUOTA.daily;storageMap.set('quota',record);
await codeStatus(invoke(post('over-global',{'CF-Connecting-IP':'192.0.2.2'}),env,async()=>Response.json({success:true,hostname:env.PUBLIC_HOSTNAME,action:'create_room'})),429,'ROOM_DAILY_LIMIT');
record.total=0;record.networks={};storageMap.set('quota',record);
const full={};for(let i=0;i<QUOTA.active;i++)full['R'+String(i).padStart(7,'A')]={active:true,ticketId:crypto.randomUUID()};
storageMap.set('slots',full);
await codeStatus(invoke(post('capacity',{'CF-Connecting-IP':'192.0.2.2'}),env,async()=>Response.json({success:true,hostname:env.PUBLIC_HOSTNAME,action:'create_room'})),429,'ROOM_CAPACITY');
storageMap.set('slots',{ABCDEFGH:{active:true,ticketId:crypto.randomUUID()},JKLMNPQR:{active:false,expires:Date.now()-1}});
record.day=nowDay-1;storageMap.set('quota',record);await quota.alarm();
assert.equal(storageMap.has('quota'),false);
assert.deepEqual(Object.keys(storageMap.get('slots')),['ABCDEFGH']); // no guessed expiry of a claimed slot
await releaseRoom(env,'ABCDEFGH');assert.equal(Object.keys(storageMap.get('slots')).length,0);
let state={role:'player',playerId:'id'};
for(let i=0;i<60;i++)state=socketBudget(state,'{}',1000).state;
assert.equal(state.role,'player');assert.equal(socketBudget(state,'{}',1000).close,1008);
assert.equal(socketBudget(state,'{}',11000).state._guestBudget.count,1);
assert.equal(socketBudget(state,'x'.repeat(16385)).close,1009);
assert.equal(socketBudget(state,'😀'.repeat(9000)).close,1009);
assert.equal(socketBudget(state,new ArrayBuffer(8)).close,1009);
// Concurrent reservations share one hard global capacity; retained legacy
// rooms count even though they have no public reservation.
storageMap.clear();
const reservation=(n)=>quota.fetch(new Request('https://quota.internal/reserve',{method:'POST',body:JSON.stringify({
  roomCode:'Z'+n.toString(2).padStart(7,'0').replaceAll('0','A').replaceAll('1','B'),
  network:n.toString(16).padStart(64,'0'),ticketId:crypto.randomUUID(),
})}));
const results=await Promise.all(Array.from({length:QUOTA.active+10},(_,i)=>reservation(i)));
assert.equal(results.filter(r=>r.status===204).length,QUOTA.active-1);
assert.equal(results.filter(r=>r.status===409).length,11);
assert.equal(Object.keys(storageMap.get('slots')).length,QUOTA.active-1);
console.log('Guest room admission: configuration, origin, abuse limits, challenge, signed tickets, durable quota and socket budget passed.');
