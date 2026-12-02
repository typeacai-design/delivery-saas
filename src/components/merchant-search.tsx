'use client'

import { useEffect, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'

const paginas = [
  ['Visão geral', '/dashboard', 'painel dashboard resumo indicadores'],
  ['Pedidos', '/pedidos', 'histórico fluxo status kanban aceite automático som'],
  ['Novo pedido', '/pedidos/novo', 'criar venda balcão retirada'],
  ['Clientes', '/clientes', 'cadastro telefone whatsapp fidelidade pontos'],
  ['Cardápio', '/cardapio', 'produto categoria adicionais complementos sabores cardápio público'],
  ['Gestão', '/gestao', 'insumos estoque despesa entregadores motoboys'],
  ['Equipe', '/equipe', 'funcionários acesso gerente garçom cozinha motoboy'],
  ['Marketing', '/marketing', 'cupons fidelidade promoções sorteios embaixadores'],
  ['Relatórios', '/relatorios', 'vendas métricas desempenho'],
  ['Financeiro', '/financeiro', 'caixa receita pagamentos despesas faturamento'],
  ['Avaliações', '/avaliacoes', 'feedback nota comentários'],
  ['Configurações', '/configuracoes', 'ajustes loja empresa'],
  ['Horários', '/configuracoes?tab=horarios', 'funcionamento abertura fechamento'],
  ['Entregas', '/configuracoes?tab=entregas', 'frete taxa bairro endereço prazo'],
  ['Mesas', '/configuracoes?tab=mesas', 'mesa qr code comandas'],
  ['Meu perfil', '/configuracoes?tab=perfil', 'conta senha usuário'],
  ['Suporte', '/suporte', 'chamados ticket ajuda bug problema sugestão melhoria'],
] as const

type Registro = { tipo: string; id: string; titulo: string; detalhe: string | null }
const destinos: Record<string, string> = {
  Pedido: '/pedidos?pedido=', Cliente: '/clientes?cliente=', Produto: '/cardapio?produto=',
  Categoria: '/cardapio?tab=produtos', Complemento: '/cardapio?tab=complementos',
  Variante: '/cardapio?tab=produtos', Cupom: '/marketing?tab=cupons', Insumo: '/gestao',
  Mesa: '/configuracoes?tab=mesas', Bairro: '/configuracoes?tab=entregas',
  Despesa: '/financeiro', Chamado: '/suporte?chamado=',
}

function normalizar(texto: string) {
  return texto.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')
}

export default function MerchantSearch() {
  const [termo, setTermo] = useState('')
  const [aberta, setAberta] = useState(false)
  const [registros, setRegistros] = useState<Registro[]>([])
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const query = termo.trim()
  const atalhos = query ? paginas.filter(([titulo, , palavras]) => {
    const texto = normalizar(`${titulo} ${palavras}`)
    return normalizar(query).split(/\s+/).every(palavra => texto.includes(palavra))
  }).slice(0, 6) : []

  useEffect(() => {
    if (!aberta || !query) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/busca?q=${encodeURIComponent(query)}`, { signal: controller.signal })
        if (!res.ok) throw new Error()
        const data = await res.json()
        if (!controller.signal.aborted) setRegistros(data.resultados)
      } catch {
        if (!controller.signal.aborted) setErro(true)
      } finally {
        if (!controller.signal.aborted) setCarregando(false)
      }
    }, 250)
    return () => { clearTimeout(timer); controller.abort() }
  }, [aberta, query])

  useEffect(() => {
    if (!aberta) return
    const fecharFora = (event: PointerEvent) => {
      if (event.target instanceof Node && !ref.current?.contains(event.target)) setAberta(false)
    }
    document.addEventListener('pointerdown', fecharFora)
    return () => document.removeEventListener('pointerdown', fecharFora)
  }, [aberta])

  function atualizar(valor: string) {
    setTermo(valor)
    if (valor.trim() !== query) {
      setRegistros([])
      setErro(false)
      setCarregando(Boolean(valor.trim()))
    }
    setAberta(true)
  }

  return (
    <div ref={ref} role="search" className="min-w-0 flex-1 sm:max-w-72" onKeyDown={event => { if (event.key === 'Escape') setAberta(false) }}>
      <div className="relative">
        <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
        <input type="search" aria-label="Buscar no painel" aria-controls="busca-painel-resultados"
          value={termo} onChange={event => atualizar(event.target.value)} onFocus={() => setAberta(true)}
          placeholder="Buscar no painel" maxLength={100} className="wd-panel-search h-9 w-full rounded-xl border border-slate-200 bg-white pl-8 pr-6 text-sm [&::-webkit-search-cancel-button]:hidden" />
        {termo && <button type="button" aria-label="Limpar busca" className="absolute inset-y-0 right-1 px-1 text-slate-500" onClick={() => atualizar('')}><X size={14} /></button>}
      </div>
      {aberta && query && (
        <div id="busca-painel-resultados" className="absolute inset-x-0 top-full z-[60] mt-2 max-h-[55dvh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-2 text-slate-900 shadow-xl sm:left-auto sm:right-24 sm:w-96">
          <ul>
            {atalhos.map(([titulo, href]) => <li key={href}><a href={href} className="block rounded-lg px-3 py-2 text-sm hover:bg-slate-100 focus:bg-slate-100"><span className="block font-medium">{titulo}</span><span className="text-xs text-slate-600">Página ou funcionalidade</span></a></li>)}
            {registros.map(registro => {
              const destino = destinos[registro.tipo]
              if (!destino) return null
              const href = destino.endsWith('=') ? destino + encodeURIComponent(registro.id) : destino
              return <li key={registro.tipo + registro.id}><a href={href} className="block rounded-lg px-3 py-2 text-sm hover:bg-slate-100 focus:bg-slate-100"><span className="block font-medium">{registro.titulo}</span><span className="text-xs text-slate-600">{[registro.tipo, registro.detalhe].filter(Boolean).join(' · ')}</span></a></li>
            })}
          </ul>
          {carregando && <p role="status" className="p-2 text-sm">Buscando…</p>}
          {erro && <p role="status" className="p-2 text-sm">Não foi possível buscar os dados da loja.</p>}
          {!carregando && !erro && !atalhos.length && !registros.length && <p role="status" className="p-2 text-sm">Nenhum resultado encontrado.</p>}
        </div>
      )}
    </div>
  )
}
