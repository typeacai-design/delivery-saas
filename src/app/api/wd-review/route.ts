import {authenticatedTenant} from '@/lib/tenant-auth'
import {billingClient} from '@/lib/assinaturas-server'
export async function GET(){
 const {tenantId}=await authenticatedTenant(['owner'],{allowPending:true})
 if(!tenantId)return Response.json({})
 const {data}=await billingClient().from('wd_mail_prefs').select('decision').eq('shop',tenantId).maybeSingle()
 return Response.json(data||{},{headers:{'Cache-Control':'no-store'}})
}