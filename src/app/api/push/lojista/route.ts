import { authenticatedTenant, MANAGEMENT_ROLES, tenantAuthStatus } from '@/lib/tenant-auth'
import { adminEquipe, respostaEquipe } from '@/lib/equipe-server'

async function registrar(request: Request) {
  const auth = await authenticatedTenant(MANAGEMENT_ROLES)
  const status = tenantAuthStatus(auth)
  if (status || !auth.tenantId || !auth.user) return respostaEquipe({error:'Sem acesso'},status || 403)
  const body = await request.json().catch(()=>null)
  const endpoint = body?.endpoint
  if (typeof endpoint !== 'string' || endpoint.length>1000) return respostaEquipe({error:'Inscrição inválida'},400)
  const db = adminEquipe().from('push_inscricoes')
  if (request.method === 'DELETE') {
    const {error} = await db.delete().eq('endpoint',endpoint).eq('tenant_id',auth.tenantId).eq('user_id',auth.user.id)
    return respostaEquipe({ok:!error}, error?500:200)
  }
  if (!process.env.VAPID_PRIVATE_KEY || !process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || !process.env.WD_PUSH_SEGREDO)
    return respostaEquipe({error:'Notificações indisponíveis'},503)
  const {p256dh,auth:key} = body?.keys || {}
  const url = URL.canParse(endpoint) ? new URL(endpoint) : null
  if (!url || url.protocol!=='https:' || url.username || url.password || url.port ||
      !/^(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)*push\.apple\.com|(?:[a-z0-9-]+\.)*notify\.windows\.com)$/.test(url.hostname) ||
      typeof p256dh!=='string' || !/^[\w-]{87}$/.test(p256dh) || typeof key!=='string' || !/^[\w-]{22}$/.test(key))
    return respostaEquipe({error:'Inscrição inválida'},400)
  const {error}=await db.upsert({endpoint,p256dh,auth:key,user_id:auth.user.id,tenant_id:auth.tenantId},{onConflict:'endpoint'})
  return respostaEquipe({ok:!error},error?500:200)
}
export const POST = registrar
export const DELETE = registrar
