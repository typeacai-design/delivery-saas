import {brasiliaDay,civilDayShift} from './brasilia'
import {billingClient} from './assinaturas-server'
import {enviarEmail,resend} from './email/resend'
import {models,renderMail,site} from './wd-mail'
import {createHash,randomUUID} from 'node:crypto'
import type {NextRequest,NextResponse} from 'next/server'
const later=(ms:number)=>new Date(Date.now()+ms).toISOString()
const queue=()=>billingClient().from('wd_mail_queue')
export async function setting(kind:string){
 const {data,error}=await billingClient().from('wd_mail_models').select('*').eq('kind',kind).maybeSingle()
 if(error)throw Error('Falha ao consultar modelo')
 return {...models[kind],...data}
}
export async function counts(){
 const db=billingClient(),date=new Date().toISOString().slice(0,10)
 const count=async(day:string)=>(await db.from('wd_mail_queue').select('id',{head:true,count:'exact'}).gte('sent',day+'T00:00:00Z')).count||0
 const [day,month,c]=await Promise.all([count(date),count(date.slice(0,8)+'01'),db.from('wd_mail_config').select('daily,monthly').single()])
 return {day,month,...c.data}
}
type Job={id:string,kind:string,recipient:string,label:string,detail:string,shop:string,tries:number,bill:string,direct:boolean,created:string}
async function report(j:Job,issue:string,state='failed'){
 await queue().update({state,issue:issue.slice(0,240)}).eq('id',j.id)
 if(j.kind!=='error'&&j.label!=='Teste • Loja Exemplo')await billingClient().rpc('wd_enqueue',{k:'error',t:null,info:models[j.kind]?.subject+' • '+j.id.slice(0,8),dedup:j.id})
}
async function deliver(j:Job,target='',test=false){
 const db=billingClient(), k=j.kind, m=await setting(k)
 const skip=async(state='obsolete')=>{await queue().update({state}).eq('id',j.id);return {success:false}}
 if(!test&&!m.enabled)return skip('disabled')
 if(!j.recipient||!/^\S+@[^@\s,;]+\.[^@\s,;]+$/.test(j.recipient)||j.recipient.endsWith('.internal'))return skip('invalid')
 if(!j.direct && j.shop){
 const {data:t,error}=await db.from('tenants').select('id,status,onboarding_completed,bloqueado').eq('id',j.shop).maybeSingle()
 if(error)throw error
 if(!t&&k!=='removed')return skip()
 if(t){
 if(m.group!=='Administração'&&k!=='removed'){
 const owner=await db.auth.admin.getUserById(j.shop)
 if(owner.error)throw owner.error
 if(owner.data.user.email!==j.recipient)return skip()
 }
 if(['received','pending','pending24','correct','rejected'].includes(k)&&t.status!=='pending_approval')return skip()
 if(['approved','setup','ready','first','back'].includes(k)&&t.status!=='active')return skip()
 if(['setup','day7'].includes(k)&&t.onboarding_completed)return skip()
 if((k==='blocked'||k==='block')&&!t.bloqueado||k==='back'&&t.bloqueado)return skip()
 if(m.optional||['pending24','correct','rejected'].includes(k)){
 const p=await db.from('wd_mail_prefs').select('options,decision').eq('shop',j.shop).maybeSingle()
 if(p.error)throw p.error
 if(m.optional&&(!p.data?.options?.[k]||t.status!=='active'))return skip()
 if(k==='pending24'&&p.data?.decision||['correct','rejected'].includes(k)&&p.data?.decision!==k)return skip()
 }
 }
 }
 if(j.bill){
 const f=await db.from('faturas_assinatura').select('pago_em,checkout_url,vencimento').eq('id',j.bill).maybeSingle()
 if(f.error)throw f.error
 if(!f.data||!!f.data.pago_em!==['paid','income'].includes(k))return skip()
 const d=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'})
 if(k==='today'&&d!==f.data.vencimento||k==='soon'&&d>=f.data.vencimento)return skip()
 }
 if(!j.direct&&m.group==='Administração'){
 const current=await db.from('saas_config').select('valor').eq('chave','admin').single()
 if(current.error)throw current.error
 if(current.data?.valor?.emailAdmin!==j.recipient)return skip()
 }
 if(k==='back'&&j.shop){
 const unpaid=await db.from('faturas_assinatura').select('id').eq('tenant_id',j.shop).is('pago_em',null).not('checkout_url','is',null).lt('vencimento',new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'})).limit(1)
 if(unpaid.error)throw unpaid.error
 if(unpaid.data?.length)return skip()
 }
 let detail=j.detail
 if(k==='ordersYesterday'&&!test){
   if(!j.shop||detail!==civilDayShift(brasiliaDay(),-1))return skip()
   const {data,error}=await db.rpc('wd_pending_orders',{p_day:detail,p_shop:j.shop})
   if(error)throw error
   if(!data?.[0]?.summary)return skip()
   detail=data[0].summary
 }
 const mail=renderMail(k,m,j.label,detail,target,m.optional?site+'/preferencias-emails':'')
 if(test)mail.subject='[Teste] '+mail.subject
 const out=await enviarEmail({to:j.recipient,...mail,idempotencyKey:'wd-'+j.id})
 if(out.success&&out.data?.id){
 const {error}=await queue().update({provider:out.data.id,state:'sent',sent:later(0),due:later(90000),issue:null}).eq('id',j.id)
 if(error)throw error
 if(k==='invoice'&&j.bill)await db.from('faturas_assinatura').update({email_enviado_em:later(0),email_destino:j.recipient}).eq('id',j.bill)
 return {success:true}
 }
 const issue=j.direct?'Falha no envio imediato. Verifique o provedor.':String(out.error||'Envio não confirmado')
 if(!j.direct&&j.tries<4)await queue().update({state:'queued',issue:issue.slice(0,200),due:later(60000*3**j.tries)}).eq('id',j.id)
 else await report(j,issue)
 return {success:false}
}
export async function immediate(kind:string,to:string,detail='',target='',test=false){
 const {data,error}=await queue().insert({kind,recipient:to,direct:true,state:'processing',tries:1,label:test?'Teste • Loja Exemplo':''}).select().single()
 if(error)return {success:false}
 try{return await deliver({...data,detail},target,test)}catch{await report(data,'Falha no processamento');return {success:false}}
}
export async function remember(req:NextRequest,res:NextResponse,uid:string,email?:string){
 if(!email||email.endsWith('.internal'))return
 try{
 const db=billingClient(),raw=req.cookies.get('wd_device')?.value
 const value=raw&&/^[0-9a-f-]{36}$/.test(raw)?raw:randomUUID()
 const device=createHash('sha256').update(value).digest('hex')
 const {data,error}=await db.from('wd_mail_devices').upsert({uid,device},{onConflict:'uid,device',ignoreDuplicates:true}).select('uid')
 if(error)return
 res.cookies.set('wd_device',value,{httpOnly:true,secure:true,sameSite:'lax',maxAge:31536000,path:'/'})
 if(data.length)await db.rpc('wd_enqueue',{k:'device',t:null,addr:email,info:new Date().toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})+' • Brasília'})
 }catch{console.warn('wd_device indisponível')}
}
export async function processMail(){
 const db=billingClient(), c=await counts()
 const pause=()=>new Promise(r=>setTimeout(r,620))
 const {data,error}=await db.rpc('wd_claim')
 if(error)throw error
 for(const j of data||[]){
 try{
 if(j.tries>5||j.tries>1&&Date.now()-Date.parse(j.created)>82800000){await report(j,'Limite de tentativas atingido');continue}
 if(models[j.kind]?.optional&&(c.day>=c.daily||c.month>=c.monthly)){await queue().update({state:'quota'}).eq('id',j.id);continue}
 await deliver(j);c.day++;c.month++
 }catch{if(j.tries>=4)await report(j,'Erro de processamento')}
 await pause()
 }
 if(!resend)return
 const checks=await queue().select('*').in('state',['sent','delayed']).lte('due',later(0)).order('due').limit(8)
 for(const j of checks.data||[]){
 const age=Date.now()-Date.parse(j.sent)
 const result=await resend.emails.get(j.provider).catch(()=>null)
 const event=String(result?.data?.last_event||'')
 if(['bounced','failed','suppressed','complained'].includes(event))await report(j,event,event)
 else if(['delivered','opened','clicked'].includes(event))await queue().update({state:'delivered'}).eq('id',j.id)
 else await queue().update({state:age>86400000?'unknown':'delayed',due:later(age<3600000?600000:3600000)}).eq('id',j.id)
 await pause()
 }
}
