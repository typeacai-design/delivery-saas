import { authenticatedTenant, MANAGEMENT_ROLES, tenantAuthStatus } from '@/lib/tenant-auth'

export async function GET(request: Request) {
  const auth = await authenticatedTenant(MANAGEMENT_ROLES)
  const status = tenantAuthStatus(auth)
  if (status) return Response.json({ error: 'Sem acesso à busca.' }, { status })

  const q = new URL(request.url).searchParams.get('q')?.trim()
  if (!q || q.length > 100) return Response.json({ resultados: [] })

  const { data, error } = await auth.supabase.rpc('buscar_painel_lojista', { p_tenant: auth.tenantId, p_termo: q })
  if (error) return Response.json({ error: 'Não foi possível buscar os dados da loja.' }, { status: 500 })
  return Response.json({ resultados: data })
}
