const API='/api/room-admission';

async function request(path,options={}) {
  try {
    const response=await fetch(API+path,{credentials:'same-origin',cache:'no-store',...options,
      signal:AbortSignal.timeout(12_000)});
    const body=await response.json();
    if(!response.ok)throw new Error(body.error||'ROOM_PROTECTION_UNAVAILABLE');
    if(typeof body.required!=='boolean')throw new Error('ROOM_PROTECTION_UNAVAILABLE');
    return body;
  } catch (err) {
    throw new Error(/^ROOM_[A-Z_]+$/.test(err?.message)?err.message:'ROOM_PROTECTION_UNAVAILABLE');
  }
}
export const roomAdmissionConfig=()=>request('/config');
export async function authorizeRoom(token) {
  const body=await request('/create',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token})});
  if(body.required&&(!body.ticket||!body.roomCode))throw new Error('ROOM_PROTECTION_UNAVAILABLE');
  return body;
}

export async function checkRoom(roomCode) {
  try {
    await request('/lookup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({roomCode})});
  } catch(err){
    if(err.message==='ROOM_NOT_FOUND')throw new Error('Game not found');
    throw err;
  }
}

let scriptPromise;
export function loadTurnstile() {
  if(window.turnstile?.render)return Promise.resolve(window.turnstile);
  if(scriptPromise)return scriptPromise;
  scriptPromise=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async=true;script.defer=true;
    const timer=setTimeout(failed,15_000);
    function failed(){clearTimeout(timer);script.remove();reject(new Error('ROOM_PROTECTION_UNAVAILABLE'));}
    script.onerror=failed;
    script.onload=()=>{
      clearTimeout(timer);
      if(!window.turnstile?.render)return failed();
      resolve(window.turnstile);
    };
    document.head.append(script);
  }).catch(err=>{scriptPromise=undefined;throw err;});
  return scriptPromise;
}
