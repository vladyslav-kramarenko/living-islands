import {test} from 'node:test';
import assert from 'node:assert/strict';
import {previewAccess} from '../party/preview-access.js';
const env={PREVIEW_REQUIRED:'true',PREVIEW_PASSWORD:'example-test-only-strong-secret'};
const base='https://preview.example.com';
const req=(p,opts)=>new Request(base+p,opts);
test('disabled local mode; missing password fails closed',async()=>{
 assert.equal(await previewAccess(req('/'),{}),null);
 assert.equal((await previewAccess(req('/'),{PREVIEW_REQUIRED:'true'})).status,503);
});
test('page, direct asset and websocket all require access',async()=>{
 assert.match(await (await previewAccess(req('/',{headers:{accept:'text/html'}}),env)).text(),/Private playtest/);
 assert.equal((await previewAccess(req('/assets/index.js'),env)).status,401);
 assert.equal((await previewAccess(req('/parties/main/ABCDEF',{headers:{upgrade:'websocket'}}),env)).status,401);
});
const post=(password,next='/')=>req('/__preview/login',{method:'POST',headers:{origin:base},body:new URLSearchParams({password,next})});
test('wrong password rejected; signed cookie admits page, assets and websocket',async()=>{
 assert.equal((await previewAccess(post('wrong'),env)).status,401);
 const result=await previewAccess(post(env.PREVIEW_PASSWORD,'/?room=ABCDEF'),env);
 assert.equal(result.status,303);assert.equal(result.headers.get('location'),'/?room=ABCDEF');
 const cookie=result.headers.get('set-cookie').split(';')[0];
 for(const p of ['/','/assets/index.js','/parties/main/ABCDEF']) assert.equal(await previewAccess(req(p,{headers:{cookie}}),env),null);
 assert.equal((await previewAccess(req('/assets/index.js',{headers:{cookie:cookie+'x'}}),env)).status,401);
 assert.equal((await previewAccess(post(env.PREVIEW_PASSWORD,'//evil.example'),env)).headers.get('location'),'/');
});
