// Private staging perimeter, enabled only by wrangler.jsonc.
// Gate runs before static asset routing and WebSocket upgrades.
const COOKIE = '__Host-living-islands';
const TTL = 8 * 60 * 60;
const enc = new TextEncoder();
const headers = {'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'};
const response = (body,status,extra={}) => new Response(body,{status,headers:{...headers,...extra}});
const escapeHtml = s => s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeNext = s => typeof s==='string' && s.startsWith('/') && !s.startsWith('//') && !s.includes('\\') && !/[\r\n]/.test(s) ? s : '/';
const hex = b => Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const equal = (a,b) => {let d=a.length^b.length;for(let i=0;i<Math.max(a.length,b.length);i++)d|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return d===0;};
async function signature(secret, data) {
  const key = await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return hex(await crypto.subtle.sign('HMAC',key,enc.encode(data)));
}
async function authenticated(request,password) {
  const token = (request.headers.get('cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='))?.slice(COOKIE.length+1)||'';
  const [exp,sig,extra] = token.split('.');
  if(extra!==undefined||!/^\d{10}$/.test(exp||'')||!(/^[0-9a-f]{64}$/).test(sig||'')) return false;
  const now=Math.floor(Date.now()/1000);
  if(Number(exp)<now||Number(exp)>now+TTL) return false;
  return equal(sig,await signature(password,'session:'+exp));
}
function login(next,wrong=false) {
  return response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Living Islands — private preview</title><style>body{background:#152e28;color:#f2ead7;font:16px system-ui;display:grid;min-height:100vh;place-items:center;margin:0}main{max-width:340px;padding:24px}input,button{width:100%;box-sizing:border-box;padding:13px;border-radius:9px;margin-top:10px;border:1px solid #87988a;font-size:16px}button{background:#cfbc8c;color:#19372d;font-weight:bold;cursor:pointer}small{color:#b8caba}</style><main><h1>Living Islands</h1><p>Private playtest. Enter the access code.</p>${wrong?'<p>Incorrect code. Try again.</p>':''}<form method="post" action="/__preview/login"><input type="hidden" name="next" value="${escapeHtml(safeNext(next))}"><input aria-label="Access code" name="password" type="password" required autocomplete="current-password"><button>Enter preview</button></form><small>Invite only · not a public release</small></main></html>`,wrong?401:200,{'Content-Type':'text/html;charset=UTF-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"});
}
export async function previewAccess(request,env) {
  if(env.PREVIEW_REQUIRED!=='true') return null;
  const password=env.PREVIEW_PASSWORD;
  if(typeof password!=='string'||password.length<16) return response('Preview access has not been configured.',503);
  const url=new URL(request.url);
  if(url.pathname==='/__preview/login'&&request.method==='POST') {
    if(request.headers.get('origin')!==url.origin) return response('Invalid origin',403);
    if(Number(request.headers.get('content-length')||0)>4096) return response('Too large',413);
    let form;try{form=await request.formData()}catch{return response('Invalid form',400)}
    const supplied=form.get('password');
    const next=safeNext(form.get('next'));
    // Compare fixed-length MACs rather than password strings.
    if(typeof supplied!=='string'||supplied.length>1024||!equal(await signature(password,'login:'+supplied),await signature(password,'login:'+password))) return login(next,true);
    const exp=String(Math.floor(Date.now()/1000)+TTL);
    return response(null,303,{'Location':next,'Set-Cookie':`${COOKIE}=${exp}.${await signature(password,'session:'+exp)}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${TTL}`});
  }
  if(await authenticated(request,password)) return null;
  if(request.headers.get('upgrade')?.toLowerCase()==='websocket'||request.method!=='GET'||url.pathname.startsWith('/parties/')) return response('Preview authorization required',401);
  if((request.headers.get('accept')||'').includes('text/html')||request.headers.get('sec-fetch-mode')==='navigate') return login(url.pathname+url.search);
  return response('Preview authorization required',401);
}
