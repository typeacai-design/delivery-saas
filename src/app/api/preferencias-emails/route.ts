import {authenticatedTenant} from '@/lib/tenant-auth'
import {billingClient} from '@/lib/assinaturas-server'
import {models} from '@/lib/wd-mail'
export async function POST(req:Request){
 const {tenantId}=await authenticatedTenant()
 if(!tenantId||!req.headers.get('content-type')?.startsWith('application/json'))return Response.json({error:'Acesso exclusivo do responsável pela loja.'},{status:403})
 const {options}=await req.json()
 const db=billingClient()
 const result=options?await db.from('wd_mail_prefs').upsert({shop:tenantId,options:Object.fromEntries(Object.keys(models).filter(k=>models[k].optional).map(k=>[k,options[k]===true]))}).select('options').single():await db.from('wd_mail_prefs').select('options').eq('shop',tenantId).maybeSingle()
 return result.error?Response.json({error:'Falha ao consultar preferências'},{status:500}):Response.json(result.data?.options||{})
}