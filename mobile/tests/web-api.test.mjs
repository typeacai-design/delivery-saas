import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import * as ssr from '@supabase/ssr'
const project='https://testproject.supabase.co',store='10000000-0000-4000-8000-000000000001',session={access_token:'a'.repeat(7500),refresh_token:'refresh-test',user:{id:'client-claimed-user'},expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer'}
function client(fetcher,provided=session){const sandbox={exports:{},require:n=>n==='@supabase/ssr'?ssr:{supabase:{auth:{getSession:async()=>({data:{session:provided}})}}},URL,AbortController,setTimeout,clearTimeout,process:{env:{EXPO_PUBLIC_SUPABASE_URL:project}},fetch:fetcher};vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/web-api.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,sandbox);return sandbox.exports}
test('Large sessions are read by the real Supabase SSR cookie reader and server-verified identity takes precedence',async()=>{
 const api=client(),cookies=api.sessionCookie(session,store,project).split('; ').map(s=>{const i=s.indexOf('=');return {name:s.slice(0,i),value:decodeURIComponent(s.slice(i+1))}});assert.ok(cookies.some(c=>c.name==='sb-testproject-auth-token.2'));assert.equal(cookies.find(c=>c.name==='wd_active_tenant').value,store)
 const server=ssr.createServerClient(project,'publishable-test',{cookies:{getAll:()=>cookies,setAll(){}},global:{fetch:async(url,options)=>{assert.ok(String(url).endsWith('/auth/v1/user'));assert.equal(new Headers(options.headers).get('Authorization'),'Bearer '+session.access_token);return new Response(JSON.stringify({id:'verified-user',aud:'authenticated'}),{status:200,headers:{'content-type':'application/json'}})}}});const result=await server.auth.getUser();assert.equal(result.data.user.id,'verified-user');assert.notEqual(result.data.user.id,session.user.id)
})
test('Session credentials cannot be sent to external or admin endpoints',()=>{const api=client();for(const path of ['https://evil.test/api/pedidos','//evil.test/api/pedidos','/api/admin','/api/pedidos/../../admin','/api/pedidos/%2e%2e/admin','/api/pedidos%0d%0aX:bad','/api/pedidos#evil'])assert.throws(()=>api.webPath(path));assert.equal(api.webPath('/api/sessoes-mesa?fechadas=1'),'https://wedelivery.site/api/sessoes-mesa?fechadas=1')})
test('Uncertain mutations are never retried and remain bound to the selected store',async()=>{let calls=0;const api=client(async(url,options)=>{calls++;assert.equal(url,'https://wedelivery.site/api/pedidos/manual');assert.equal(options.redirect,'error');assert.equal(options.credentials,'omit');assert.ok(options.headers.Cookie.includes('wd_active_tenant='+store));throw new Error('lost response')});await assert.rejects(api.webRequest(store,'/api/pedidos/manual','POST',{itens:[]}),e=>e.uncertain===true);assert.equal(calls,1)})
test('No session or malformed store prevents requests; 403 is a definite failure, not an ambiguous retry',async()=>{let calls=0;await assert.rejects(client(async()=>{calls++},null).webRequest(store,'/api/sessoes-mesa','GET'));const api=client(async()=>{calls++;return new Response(JSON.stringify({error:'private detail'}),{status:403})});await assert.rejects(api.webRequest('invalid','/api/sessoes-mesa','GET'));assert.equal(calls,0);await assert.rejects(api.webRequest(store,'/api/sessoes-mesa','POST',{}),e=>e.uncertain===false&&!e.message.includes('private detail'));assert.equal(calls,1)})
test('Merchant features use authenticated web endpoints for the selected store',async()=>{
const api=client(async(url,opts)=>{assert.ok(opts.headers.Cookie.includes('wd_active_tenant='+store));return Response.json({ok:true})})
for(const path of ['equipe','equipe/'+store,'equipe/configuracao','tickets?id='+store,'notificacoes','busca-painel?q=teste','clientes/'+store,'cashback/retroativo'])await api.webRequest(store,'/api/'+path,'GET')
assert.throws(()=>api.webPath('/api/membros-equipe'))
})
