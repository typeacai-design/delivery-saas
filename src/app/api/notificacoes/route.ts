import { NextResponse } from 'next/server'
import { MANAGEMENT_ROLES, authenticatedTenant, tenantAuthStatus } from '@/lib/tenant-auth'

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const noStore = { 'Cache-Control': 'no-store' }

// Lista os avisos do sino (RLS ja filtra por loja/geral/expiracao) e quais o usuario ja leu.
export async function GET() {
  try {
    const auth = await authenticatedTenant(MANAGEMENT_ROLES)
    const { supabase, user, tenantId } = auth
    const status = tenantAuthStatus(auth)
    if (status || !user || !tenantId) return NextResponse.json({ error: status === 401 ? 'Não autenticado' : 'Sem permissão para esta loja' }, { status: status || 401, headers: noStore })

    const { data: lista, error } = await supabase
      .from('notificacoes')
      .select('id,tipo,titulo,mensagem,link_url,created_at')
      .or(`tenant_id.is.null,tenant_id.eq.${tenantId}`)
      .order('created_at', { ascending: false })
      .limit(30)
    if (error) throw error

    const ids = (lista || []).map(n => n.id)
    const { data: lidas, error: readError } = ids.length
      ? await supabase.from('notificacoes_lidas').select('notificacao_id').eq('user_id', user.id).in('notificacao_id', ids)
      : { data: null, error: null }
    if (readError) throw readError
    const lidasSet = new Set((lidas || []).map(l => l.notificacao_id))

    const notificacoes = (lista || [])
      .map(n => ({ ...n, lida: lidasSet.has(n.id) }))
    return NextResponse.json({ notificacoes }, { headers: noStore })
  } catch {
    return NextResponse.json({ error: 'Não foi possível carregar os avisos' }, { status: 500, headers: noStore })
  }
}

// Marca como lidos: { ids: string[] } ou { todas: true }.
export async function POST(request: Request) {
  try {
    const auth = await authenticatedTenant(MANAGEMENT_ROLES)
    const { supabase, user, tenantId } = auth
    const status = tenantAuthStatus(auth)
    if (status || !user || !tenantId) return NextResponse.json({ error: status === 401 ? 'Não autenticado' : 'Sem permissão para esta loja' }, { status: status || 401, headers: noStore })

    const body = await request.json().catch(() => ({}))
    const ids = body?.todas === true ? null : body?.ids ?? undefined
    if (ids !== null && (!Array.isArray(ids) || ids.length > 100
      || ids.some(id => typeof id !== 'string' || !uuid.test(id)))) {
      return NextResponse.json({ error: 'Informe avisos válidos' }, { status: 400, headers: noStore })
    }
    const { error } = await supabase.rpc('marcar_notificacoes_lidas', { p_tenant_id: tenantId, p_ids: ids })
    if (error) throw error
    return NextResponse.json({ ok: true }, { headers: noStore })
  } catch {
    return NextResponse.json({ error: 'Não foi possível marcar como lido' }, { status: 500, headers: noStore })
  }
}
