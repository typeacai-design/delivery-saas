import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { adminUnauthorizedResponse, getAdminSession } from '@/lib/admin-auth'

function getAdminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } })
}
const TIPOS = ['aviso', 'novidade', 'promocao', 'correcao']

export async function GET() {
  if (!(await getAdminSession())) return adminUnauthorizedResponse()
  try {
    const { data, error } = await getAdminClient().from('notificacoes').select('id,tenant_id,tipo,titulo,mensagem,link_url,created_at,expira_em').order('created_at', { ascending: false }).limit(50)
    if (error) throw error
    return NextResponse.json({ notificacoes: data || [] })
  } catch { return NextResponse.json({ error: 'Não foi possível carregar os avisos' }, { status: 500 }) }
}

// Publica um aviso: para todas as lojas (sem tenant_id) ou para uma loja (tenant_id).
export async function POST(request: Request) {
  if (!(await getAdminSession())) return adminUnauthorizedResponse()
  try {
    const body = await request.json()
    const titulo = String(body?.titulo || '').trim().slice(0, 120)
    const mensagem = String(body?.mensagem || '').trim().slice(0, 2000)
    const tipo = TIPOS.includes(body?.tipo) ? body.tipo : 'aviso'
    const tenant_id = body?.tenant_id ? String(body.tenant_id) : null
    let link_url: string | null = body?.link_url ? String(body.link_url).trim().slice(0, 500) : null
    if (link_url && !/^https?:\/\//i.test(link_url)) link_url = null
    if (!titulo || !mensagem) return NextResponse.json({ error: 'Título e mensagem são obrigatórios' }, { status: 400 })
    const { data, error } = await getAdminClient().from('notificacoes').insert({ titulo, mensagem, tipo, tenant_id, link_url }).select('id').single()
    if (error) throw error
    return NextResponse.json({ ok: true, id: data.id })
  } catch { return NextResponse.json({ error: 'Não foi possível publicar o aviso' }, { status: 500 }) }
}

export async function DELETE(request: Request) {
  if (!(await getAdminSession())) return adminUnauthorizedResponse()
  try {
    const id = new URL(request.url).searchParams.get('id')
    if (!id) return NextResponse.json({ error: 'id obrigatório' }, { status: 400 })
    const { error } = await getAdminClient().from('notificacoes').delete().eq('id', id)
    if (error) throw error
    return NextResponse.json({ ok: true })
  } catch { return NextResponse.json({ error: 'Não foi possível apagar o aviso' }, { status: 500 }) }
}
