import assert from 'node:assert/strict'
import test from 'node:test'
import { buscarAtalhos, padraoCodigoPedido, padraoTelefone, regexBusca } from '../src/lib/busca-painel.ts'

test('a busca localiza configurações pelo nome e funcionalidades por sinônimos', () => {
  assert.equal(buscarAtalhos('configuracoes')[0].href, '/configuracoes')
  assert.equal(buscarAtalhos('taxa entrega')[0].href, '/configuracoes?tab=entregas')
  assert.equal(buscarAtalhos('PIX')[0].href, '/financeiro?aba=pagamentos')
  assert.equal(buscarAtalhos('cashback')[0].href, '/marketing?tab=fidelidade')
  assert.deepEqual(buscarAtalhos(''), [])
})

test('nomes aceitam acentos e sinais são pesquisados literalmente', () => {
  assert.match('João da Conceição', new RegExp(regexBusca('joao da conceicao'), 'i'))
  assert.match('João (Loja 1)', new RegExp(regexBusca('(Loja 1)'), 'i'))
  assert.doesNotMatch('Loja 1', new RegExp(regexBusca('(Loja 1)'), 'i'))
})

test('número do pedido aceita zeros, prefixo e ano opcionais', () => {
  assert.match('00123/26', new RegExp(padraoCodigoPedido('123')))
  assert.match('00123/26', new RegExp(padraoCodigoPedido('Pedido #00123/26')))
  assert.doesNotMatch('00123/25', new RegExp(padraoCodigoPedido('123/26')))
  assert.equal(padraoCodigoPedido('(11) 98888-7777'), '')
})

test('telefone usa dígitos e admite separadores e DDI brasileiro', () => {
  assert.equal(padraoTelefone('+55 (11) 98888-7777'), padraoTelefone('11988887777'))
  assert.equal(padraoTelefone('João'), '')
  assert.equal(padraoTelefone('()'), '')
})
