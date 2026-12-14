import { calcularDesconto } from './desconto-pedido.ts';
export function discountAmount(value: string, type: 'valor' | 'percentual', order: { valor_total: number | string; valor_desconto?: number | string; valor_subtotal?: number | string }) {
  const r = calcularDesconto(order,value,type);
  if (!r.valido) throw new Error('Informe um desconto válido dentro do total com frete.');
  return r.desconto;
}
export function reviewUrl(token: unknown) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{32,200}$/.test(token)) throw new Error('Não foi possível gerar o link de avaliação.');
  return `https://wedelivery.site/avaliar/${token}`;
}
