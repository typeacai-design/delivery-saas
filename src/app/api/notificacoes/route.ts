import { NextResponse } from 'next/server'
import { MANAGEMENT_ROLES, authenticatedTenant, tenantAuthStatus } from '@/lib/tenant-auth'

const noStore = { 'Cache-Control': 'no-store' }

// Lista os avisos do sino (RLS ja filtra por loja/geral/expiracao) e quais o usuario ja leu.
export async function GET() {
  try {
    const auth = await authenticatedTenant(MANAGEMENT_ROLES)
    const { supabase, user } = auth
    const status = tenantAuthStatus(auth)
    if (status || !user) return NextResponse.json({ error: status === 401 ? 'Não autenticado' : 'Sem permissão para esta loja' }, { status: status || 401, headers: noStore })

    const { data: lista, error } = await supabase
      .from('notificacoes')
      .select('id,tipo,titulo,mensagem,link_url,created_at,tenant_id')
      .order('created_at', { ascending: false })
      .limit(30)
    if (error) throw error

    const ids = (lista || []).map(n => n.id)
    const { data: lidas } = ids.length
      ? await supabase.from('notificacoes_lidas').select('notificacao_id').eq('user_id', user.id).in('notificacao_id', ids)
      : { data: [] as { notificacao_id: string }[] }
    const lidasSet = new Set((lidas || []).map(l => l.notificacao_id))

    const notificacoes = (lista || [])
      .filter(n => !n.tenant_id || n.tenant_id === auth.tenantId)
      .map(n => ({ id: n.id, tipo: n.tipo, titulo: n.titulo, mensagem: n.mensagem, link_url: n.link_url, created_at: n.created_at, lida: lidasSet.has(n.id) }))
    return NextResponse.json({ notificacoes, nao_lidas: notificacoes.filter(n => !n.lida).length }, { headers: noStore })
  } catch {
    return NextResponse.json({ error: 'Não foi possível carregar os avisos' }, { status: 500, headers: noStore })
  }
}

// Marca como lidos: { ids: string[] } ou { todas: true }.
export async function POST(request: Request) {
  try {
    const auth = await authenticatedTenant(MANAGEMENT_ROLES)
    const { supabase, user } = auth
    const status = tenantAuthStatus(auth)
    if (status || !user) return NextResponse.json({ error: status === 401 ? 'Não autenticado' : 'Sem permissão para esta loja' }, { status: status || 401, headers: noStore })

    const body = await request.json().catch(() => ({}))
    let ids: string[] = Array.isArray(body?.ids) ? body.ids.filter((x: unknown) => typeof x === 'string').slice(0, 100) : []
    if (body?.todas === true) {
      const { data } = await supabase.from('notificacoes').select('id,tenant_id').order('created_at', { ascending: false }).limit(100)
      ids = (data || []).filter(n => !n.tenant_id || n.tenant_id === auth.tenantId).map(n => n.id)
    }
    if (!ids.length) return NextResponse.json({ ok: true }, { headers: noStore })

    const { error } = await supabase
      .from('notificacoes_lidas')
      .upsert(ids.map(id => ({ notificacao_id: id, user_id: user.id })), { onConflict: 'notificacao_id,user_id', ignoreDuplicates: true })
    if (error) throw error
    return NextResponse.json({ ok: true }, { headers: noStore })
  } catch {
    return NextResponse.json({ error: 'Não foi possível marcar como lido' }, { status: 500, headers: noStore })
  }
}
