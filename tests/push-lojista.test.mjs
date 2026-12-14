import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import { timingSafeEqual } from 'node:crypto'

test('push do lojista solicita som e abre somente a página de pedidos',async()=>{
  const handlers={}
  let shown,opened,signal; const pending=[]
  const self={location:{origin:'https://wedelivery.site'},addEventListener:(k,cb)=>handlers[k]=cb,
    registration:{showNotification:(title,options)=>{shown={title,options}}},
    clients:{matchAll:async()=>[{postMessage:data=>{signal=data}}],openWindow:url=>{opened=url}}}
  vm.runInNewContext(fs.readFileSync('public/sw-lojista.js','utf8'),{self,URL})
  const waitUntil=p=>{pending.push(p)}
  handlers.push({waitUntil,data:{json:()=>({corpo:'Pedido #1',tag:'pedido-1',url:'https://example.com'})}})
  await Promise.all(pending)
  assert.equal(signal.tipo,'wd-pedido-lojista')
  assert.deepEqual(Object.keys(signal),['tipo'])
  assert.equal(shown.options.silent,false)
  assert.equal(shown.options.tag,'pedido-1')
  assert.equal(shown.options.body,'Pedido #1')
  handlers.notificationclick({waitUntil,notification:{close(){}}})
  await Promise.all(pending)
  assert.equal(opened,'https://wedelivery.site/pedidos')
})

test('pedido novo avisa responsáveis ativos da loja e mantém cozinha separada',async()=>{
  const sent=[]
  const admin={from(table){
    return {select(){return this},eq(key,value){
      if(key==='tenant_id')assert.equal(value,'loja')
      if(key==='ativo')assert.equal(value,true)
      return this
    },is(){return this},maybeSingle:async()=>({data:{id:'p',tenant_id:'loja',status:'novo',codigo:'12'}}),
    in:async(k,roles)=>({data:roles.map(role=>({role,user_id:role}))})}
  }}
  const exports={}
  const deps={'node:crypto':{timingSafeEqual},'@/lib/equipe-server':{adminEquipe:()=>admin,respostaEquipe:(_,status=200)=>status},
    '@/lib/push-server':{enviarPush:async(_,tenant,ids,msg)=>sent.push([tenant,[...ids],msg.url])},'@/lib/entregas':{}}
  const code=ts.transpileModule(fs.readFileSync('src/app/api/push/evento/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
  vm.runInNewContext(code,{exports,require:k=>deps[k],Buffer,process:{env:{WD_PUSH_SEGREDO:'mock'}}})
  const req=evento=>({headers:new Headers({'x-wd-segredo':'mock'}),json:async()=>({pedido_id:'p',evento})})
  assert.equal(await exports.POST({headers:new Headers()}),401)
  await exports.POST(req('status'))
  assert.equal(sent.length,0)
  await exports.POST(req('novo'))
  assert.deepEqual(sent,[['loja',['kitchen'],'/acesso/cozinha'],['loja',['owner','manager'],'/pedidos']])
})
