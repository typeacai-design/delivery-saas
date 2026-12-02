import { assinaturaVencida, billingClient } from '@/lib/assinaturas-server'
import { padraoCodigoPedido, padraoTelefone, regexBusca, type ResultadoBusca } from '@/lib/busca-painel'
import { authenticatedTenant, MANAGEMENT_ROLES, tenantAuthStatus } from '@/lib/tenant-auth'
import { formatarCodigoPedido } from '@/lib/utils'

const headers = { 'Cache-Control': 'no-store' }
const limite = 8
const registros: Record<string, string> = {
  Categoria: '/cardapio?tab=produtos', Complemento: '/cardapio?tab=complementos',
  Variante: '/cardapio?tab=produtos', Cupom: '/marketing?tab=cupons', Insumo: '/gestao',
  Mesa: '/configuracoes?tab=mesas', Bairro: '/configuracoes?tab=entregas', Despesa: '/financeiro?aba=contas',
}
type Registro = { tipo: string; id: string; titulo: string; detalhe: string | null }

export async function GET(request: Request) {
  try {
    const auth = await authenticatedTenant(MANAGEMENT_ROLES)
    const status = tenantAuthStatus(auth)
    if (status || !auth.tenantId) return Response.json({ error: 'Acesso indisponível.' }, { status: status || 403, headers })

    const termo = new URL(request.url).searchParams.get('q')?.trim().slice(0, 80) || ''
    if (!termo) return Response.json({ resultados: [] }, { headers })

    const { tenantId, supabase } = auth
    const busca = regexBusca(termo)
    const telefone = padraoTelefone(termo)
    const numeroPedido = padraoCodigoPedido(termo)
    const pedidoId = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(termo) ? termo : null

    const clientes = supabase.from('clientes').select('id,nome,telefone').eq('tenant_id', tenantId)
      .eq('ativo', true).not('nome', 'ilike', '%[dup-%').order('nome').order('id').limit(limite)
    const produtos = supabase.from('produtos').select('id,nome,categorias!inner(ativo)')
      .eq('tenant_id', tenantId).eq('categorias.ativo', true)
      .filter('nome', 'imatch', busca).order('nome').order('id').limit(limite)
    const localizarPedidos = async () => {
      if (await assinaturaVencida(tenantId)) return []
      const pedidos = billingClient().from('pedidos').select('id,codigo,cliente_nome,data_criacao')
        .eq('tenant_id', tenantId).is('deleted_at', null).order('data_criacao', { ascending: false }).order('id').limit(limite)
      const query = pedidoId ? pedidos.eq('id', pedidoId)
        : numeroPedido && telefone ? pedidos.or('codigo.match.' + numeroPedido + ',cliente_whatsapp.match."' + telefone + '"')
        : numeroPedido ? pedidos.filter('codigo', 'match', numeroPedido)
        : telefone ? pedidos.filter('cliente_whatsapp', 'match', telefone)
        : pedidos.filter('cliente_nome', 'imatch', busca)
      const { data, error } = await query
      if (error) throw error
      return data
    }

    const [clientesBusca, produtosBusca, pedidosBusca, outrosBusca] = await Promise.allSettled([
      telefone ? clientes.filter('telefone', 'match', telefone) : clientes.filter('nome', 'imatch', busca),
      produtos,
      localizarPedidos(),
      supabase.rpc('buscar_painel_lojista', { p_tenant: tenantId, p_termo: termo }),
    ])
    const resultados: ResultadoBusca[] = []
    if (pedidosBusca.status === 'fulfilled') {
      resultados.push(...pedidosBusca.value.map(pedido => ({
        grupo: 'Pedidos' as const,
        titulo: 'Pedido ' + formatarCodigoPedido(pedido.id, pedido.data_criacao, pedido.codigo),
        detalhe: pedido.cliente_nome || undefined,
        href: '/pedidos?buscarPedido=' + pedido.id,
      })))
    }
    if (clientesBusca.status === 'fulfilled' && !clientesBusca.value.error) {
      resultados.push(...clientesBusca.value.data.map(cliente => ({
        grupo: 'Clientes' as const, titulo: cliente.nome, detalhe: cliente.telefone,
        href: '/clientes?buscarCliente=' + cliente.id,
      })))
    }
    if (produtosBusca.status === 'fulfilled' && !produtosBusca.value.error) {
      resultados.push(...produtosBusca.value.data.map(produto => ({
        grupo: 'Produtos' as const, titulo: produto.nome, href: '/cardapio?tab=produtos&buscarProduto=' + produto.id,
      })))
    }

    if (outrosBusca.status === 'fulfilled' && !outrosBusca.value.error) {
      for (const item of (outrosBusca.value.data ?? []) as Registro[]) {
        const href = registros[item.tipo]
        if (href) resultados.push({ grupo: 'Registros', titulo: item.titulo, detalhe: item.tipo, href, id: item.id })
      }
    }

    const incompleta = outrosBusca.status === 'rejected' || Boolean(outrosBusca.value.error) || pedidosBusca.status === 'rejected' || clientesBusca.status === 'rejected'
      || produtosBusca.status === 'rejected' || (clientesBusca.status === 'fulfilled' && Boolean(clientesBusca.value.error))
      || (produtosBusca.status === 'fulfilled' && Boolean(produtosBusca.value.error))
    return Response.json({ resultados, incompleta }, { headers })
  } catch (error) {
    console.error('Falha na busca do painel', error)
    return Response.json({ error: 'Não foi possível consultar os dados da loja.' }, { status: 500, headers })
  }
}
