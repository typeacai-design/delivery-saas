type Pedido = { valor_total: unknown, valor_desconto?: unknown, taxa_entrega?: unknown, taxa_bairro?: unknown }
const centavos = (v: unknown) => Math.round(Number(v) * 100)

export function calcularDesconto(p: Pedido, entrada: string | number, tipo: 'valor' | 'percentual') {
  // Repor o desconto anterior uma única vez. O total já inclui a entrega.
  const base = centavos(p.valor_total) + centavos(p.valor_desconto ?? 0)
  const frete = centavos(p.taxa_entrega ?? p.taxa_bairro ?? 0)
  const texto = String(entrada).trim().replace(',', '.')
  const valor = centavos(texto)
  const percentual = tipo === 'percentual'
  const abatimento = percentual ? Math.round(base * valor / 10000) : valor
  const valido = /^\d+(\.\d{1,2})?$/.test(texto) && Number.isSafeInteger(base)
    && Number.isSafeInteger(valor) && valor <= (percentual ? 10000 : base)
    && (!percentual || Number.isSafeInteger(base * valor))
  return { valido, total: base / 100, frete: frete / 100, produtos: (base - frete) / 100,
    desconto: abatimento / 100, novoTotal: (base - abatimento) / 100 }
}
