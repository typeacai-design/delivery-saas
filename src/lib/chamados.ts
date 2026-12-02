export const areas = {
  'Painel do lojista': ['Visão geral', 'Pedidos', 'Clientes', 'Cardápio', 'Gestão', 'Equipe', 'Marketing', 'Relatórios', 'Configurações', 'Outra / Não sei'],
  'Cardápio público': ['Página inicial', 'Produtos', 'Carrinho', 'Finalizar pedido', 'Acompanhar pedido', 'Outra / Não sei'],
}

export const afetados = ['Eu ou minha equipe', 'Cliente final', 'Ambos']
export const categorias = { bug: 'Problema', sugestao: 'Melhoria', duvida: 'Ajuda', billing: 'Cobrança' }
export const statusAdmin = {
  aberto: 'Aberto',
  em_andamento: 'Em análise',
  aguardando_lojista: 'Aguardando lojista',
  em_avaliacao: 'Em avaliação',
  resolvido: 'Resolvido',
}
export const statusChamado: Record<string, string> = { ...statusAdmin, fechado: 'Encerrado', cancelado: 'Cancelado' }
export const finalizado = (status: string) => ['resolvido', 'fechado', 'cancelado'].includes(status)
export const limiteImagens = 3
export const limiteBytesImagens = 2 * 1024 * 1024

export type Chamado = {
  id: string
  assunto: string
  descricao?: string
  categoria: keyof typeof categorias
  status: string
  afetado?: string | null
  created_at: string
  resposta_admin?: string | null
  imagens?: string[]
  conversa?: { admin: boolean; texto: string; data: string }[]
  tenants?: { nome: string } | null
}
