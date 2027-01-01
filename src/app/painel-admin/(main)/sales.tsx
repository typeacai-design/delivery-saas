'use client'
import { useState, useEffect, useRef } from 'react'
import { savedItemTotal } from '@/lib/product-pricing'
import { parseComplements } from '@/lib/flavor-pricing'
import Link from 'next/link'
import {
  Banknote,
  Receipt,
  Store,
  TrendingUp,
  ChevronRight,
  X,
  RefreshCw,
} from 'lucide-react'
import { useToast } from '@/components/toast'
import { adminFetch } from '@/lib/admin-fetch'
import {
  BRASILIA,
  brasiliaDay,
  civilDayShift,
  civilLabel,
  formatBrasilia,
} from '@/lib/brasilia'
import { formatCurrency as money } from '@/lib/utils'
import {
  completed,
  gross,
  groupOrders,
  stage,
  statuses,
  type Shop,
  type Order,
} from '@/lib/admin-orders'

const api = '/api/admin/pedidos?'
const periods = [
  'Hoje',
  '7 dias',
  'Este mês',
  '30 dias',
  '90 dias',
  '1 ano',
  'Total',
]
const colors = [
  '#306add',
  '#ac6200',
  '#8555ce',
  '#0187a0',
  '#476475',
  '#078441',
  '#cf4359',
]
const dateKey = new Intl.DateTimeFormat('sv-SE', { timeZone: BRASILIA })
const day = (o: Order) => dateKey.format(new Date(o.data_criacao))
const code = (o: Order) => o.codigo || o.id.slice(0, 8)
type Extra = { nome: string; valor: number; quantidade: number }
type Detail = Omit<Order, 'pedido_itens'> & {
  pago: boolean
  taxa_entrega: number
  valor_desconto: number
  forma_pagamento: string[] | string
  pedido_itens: Array<{
    nome: string
    quantidade: number
    valor_unitario: number
    observacao: string
    variante_nome: string
    complementos: Extra[]
    pedido_complementos: Extra[]
  }>
}
async function collect<T>(query: string, signal: AbortSignal) {
  const rows: T[] = []
  let cursor = ''
  do {
    const response = await adminFetch(api + query + cursor, {
      signal,
      cache: 'no-store',
    })
    if (!response.ok) throw Error()
    const data = await response.json()
    rows.push(...data.rows)
    cursor = data.next ? '&cursor=' + data.next : ''
  } while (cursor)
  return rows
}
function badge(o: Order) {
  const key = stage(o),
    color = colors[Object.keys(statuses).indexOf(key)] || '#526159'
  return (
    <span className="badge" style={{ color, background: color + '14' }}>
      {statuses[key] || key}
    </span>
  )
}
function ReceiptDialog({
  id,
  shop,
  close,
}: {
  id: string
  shop: string
  close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [order, set] = useState<Detail>()
  const [failed, fail] = useState(false)
  useEffect(() => {
    dialog.current?.showModal()
    const controller = new AbortController()
    adminFetch(api + 'id=' + id, {
      signal: controller.signal,
      cache: 'no-store',
    })
      .then(async (r) => {
        if (!r.ok) throw Error()
        set((await r.json()).pedido)
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true)
      })
    return () => controller.abort()
  }, [id])
  return (
    <dialog
      ref={dialog}
      onClose={close}
      aria-label="Detalhes do pedido"
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <article>
        <div className="between">
          <strong>{shop}</strong>
          <button aria-label="Fechar" onClick={close}>
            <X size={18} />
          </button>
        </div>
        {!order ? (
          <p>
            {failed
              ? 'Pedido indisponível. Feche e tente novamente.'
              : 'Consultando pedido…'}
          </p>
        ) : (
          <>
            <h2>Pedido #{code(order)}</h2>
            <p>
              {formatBrasilia(order.data_criacao, 'datetime')} ·{' '}
              {order.tipo_pedido || order.tipo_entrega}
            </p>
            {badge(order)}
            <hr />
            <strong>{order.cliente_nome || 'Cliente não informado'}</strong>
            <p>
              {[order.forma_pagamento].flat().join(' · ') ||
                'Pagamento não informado'}{' '}
              · {order.pago ? 'Pago' : 'Sem confirmação de pagamento'}
            </p>
            {!order.pedido_itens.length && <p>Sem itens registrados</p>}
            {order.pedido_itens.map((item, i) => {
              const extras = item.pedido_complementos?.length
                ? item.pedido_complementos
                : parseComplements(item.complementos)
              return (
                <div className="receipt between" key={i}>
                  <div>
                    {item.quantidade} × {item.nome} {item.variante_nome}
                    <br />
                    <small>
                      {money(item.valor_unitario)} por unidade, sem extras
                    </small>
                    {extras.map((x, j) => (
                      <small key={j}>
                        <br />+ {x.quantidade || 1} × {x.nome}{' '}
                        {x.valor != null && money(x.valor)}
                      </small>
                    ))}
                    {item.observacao && <p>{item.observacao}</p>}
                  </div>
                  <b>
                    {money(savedItemTotal({ ...item, complementos: extras }))}
                  </b>
                </div>
              )
            })}
            <div className="between">
              Entrega<b>{money(order.taxa_entrega)}</b>
            </div>
            <div className="between">
              Desconto<b>{money(order.valor_desconto)}</b>
            </div>
            <hr />
            <h2 className="between">
              Total <b>{money(order.valor_total)}</b>
            </h2>
            <p>
              {completed(order)
                ? 'Incluído no faturamento bruto'
                : 'Fora do faturamento bruto'}
            </p>
            <Link href={'/painel-admin/lojistas?loja=' + order.tenant_id}>
              Perfil da loja ›
            </Link>
          </>
        )}
      </article>
    </dialog>
  )
}
export default function Sales({
  mode = 'home',
  initialShop = '',
}: {
  mode?: 'home' | 'orders' | 'reports'
  initialShop?: string
}) {
  const { error: notify } = useToast()
  const [shop, choose] = useState(initialShop),
    [period, periodSet] = useState(
      mode === 'orders' ? 6 : mode === 'home' ? 1 : 2,
    )
  const [overdue, setOverdue] = useState<number | null>(null)
  const [orders, setOrders] = useState<Order[]>([]),
    [shops, setShops] = useState<Shop[]>([])
  const [status, filter] = useState(''),
    [search, find] = useState(''),
    [date, pick] = useState('')
  const [limit, more] = useState(25),
    [id, open] = useState(''),
    [monthly, group] = useState(mode === 'orders')
  const [revision, reload] = useState(0),
    [loaded, ready] = useState(''),
    [failed, fail] = useState(false)
  const today = brasiliaDay()
  const from = [
    today,
    civilDayShift(today, -6),
    today.slice(0, 8) + '01',
    civilDayShift(today, -29),
    civilDayShift(today, -89),
    civilDayShift(today, -364),
    '',
  ][period]
  const params = new URLSearchParams({ to: today })
  if (shop) params.set('loja', shop)
  if (from) params.set('from', from)
  const query = params.toString(),
    key = query + '#' + revision
  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      collect<Shop>('lojas=1', controller.signal),
      collect<Order>(query, controller.signal),
    ])
      .then(([stores, rows]) => {
        if (controller.signal.aborted) return
        setShops(stores.sort((a, b) => a.nome.localeCompare(b.nome)))
        setOrders(
          rows.sort(
            (a, b) => Date.parse(b.data_criacao) - Date.parse(a.data_criacao),
          ),
        )
        fail(false)
        ready(key)
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true)
      })
    return () => controller.abort()
  }, [query, key])
  useEffect(() => {
    if (mode !== 'reports') return
    const controller = new AbortController()
    adminFetch(api + 'resumo=1', { signal: controller.signal })
      .then(async (r) => {
        if (r.ok) setOverdue((await r.json()).overdue)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [mode, revision])
  const names = new Map(shops.map((s) => [s.id, s.nome]))
  const name = (o: Order) => names.get(o.tenant_id) || 'Loja indisponível'
  const term = search.trim().toLowerCase()
  const rows = orders.filter(
    (o) =>
      (!status ||
        (status === 'vendas'
          ? completed(o)
          : status === 'abertos'
            ? !completed(o) && o.status !== 'cancelado'
            : stage(o) === status)) &&
      (!date || day(o).startsWith(date)) &&
      (!term ||
        [
          '#' + code(o),
          o.cliente_nome,
          name(o),
          ...o.pedido_itens.map((x) => x.nome),
        ]
          .join(' ')
          .toLowerCase()
          .includes(term)),
  )
  const sales = rows.filter(completed),
    total = gross(sales)
  const groups = groupOrders(rows, (o) => day(o).slice(0, monthly ? 7 : 10))
  const points = groups.map(([label, r]) => ({
    label,
    value: gross(r),
    count: r.length,
  }))
  const max = Math.max(1, ...points.map((p) => p.value))
  const counts = Object.keys(statuses).map(
    (s) => rows.filter((o) => stage(o) === s).length,
  )
  let angle = 0
  const stops = counts.map((n, i) => {
    const start = angle
    angle += (360 * n) / (rows.length || 1)
    return colors[i] + ' ' + start + 'deg ' + angle + 'deg'
  })
  function reset() {
    filter('')
    pick('')
    find('')
    more(25)
  }
  function drill(s = '', d = date) {
    filter(s)
    pick(d)
    more(25)
    requestAnimationFrame(() =>
      document
        .getElementById('admin-orders')
        ?.scrollIntoView({ block: 'start' }),
    )
  }
  function csv() {
    const cell = (v: unknown) =>
      '"' +
      String(v ?? '')
        .replace(/^[\s]*[=+@-]/, "'$&")
        .replaceAll('"', '""') +
      '"'
    const lines = [
      [
        'Pedido',
        'Loja',
        'Cliente',
        'Entrada (Brasília)',
        'Status',
        'Valor',
        'Itens',
      ],
      ...rows.map((o) => [
        code(o),
        name(o),
        o.cliente_nome,
        formatBrasilia(o.data_criacao, 'datetime'),
        statuses[stage(o)] || o.status,
        Number(o.valor_total).toFixed(2).replace('.', ','),
        o.pedido_itens.map((x) => x.nome).join(', '),
      ]),
    ]
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob(
        ['\uFEFF' + lines.map((line) => line.map(cell).join(';')).join('\n')],
        { type: 'text/csv' },
      ),
    )
    a.download = 'pedidos-' + today + '.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const selected = rows.find((o) => o.id === id)
  return (
    <div className="wd-sales">
      <h1>
        {shop && names.has(shop)
          ? names.get(shop)
          : mode === 'home'
            ? 'Visão geral'
            : mode === 'reports'
              ? 'Relatórios'
              : 'Pedidos'}
      </h1>
      <p>
        {shop ? 'Pedidos da loja' : 'Todas as lojas'} · {civilLabel(today)} ·
        Brasília{' '}
        <button
          aria-label="Atualizar pedidos"
          className="plain"
          onClick={() => {
            fail(false)
            reload(revision + 1)
          }}
        >
          <RefreshCw size={16} />
        </button>
      </p>
      <div className="tabs">
        {periods.map((t, i) => (
          <button
            key={t}
            className={period === i ? 'on' : ''}
            onClick={() => {
              periodSet(i)
              reset()
              group(i >= 4)
            }}
          >
            {t}
          </button>
        ))}
      </div>
      <div className="flex">
        <select
          aria-label="Lojista"
          value={shop}
          onChange={(e) => {
            choose(e.target.value)
            reset()
          }}
        >
          <option value="">Todas as lojas</option>
          {shops.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nome}
            </option>
          ))}
        </select>
        {shop && (
          <Link
            href={'/painel-admin/lojistas?loja=' + encodeURIComponent(shop)}
          >
            Perfil da loja ›
          </Link>
        )}
        {mode !== 'home' && (
          <input
            aria-label="Data de entrada"
            type="date"
            max={today}
            value={date.length === 10 ? date : ''}
            onChange={(e) => {
              reset()
              periodSet(6)
              pick(e.target.value)
            }}
          />
        )}
      </div>
      {failed ? (
        <p role="alert">
          Não foi possível carregar os pedidos.{' '}
          <button
            onClick={() => {
              fail(false)
              reload(revision + 1)
            }}
          >
            Tentar novamente
          </button>
        </p>
      ) : loaded !== key ? (
        <p role="status">Consultando pedidos…</p>
      ) : (
        <>
          <div className="metrics">
            {[
              {
                label: 'Faturamento bruto',
                value: money(total),
                note:
                  sales.length + (sales.length === 1 ? ' venda' : ' vendas'),
                Icon: Banknote,
                action: () => drill('vendas'),
              },
              {
                label: 'Pedidos',
                value: rows.length,
                note: 'Ver lista',
                Icon: Receipt,
                action: () => drill(),
              },
              {
                label: 'Ticket médio',
                value: money(total / (sales.length || 1)),
                note: 'Por venda',
                Icon: TrendingUp,
                action: () => drill('vendas'),
              },
              {
                label: shop ? 'Em andamento' : 'Lojistas',
                value: shop
                  ? rows.filter(
                      (o) => !completed(o) && o.status !== 'cancelado',
                    ).length
                  : new Set(rows.map((o) => o.tenant_id)).size,
                note: shop ? 'Ver pedidos' : 'Com pedidos',
                Icon: Store,
                action: () =>
                  shop
                    ? drill('abertos')
                    : document.getElementById('admin-shops')?.scrollIntoView(),
              },
            ].map(({ label, value, note, Icon, action }, i) => (
              <button
                key={label}
                onClick={action}
                className={'card metric ' + (!i ? 'hero' : '')}
              >
                <span className="flex">
                  <span className="icon">
                    <Icon size={18} />
                  </span>
                  {label}
                </span>
                <strong>{value}</strong>
                <small>{note} ›</small>
              </button>
            ))}
          </div>
          <small>
            Valor total dos pedidos finalizados e entregues, com frete e
            descontos, pela data de entrada. O caixa considera pagamentos.
          </small>
          {(date || term || status) && (
            <div className="flex">
              <b>
                {civilLabel(date)} {statuses[status] || status} {search}
              </b>
              <button onClick={reset}>Limpar filtros</button>
            </div>
          )}
          <div className="split">
            <section className="card">
              <h2>Faturamento {monthly ? 'mensal' : 'diário'}</h2>
              <div className="tabs">
                {['Por dia', 'Por mês'].map((v, i) => (
                  <button
                    key={v}
                    className={monthly === !!i ? 'on' : ''}
                    onClick={() => group(!!i)}
                  >
                    {v}
                  </button>
                ))}
              </div>
              {points.length ? (
                <div className="chart">
                  {points
                    .slice(0, 12)
                    .reverse()
                    .map(({ label, value }) => (
                      <button
                        className="bar"
                        title={money(value)}
                        key={label}
                        onClick={() => drill('vendas', label)}
                      >
                        <span>{money(value)}</span>
                        <i
                          style={{
                            height: Math.max(2, (value / max) * 68) + '%',
                          }}
                        />
                        <small>
                          {civilLabel(label).slice(0, monthly ? 7 : 5)}
                        </small>
                      </button>
                    ))}
                </div>
              ) : (
                <p>Sem pedidos no período</p>
              )}
              {points.length > 12 && (
                <small>Últimos 12 períodos com pedidos</small>
              )}
            </section>
            <section className="card">
              <h2>Pedidos por situação</h2>
              <div className="flex">
                <div
                  className="ring"
                  style={{
                    background: rows.length
                      ? 'conic-gradient(' + stops + ')'
                      : '#eff4ef',
                  }}
                >
                  <button onClick={() => drill()}>
                    {rows.length}
                    <br />
                    <small>pedidos</small>
                  </button>
                </div>
                <div className="legend">
                  {Object.entries(statuses).map(([s, t], i) => (
                    <button
                      className="between plain"
                      key={s}
                      onClick={() => drill(s)}
                    >
                      <span>
                        <i className="dot" style={{ background: colors[i] }} />
                        {t}
                      </span>
                      {counts[i]}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          </div>
          {mode !== 'home' && (
            <details className="card list">
              <summary style={{ cursor: 'pointer' }}>
                Períodos com pedidos · {points.length}
              </summary>
              {points.map(({ label, count, value }) => (
                <button
                  key={label}
                  className="item between"
                  onClick={() => drill('', label)}
                >
                  {civilLabel(label)} <span>{count} pedidos</span>
                  {money(value)} ›
                </button>
              ))}
            </details>
          )}
          <section className="card list" id="admin-orders">
            <div className="between">
              <h2>{rows.length} pedidos</h2>
              <button
                className="plain"
                disabled={!rows.length}
                onClick={() => {
                  try {
                    csv()
                  } catch {
                    notify('Erro ao exportar pedidos')
                  }
                }}
              >
                Baixar CSV
              </button>
            </div>
            <div className="flex">
              <input
                type="search"
                placeholder="Pedido, cliente ou item"
                aria-label="Buscar pedidos"
                value={search}
                onChange={(e) => {
                  find(e.target.value)
                  more(25)
                }}
              />
              <select
                aria-label="Situação"
                value={status}
                onChange={(e) => {
                  filter(e.target.value)
                  more(25)
                }}
              >
                <option value="">Todas as situações</option>
                <option value="abertos">Em andamento</option>
                <option value="vendas">Vendas concluídas</option>
                {Object.entries(statuses).map(([s, v]) => (
                  <option value={s} key={s}>
                    {v}
                  </option>
                ))}
              </select>
              <button
                onClick={() => {
                  reset()
                  periodSet(6)
                  group(true)
                }}
              >
                Histórico completo
              </button>
            </div>
            {(date || term || status) && (
              <button className="plain" onClick={reset}>
                Limpar filtros · {civilLabel(date)}
              </button>
            )}
            <div className="row head">
              {[
                'Pedido',
                'Lojista',
                'Cliente',
                'Entrada',
                'Situação',
                'Valor',
                '',
              ].map((t) => (
                <span key={t}>{t}</span>
              ))}
            </div>
            {rows.slice(0, limit).map((o) => (
              <button className="row" key={o.id} onClick={() => open(o.id)}>
                <b>#{code(o)}</b>
                <span>{name(o)}</span>
                <span>{o.cliente_nome || 'Não informado'}</span>
                <small>{formatBrasilia(o.data_criacao, 'datetime')}</small>
                {badge(o)}
                <b>{money(o.valor_total)}</b>
                <ChevronRight size={16} />
              </button>
            ))}
            {!rows.length && <p>Nenhum pedido encontrado.</p>}
            {rows.length > limit && (
              <button onClick={() => more(limit + 25)}>Mostrar mais</button>
            )}
          </section>
          {!shop && (
            <section className="card list" id="admin-shops">
              <h2>Vendas por lojista</h2>
              {groupOrders(rows, (o) => o.tenant_id)
                .sort((a, b) => gross(b[1]) - gross(a[1]))
                .map(([k, r]) => (
                  <button
                    className="item between"
                    key={k}
                    onClick={() => {
                      choose(k)
                      window.scrollTo(0, 0)
                    }}
                  >
                    {name(r[0])}
                    <span>{r.length} pedidos</span>
                    {money(gross(r))} ›
                  </button>
                ))}
            </section>
          )}
          {mode === 'reports' && !shop && (
            <section className="card list">
              <h2>Plataforma</h2>
              <p>
                {shops.length} lojistas ·{' '}
                {
                  shops.filter(
                    (s) =>
                      !from || dateKey.format(new Date(s.created_at)) >= from,
                  ).length
                }{' '}
                novos no período
              </p>
              <Link href="/painel-admin/faturamento">
                {overdue === null
                  ? 'Consultar cobranças'
                  : overdue +
                    ' inadimplentes hoje (' +
                    ((100 * overdue) / (shops.length || 1)).toFixed(1) +
                    '%)'}{' '}
                ›
              </Link>
            </section>
          )}
          {selected && (
            <ReceiptDialog
              id={id}
              shop={name(selected)}
              close={() => open('')}
            />
          )}
        </>
      )}
    </div>
  )
}
