export type Order = {
  id: string
  codigo: string
  tenant_id: string
  cliente_nome: string
  status: string
  data_criacao: string
  tipo_pedido: string
  tipo_entrega: string
  valor_total: number
  pedido_itens: { nome: string }[]
}
export type Shop = { id: string; nome: string; created_at: string }
export const statuses: Record<string, string> = {
  novo: 'Novo',
  preparando: 'Preparando',
  pronto: 'Pronto',
  saiu: 'Em entrega',
  finalizado: 'Finalizado',
  entregue: 'Entregue',
  cancelado: 'Cancelado',
}
export function stage(o: Order) {
  return o.status === 'entregue' &&
    ['mesa', 'retirada', 'balcao'].includes(o.tipo_pedido || o.tipo_entrega)
    ? 'finalizado'
    : o.status
}
export function completed(o: Order) {
  return ['entregue', 'finalizado'].includes(o.status)
}
export function gross(rows: Order[]) {
  return (
    rows.reduce(
      (sum, o) =>
        sum + (completed(o) ? Math.round(Number(o.valor_total) * 100) : 0),
      0,
    ) / 100
  )
}
export function groupOrders(rows: Order[], key: (o: Order) => string) {
  const result = new Map<string, Order[]>()
  for (const o of rows) {
    const k = key(o)
    if (!result.has(k)) result.set(k, [])
    result.get(k)!.push(o)
  }
  return [...result.entries()]
}
