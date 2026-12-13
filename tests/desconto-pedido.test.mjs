import test from 'node:test'
import assert from 'node:assert/strict'
import { calcularDesconto } from '../src/lib/desconto-pedido.ts'

const pedido = { valor_total: '34.00', valor_desconto: 0, taxa_entrega: '7', taxa_bairro: 7 }
for (const [tipo, entrada, esperado] of [
  ['valor', 31, 3], ['valor', 34, 0], ['valor', '0,01', 33.99],
  ['percentual', 50, 17], ['percentual', 100, 0], ['valor', 0, 34],
  ['valor', 34.01, null], ['percentual', 100.01, null], ['valor', -1, null],
  ['valor', '', null], ['valor', 1.234, null],
]) test(tipo + ' ' + entrada, () => {
  const r = calcularDesconto(pedido, entrada, tipo)
  assert.equal(r.produtos, 27)
  assert.equal(r.valido ? r.novoTotal : null, esperado)
})
test('substitui desconto anterior', () => {
  assert.equal(calcularDesconto({ ...pedido, valor_total: 3, valor_desconto: 31 }, 1, 'valor').novoTotal, 33)
})
test('retirada e arredondamento de meio centavo', () => {
  assert.equal(calcularDesconto({ valor_total: 10.01 }, 50, 'percentual').novoTotal, 5)
})
