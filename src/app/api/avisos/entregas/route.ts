import { createClient } from '@supabase/supabase-js'
import { authenticatedTenant, MANAGEMENT_ROLES } from '@/lib/tenant-auth'

export async function POST(request: Request) {
  if (request.headers.get('x-wd-aviso') !== 'entregas') return new Response(null,{status:400})
  const body = await request.json().catch(()=>null)
  if(typeof body?.acesso !== 'string'|| !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(body.acesso))
    return new Response(null,{status:400})
  const {user,tenantId}=await authenticatedTenant(MANAGEMENT_ROLES)
  if(!user || !tenantId || user.id!==body.usuario) return new Response(null,{status:403})
  const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}})
  const {data,error}=body.aviso==='data-pedido'
    ? await db.rpc('registrar_aviso_data_pedido',{p_usuario:user.id})
    : await db.rpc('registrar_aviso_entregas',{p_usuario:user.id,p_acesso:body.acesso})
  if(error) return new Response(null,{status:503})
  return Response.json({mostrar:data===true},{headers:{'Cache-Control':'no-store'}})
}
