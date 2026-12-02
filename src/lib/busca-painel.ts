export type ResultadoBusca = {
  grupo: 'Pedidos' | 'Clientes' | 'Produtos' | 'Registros' | 'Painel'
  id?: string
  titulo: string
  detalhe?: string
  href: string
}

const atalhos = [
  ['Visão geral', '/dashboard', 'início dashboard vendas resumo abrir loja fechar loja'],
  ['Pedidos', '/pedidos', 'vendas histórico cozinha entregas fluxo comandas'],
  ['Novo pedido', '/pedidos/novo', 'criar pedido venda manual balcão'],
  ['Clientes', '/clientes', 'cadastro CRM telefone whatsapp nome'],
  ['Produtos', '/cardapio?tab=produtos', 'cardápio catálogo categorias sabores editar produto'],
  ['Design do cardápio', '/cardapio?tab=design', 'cardápio público aparência logo banner tema cores'],
  ['Complementos', '/cardapio?tab=complementos', 'adicionais opções acompanhamentos'],
  ['Gestão', '/gestao', 'gerenciar administração estoque'],
  ['Equipe', '/equipe', 'funcionários atendente cozinha motoboy entregador permissões'],
  ['Financeiro', '/financeiro', 'faturamento fluxo de caixa receita despesa'],
  ['Contas a pagar e receber', '/financeiro?aba=contas', 'despesas cobranças faturas assinatura'],
  ['Formas de pagamento', '/financeiro?aba=pagamentos', 'pix cartão dinheiro pagamento'],
  ['Marketing', '/marketing', 'campanhas promoções divulgação'],
  ['Fidelidade', '/marketing?tab=fidelidade', 'cashback pontos recompensas'],
  ['Carrinho abandonado', '/marketing?tab=carrinho', 'recuperação mensagem whatsapp'],
  ['Cupons', '/marketing?tab=cupons', 'cupom desconto promoção código'],
  ['Avaliações', '/avaliacoes', 'comentário nota feedback'],
  ['Sorteios', '/sorteios', 'prêmios ganhador campanha'],
  ['Embaixadores', '/embaixadores', 'indicação afiliados'],
  ['Relatórios', '/relatorios', 'estatísticas desempenho vendas exportar'],
  ['Configurações', '/configuracoes', 'ajustes preferências loja'],
  ['Horários', '/configuracoes?tab=horarios', 'funcionamento abertura fechamento feriados dias'],
  ['Entregas', '/configuracoes?tab=entregas', 'taxa de entrega bairros regiões frete cobertura'],
  ['Configurar mesas', '/configuracoes?tab=mesas', 'mesa qrcode qr code comandas'],
  ['Mesas', '/mesas', 'salão atendimento comanda'],
  ['Meu perfil', '/configuracoes?tab=perfil', 'dados da loja conta responsável endereço'],
  ['Suporte', '/suporte', 'chamado ticket problema ajuda bug melhoria'],
] as const

export function normalizarBusca(valor: string) {
  return valor.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
}

export function buscarAtalhos(termo: string): ResultadoBusca[] {
  const busca = normalizarBusca(termo)
  const palavras = busca.split(/\s+/)
  return atalhos.flatMap(([titulo, href, termos]) => {
    const nome = normalizarBusca(titulo)
    const indice = nome + ' ' + normalizarBusca(termos)
    if (!busca || !palavras.every(palavra => indice.includes(palavra))) return []
    return [{ resultado: { grupo: 'Painel' as const, titulo, href }, ordem: nome === busca ? 0 : nome.startsWith(busca) ? 1 : 2 }]
  }).sort((a, b) => a.ordem - b.ordem).map(item => item.resultado).slice(0, 8)
}

export function regexBusca(termo: string) {
  const classes: Record<string, string> = {
    a: '[aáàâãä]', e: '[eéèêë]', i: '[iíìîï]', o: '[oóòôõö]', u: '[uúùûü]', c: '[cç]', n: '[nñ]',
  }
  return [...normalizarBusca(termo)].map(letra => classes[letra] || letra.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('')
}

export function padraoTelefone(termo: string) {
  if (!/^[\d\s()+.-]+$/.test(termo)) return ''
  const numero = termo.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '')
  return numero.split('').join('[[:space:]().+-]*')
}

export function padraoCodigoPedido(termo: string) {
  const codigo = /^(?:pedido\s+)?#?\s*(\d{1,5})(?:\s*[/.-]\s*(\d{2}))?$/i.exec(termo)
  return codigo ? '^' + codigo[1].padStart(5, '0') + '/' + (codigo[2] ? codigo[2] + '$' : '') : ''
}
