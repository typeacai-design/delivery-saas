import test from 'node:test'
import assert from 'node:assert/strict'
import { stage, gross, groupOrders } from '../src/lib/admin-orders.ts'
import { brasiliaDay } from '../src/lib/brasilia.ts'
test('Vendas concluídas, centavos, retirada e entrega', () => {
  const rows = [
    'entregue',
    'finalizado',
    'cancelado',
    'novo',
    'preparando',
    'saiu',
    'pronto',
  ].map((status, i) => ({ status, valor_total: i === 0 ? 0.1 : 0.2 }))
  assert.equal(gross(rows), 0.3)
  assert.equal(stage({ ...rows[0], tipo_pedido: 'retirada' }), 'finalizado')
  assert.equal(stage({ ...rows[0], tipo_pedido: 'delivery' }), 'entregue')
  assert.equal(gross([]), 0)
})
test('Agrupamento por loja e mês no horário de Brasília', () => {
  const rows = [
    '2026-10-01T02:59:00Z',
    '2026-10-01T03:00:00Z',
    '2026-10-02T03:00:00Z',
  ].map((date, i) => ({
    date,
    tenant: i % 2,
    status: 'entregue',
    valor_total: 10 + i,
  }))
  assert.deepEqual(
    groupOrders(rows, (o) => brasiliaDay(new Date(o.date)).slice(0, 7)).map(
      ([k, v]) => [k, gross(v)],
    ),
    [
      ['2026-09', 10],
      ['2026-10', 23],
    ],
  )
  assert.deepEqual(
    groupOrders(rows, (o) => o.tenant).map(([, v]) => gross(v)),
    [22, 11],
  )
})
