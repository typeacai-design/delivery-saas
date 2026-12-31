import {billingClient} from '@/lib/assinaturas-server'
import {processMail} from '@/lib/wd-send'
export const maxDuration=60
export async function POST(req:Request){
 const token=req.headers.get('x-worker')
 if(!token)return new Response(null,{status:401})
 const {data}=await billingClient().from('wd_mail_config').select('secret').single()
 if(!data||token!==data.secret)return new Response(null,{status:403})
 await processMail()
 return Response.json({ok:true})
}