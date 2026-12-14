import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8')
const modal = () => {
  const source = read('../src/components/checkout-flow.tsx')
  return source.slice(source.indexOf('export function ProdutoModal('))
}

test('limit reached is computed per group from the existing max rule', () => {
  const source = modal()
  assert.match(source, /const quantidadeLista = listaAtualOrdenada\?\.complementos\?\.reduce/)
  assert.match(source, /const limiteListaAtingido = quantidadeLista >= maximoLista/)
  // the add guard keeps blocking selections beyond the limit
  assert.match(source, /if \(delta > 0 && quantidadeLista >= maximoLista\) return prev/)
})

test('unselected options dim to 40% and lose the add action when the limit is reached', () => {
  const source = modal()
  assert.match(source, /const opcaoIndisponivel = limiteListaAtingido && !complementosSelecionados\[comp\.id\]/)
  assert.match(source, /aria-disabled=\{opcaoIndisponivel \|\| undefined\}/)
  assert.match(source, /opcaoIndisponivel \? 'border-gray-200 opacity-40'/)
  assert.match(source, /transition-all duration-150/)
  assert.match(source, /aria-label=\{`Selecionar \$\{comp\.nome\}`\} disabled=\{limiteListaAtingido \|\|/)
})

test('selected options stay fully visible and can always be reduced', () => {
  const source = modal()
  assert.match(source, /complementosSelecionados\[comp\.id\] \? 'border-green-500 bg-green-50' : opcaoIndisponivel/)
  assert.match(source, /aria-label=\{`Remover \$\{comp\.nome\}`\} disabled=\{!complementosSelecionados\[comp\.id\]\}/)
})
