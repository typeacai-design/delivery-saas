import { situacaoDasLojas } from '@/lib/assinaturas-server'
import { brasiliaBounds, validCivilDay } from '@/lib/brasilia'
import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { adminUnauthorizedResponse, getAdminSession } from '@/lib/admin-auth'

function getAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  )
}

const fields =
  'id,codigo,tenant_id,cliente_nome,data_criacao,status,tipo_pedido,tipo_entrega,valor_total'
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
const pageSize = 250
export async function GET(request: Request) {
  if (!(await getAdminSession())) return adminUnauthorizedResponse()
  const params = new URL(request.url).searchParams
  const id = params.get('id'),
    loja = params.get('loja'),
    cursor = params.get('cursor')
  const from = params.get('from'),
    to = params.get('to')
  if (
    [id, loja, cursor].some((v) => v !== null && !uuid.test(v)) ||
    (from && !validCivilDay(from)) ||
    (to && !validCivilDay(to)) ||
    (from && to && from > to)
  )
    return NextResponse.json({ error: 'Filtro inválido' }, { status: 400 })
  const headers = { 'Cache-Control': 'private, no-store' }
  try {
    const db = getAdminClient()
    if (params.has('resumo')) {
      const { vencido } = await situacaoDasLojas()
      return NextResponse.json({ overdue: vencido.size }, { headers })
    }
    if (id) {
      const { data, error } = await db
        .from('pedidos')
        .select(
          `${fields},taxa_entrega,valor_desconto,forma_pagamento,pago,pedido_itens(nome,quantidade,valor_unitario,variante_nome,observacao,complementos,pedido_complementos(nome,quantidade,valor))`,
        )
        .is('deleted_at', null)
        .eq('id', id)
        .maybeSingle()
      if (error) throw error
      return NextResponse.json(
        { pedido: data },
        { headers, status: data ? 200 : 404 },
      )
    }
    if (params.has('lojas')) {
      let shops = db
        .from('tenants')
        .select('id,nome,created_at')
        .order('id')
        .limit(pageSize)
      if (cursor) shops = shops.gt('id', cursor)
      const { data, error } = await shops
      if (error) throw error
      return NextResponse.json(
        { rows: data, next: data.length === pageSize ? data.at(-1)?.id : null },
        { headers },
      )
    }
    let query = db
      .from('pedidos')
      .select(`${fields},pedido_itens(nome)`)
      .is('deleted_at', null)
      .or('tipo_pedido.is.null,tipo_pedido.neq.consolidado')
      .order('id')
      .limit(pageSize)
    if (cursor) query = query.gt('id', cursor)
    if (loja) query = query.eq('tenant_id', loja)
    if (from)
      query = query.gte('data_criacao', brasiliaBounds(from, from).start)
    if (to) query = query.lt('data_criacao', brasiliaBounds(to, to).end)
    const { data, error } = await query
    if (error) throw error
    return NextResponse.json(
      { rows: data, next: data.length === pageSize ? data.at(-1)?.id : null },
      { headers },
    )
  } catch {
    return NextResponse.json(
      { error: 'Falha ao consultar os pedidos.' },
      { status: 500 },
    )
  }
}
