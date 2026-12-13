import { calcularDesconto } from '@/lib/desconto-pedido'
import { assinaturaVencida } from '@/lib/assinaturas-server'
import { PEDIDOS_BLOQUEADOS } from '@/lib/assinaturas'
import { NextResponse } from 'next/server'
import { authenticatedTenant } from '@/lib/tenant-auth'

export async function PATCH(request: Request) {
  try {
    const { supabase, tenantId } = await authenticatedTenant(['owner', 'manager'])
    if (!tenantId) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
    }
    if (tenantId && await assinaturaVencida(tenantId)) return NextResponse.json({ error: PEDIDOS_BLOQUEADOS }, { status: 402 })

    // Extrair ID do path
    const url = new URL(request.url)
    const pathParts = url.pathname.split('/')
    const pedidoId = pathParts[pathParts.length - 2] // /api/pedidos/[id]/desconto

    const { valor_desconto: solicitado, valor_total: previsto } = await request.json()

    if (typeof solicitado !== 'number' || typeof previsto !== 'number') {
      return NextResponse.json({ error: 'valor_desconto e valor_total são obrigatórios' }, { status: 400 })
    }

    // Verificar se o pedido pertence ao tenant
    const { data: pedido, error: fetchError } = await supabase
      .from('pedidos')
      .select('id, tenant_id, valor_total, valor_desconto')
      .eq('id', pedidoId)
      .single()

    if (fetchError || !pedido) {
      return NextResponse.json({ error: 'Pedido não encontrado' }, { status: 404 })
    }

    if (pedido.tenant_id !== tenantId) {
      return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })
    }

    const calculo = calcularDesconto(pedido, solicitado, 'valor')
    if (!calculo.valido) {
      return NextResponse.json({ error: 'Desconto fora do limite do pedido com frete' }, { status: 400 })
    }
    if (calculo.novoTotal !== previsto) {
      return NextResponse.json({ error: 'Total alterado. Atualize o pedido e tente novamente.' }, { status: 409 })
    }
    const { desconto: valor_desconto, novoTotal: valor_total } = calculo
    let update = supabase.from('pedidos').update({ valor_desconto, valor_total })
      .eq('id', pedidoId).eq('tenant_id', tenantId).eq('valor_total', pedido.valor_total)
    update = pedido.valor_desconto == null
      ? update.is('valor_desconto', null)
      : update.eq('valor_desconto', pedido.valor_desconto)
    const { data: salvo, error: updateError } = await update.select('valor_desconto, valor_total').maybeSingle()

    if (updateError) {
      console.error('Erro ao aplicar desconto:', updateError)
      return NextResponse.json({ error: 'Erro ao aplicar desconto' }, { status: 500 })
    }

    if (!salvo) return NextResponse.json({ error: 'Pedido alterado. Atualize e tente novamente.' }, { status: 409 })
    return NextResponse.json({ success: true, ...salvo })

  } catch (error) {
    console.error('desconto_error:', error)
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }
}
