'use client'

import { calcularDesconto } from '@/lib/desconto-pedido'
import NumericInput from '@/components/numeric-input'
import { brasiliaDay } from '@/lib/brasilia'
import { formatBrasilia } from '@/lib/brasilia'
import { chargedProductBase, savedItemTotal } from '@/lib/product-pricing'

import { useState, useEffect, useRef, useCallback } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Clock, Check, Truck, X, ChevronRight, Plus, MessageCircle, ChevronDown, ChevronUp, Printer, Tag, Pencil, Save, Trash2, Search, AlertTriangle, Percent, Copy, Star, Activity, History, ChefHat, Bell, Bike, MapPin, Home, Utensils, Volume2, VolumeX } from 'lucide-react'
import { Pedido, PedidoStatus } from '@/types'
import { formatCurrency, formatarCodigoPedido } from '@/lib/utils'
import { activeTenantId } from '@/lib/active-tenant-client'
import { gerarMensagemWhatsApp, formatarFormaPagamentoDisplay, normalizarFormaPagamento } from '@/lib/whatsapp/template'
import { useToast } from '@/components/toast'
import { flavorLabel, parseComplements, flavorCount } from '@/lib/flavor-pricing'
import { ProdutoModal } from '@/components/checkout-flow'
import { ProdutoModal as ProdutoManualModal } from './novo/page'
import { useMerchantMobile } from '@/lib/use-merchant-mobile'
import { useOrderSound } from '@/components/global-som-pedidos'
import MerchantDateRange from '@/components/merchant-date-range'
import MerchantOrderStages from '@/components/merchant-order-stages'
import MerchantOrderKanban from '@/components/merchant-order-kanban'
import { orderPeriodRange } from '@/lib/order-period'
import MerchantHistoryOrder from '@/components/merchant-history-order'
import MerchantOrderCard from '@/components/merchant-order-card'
import MerchantDisclosure from '@/components/merchant-disclosure'

// Componente de alerta de tempo
function TempoAlerta({ dataCriacao, tempoEstimadoMin }: { dataCriacao: string; tempoEstimadoMin?: number }) {
  const [minutosDecorridos, setMinutosDecorridos] = useState(0)

  useEffect(() => {
    const calcular = () => {
      const diff = (Date.now() - new Date(dataCriacao).getTime()) / 60000
      setMinutosDecorridos(Math.floor(diff))
    }
    calcular()
    const interval = setInterval(calcular, 30000) // Atualiza a cada 30s
    return () => clearInterval(interval)
  }, [dataCriacao])

  if (!tempoEstimadoMin) return null

  const percentual = (minutosDecorridos / tempoEstimadoMin) * 100

  if (percentual >= 100) {
    const atraso = minutosDecorridos - tempoEstimadoMin
    return (
      <div className="flex items-center gap-2 p-2 bg-red-100 border border-red-300 rounded-lg animate-pulse">
        <span className="text-xl">⏰</span>
        <div>
          <p className="text-red-700 font-bold text-sm">ATRASADO</p>
          <p className="text-red-600 text-xs">+{atraso} min de atraso</p>
        </div>
      </div>
    )
  }

  if (percentual >= 80) {
    const restantes = tempoEstimadoMin - minutosDecorridos
    return (
      <div className="flex items-center gap-2 p-2 bg-amber-100 border border-amber-300 rounded-lg">
        <AlertTriangle className="w-5 h-5 text-amber-600" />
        <div>
          <p className="text-amber-700 font-bold text-sm">ATENÇÃO</p>
          <p className="text-amber-600 text-xs">Faltam ~{restantes} min</p>
        </div>
      </div>
    )
  }

  const restantes = tempoEstimadoMin - minutosDecorridos
  return (
    <div className="flex items-center gap-2 p-2 bg-green-50 border border-green-200 rounded-lg">
      <Check className="w-4 h-4 text-green-600" />
      <span className="text-green-700 text-xs font-medium">⏱️ {restantes} min restantes</span>
    </div>
  )
}

const STATUS_CONFIG: Record<PedidoStatus, { label: string; color: string; bgColor: string; icon: typeof Clock }> = {
  novo: { label: 'Novo', color: 'text-orange-700', bgColor: 'bg-orange-100 border-orange-300', icon: Clock },
  preparando: { label: 'Preparando', color: 'text-yellow-700', bgColor: 'bg-yellow-100 border-yellow-300', icon: Clock },
  pronto: { label: 'Pronto', color: 'text-green-700', bgColor: 'bg-green-100 border-green-300', icon: Check },
  saiu: { label: 'Saiu', color: 'text-blue-700', bgColor: 'bg-blue-100 border-blue-300', icon: Truck },
  entregue: { label: 'Entregue', color: 'text-gray-700', bgColor: 'bg-gray-100 border-gray-300', icon: Check },
  cancelado: { label: 'Cancelado', color: 'text-red-700', bgColor: 'bg-red-100 border-red-300', icon: X },
}

const NEXT_STATUS: Record<PedidoStatus, PedidoStatus | null> = {
  novo: 'preparando',
  preparando: 'pronto',
  pronto: 'saiu',
  saiu: 'entregue',
  entregue: null,
  cancelado: null,
}

// Status que devem aparecer na barra de estatísticas (cancelado fica por último)
const STATUS_LISTA: PedidoStatus[] = ['novo', 'preparando', 'pronto', 'saiu', 'entregue', 'cancelado']

// Componente para editar UM item com autocomplete de produtos do banco
function ItemEditor({ item, idx, onChange, onRemove, tenantId }: {
  item: any
  idx: number
  onChange: (idx: number, novo: any) => void
  onRemove: (idx: number) => void
  tenantId: string
}) {
  const supabase = createClient()
  const [produtos, setProdutos] = useState<any[]>([])
  const [complementosDb, setComplementosDb] = useState<any[]>([])
  const [showProdutos, setShowProdutos] = useState(false)
  const [showComps, setShowComps] = useState(false)
  const [busca, setBusca] = useState('')
  const [saboresAtivo, setSaboresAtivo] = useState(false)
  const [listas, setListas] = useState<any[]>([])
  const [vinculos, setVinculos] = useState<any[]>([])
  const [produtoSabores, setProdutoSabores] = useState<any>(null)
  const [erroSabores, setErroSabores] = useState('')

  useEffect(() => {
    const carregar = async () => {
      const { data: prods } = await supabase.from('produtos').select('id, nome, preco, imagem_url, categoria_id, ativo, exibir_preco_a_partir_de, sabores_grupo_id, sabores_maximo').eq('tenant_id', tenantId).eq('ativo', true).order('nome')
      setProdutos(prods || [])
      const { data: comps } = await supabase.from('complementos').select('id, nome, preco, ativo, categoria_id').eq('tenant_id', tenantId).eq('ativo', true).order('nome')
      setComplementosDb(comps || [])
      const [{ data: grupos }, { data: links }, configResponse] = await Promise.all([
        supabase.from('categorias_complementos').select('*').eq('tenant_id', tenantId).eq('ativo', true),
        supabase.from('produto_complementos').select('produto_id, complemento_id').in('produto_id', (prods || []).map(p => p.id)),
        fetch('/api/configuracoes/sabores', { cache: 'no-store' }),
      ])
      setListas(grupos || []); setVinculos(links || [])
      if (configResponse.ok) setSaboresAtivo((await configResponse.json()).sabores_ativo === true)
    }
    carregar()
  }, [tenantId])

  const selecionarProduto = (prod: any) => {
    if (prod.sabores_grupo_id) {
      if (!saboresAtivo) { setErroSabores('Divisão em sabores indisponível para novas vendas nesta loja.'); return }
      setProdutoSabores(prod); setShowProdutos(false); setBusca(''); return
    }
    onChange(idx, { ...item, produto_id: prod.id, nome: prod.nome, valor_unitario: chargedProductBase(prod), complementos: [], variante_id: null, variante_nome: null, sabores_quantidade: undefined })
    setShowProdutos(false)
    setBusca('')
  }

  const toggleComplemento = (comp: any) => {
    const compsAtuais = parseComplements(item.complementos)
    const existe = compsAtuais.find((c: any) => c.id === comp.id)
    let novos: any[]
    if (existe) {
      novos = compsAtuais.filter((c: any) => c.id !== comp.id)
    } else {
      novos = [...compsAtuais, { id: comp.id, nome: comp.nome, valor: Number(comp.preco), quantidade: 1 }]
    }
    onChange(idx, { ...item, complementos: novos })
  }

  const alterarQtdComplemento = (compId: string, delta: number) => {
    const compsAtuais = parseComplements(item.complementos)
    const novos = compsAtuais.map((c: any) =>
      c.id === compId ? { ...c, quantidade: Math.max(1, (c.quantidade || 1) + delta) } : c
    )
    onChange(idx, { ...item, complementos: novos })
  }

  const produtosFiltrados = produtos.filter((p) =>
    (!p.sabores_grupo_id || saboresAtivo) && (!busca || p.nome.toLowerCase().includes(busca.toLowerCase()))
  )

  const compsAtuais = parseComplements(item.complementos)
  const temSabores = Boolean(flavorCount(compsAtuais))
  const produtoAtual = produtos.find(p => p.id === item.produto_id)
  const compsModal = produtoSabores ? complementosDb.filter(c => vinculos.some(v => v.produto_id === produtoSabores.id && v.complemento_id === c.id)) : []
  const listasModal = listas.map(l => ({ ...l, complementos: compsModal.filter(c => c.categoria_id === l.id) })).filter(l => l.complementos.length)
  const aplicarSabores = (novo: any) => {
    onChange(idx, { ...item, ...novo, id: item.id })
    setProdutoSabores(null); setErroSabores('')
  }

  return (
    <div className="wd-oe-item bg-gray-50 p-3 rounded-lg space-y-2">
      <div className="flex items-start gap-2">
        {/* BUSCA PRODUTO */}
        <div className="flex-1 relative">
          <div className="relative">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              className="form-input text-sm w-full pl-8"
              placeholder="Buscar produto..."
              value={item.nome || ''}
              onFocus={() => setShowProdutos(true)}
              onChange={(e) => {
                onChange(idx, { ...item, nome: e.target.value })
                setBusca(e.target.value)
                setShowProdutos(true)
              }}
            />
          </div>
          {showProdutos && (
            <div className="absolute z-20 left-0 right-0 mt-1 bg-white border rounded-lg shadow-lg max-h-60 overflow-y-auto">
              {produtosFiltrados.length === 0 ? (
                <p className="p-3 text-sm text-gray-500">Nenhum produto encontrado</p>
              ) : (
                produtosFiltrados.slice(0, 30).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => selecionarProduto(p)}
                    className="w-full text-left p-2 hover:bg-green-50 flex items-center gap-3 text-sm border-b last:border-b-0"
                  >
                    {p.imagem_url ? (
                      <img src={p.imagem_url} alt={p.nome} className="size-10 rounded-lg object-cover flex-shrink-0" />
                    ) : (
                      <div className="size-10 rounded-lg bg-gray-100 flex items-center justify-center text-lg flex-shrink-0">
                        🍽️
                      </div>
                    )}
                    <span className="flex-1">{p.nome}</span>
                    <span className="font-medium text-green-600">{formatCurrency(Number(p.preco))}</span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* QTD */}
        <label className="wd-oe-number"><span className="wd-oe-item-label">Quantidade</span>
        <input
          type="number"
          min={1}
          className="form-input text-sm w-16 text-center"
          value={item.quantidade || 1}
          onChange={(e) => onChange(idx, { ...item, quantidade: Number(e.target.value) || 1 })}
          title="Quantidade" aria-label="Quantidade"
        />
        </label>

        {/* VALOR */}
        <label className="wd-oe-number"><span className="wd-oe-item-label">Valor unitário (R$)</span>
        <NumericInput
          step="0.01"
          className="form-input text-sm w-24"
          value={item.valor_unitario || 0}
          disabled={temSabores}
          onValueChange={v => onChange(idx, { ...item, valor_unitario: v ?? 0 })}
          title="Valor unitário" aria-label="Valor unitário"
        />
        </label>

        {/* REMOVER */}
        <button
          type="button"
          onClick={() => onRemove(idx)}
          className="p-2 text-red-600 hover:bg-red-50 rounded"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {erroSabores && <p role="alert" className="text-xs text-red-700">{erroSabores}</p>}
      {temSabores && <div className="text-xs space-y-2">
        <p>Sabores e preços preservados conforme o pedido original. Alterar a composição utiliza os preços atuais.</p>
        <button type="button" className="text-blue-700 underline" disabled={!saboresAtivo || !produtoAtual?.sabores_grupo_id}
          onClick={() => setProdutoSabores(produtoAtual)}>Alterar sabores e adicionais</button>
        {(!saboresAtivo || !produtoAtual?.sabores_grupo_id) && <p>A composição está preservada; este produto não está disponível para uma nova seleção de sabores.</p>}
      </div>}
      {produtoSabores && <ProdutoModal isOpen onClose={() => setProdutoSabores(null)} produto={produtoSabores}
        variantes={[]} complementos={compsModal} listas={listasModal} saboresAtivo={saboresAtivo}
        paletaCor="#16a34a" onAddToCart={aplicarSabores} onReplaceItem={(_id, novo) => aplicarSabores(novo)}
        initialItem={item.produto_id === produtoSabores.id ? { ...item, id: item.id || 'editing', complementos: compsAtuais, sabores_quantidade: flavorCount(compsAtuais) } : undefined} />}
      {/* COMPLEMENTOS */}
      <div className="ml-2">
        <button
          type="button"
          disabled={temSabores}
          onClick={() => setShowComps(!showComps)}
          className="text-xs text-blue-600 hover:underline flex items-center gap-1"
        >
          {showComps ? '▲ Ocultar' : '▼ Adicionar'} complementos ({compsAtuais.length})
        </button>
        {showComps && !temSabores && (
          <div className="mt-1 p-2 bg-white border rounded-lg max-h-40 overflow-y-auto">
            {complementosDb.length === 0 ? (
              <p className="text-xs text-gray-500">Nenhum complemento cadastrado</p>
            ) : (
              complementosDb.map((c) => {
                const selecionado = compsAtuais.find((cc: any) => cc.id === c.id)
                return (
                  <div key={c.id} className="flex items-center justify-between py-1 text-xs">
                    <label className="flex items-center gap-2 cursor-pointer flex-1">
                      <input
                        type="checkbox"
                        checked={!!selecionado}
                        onChange={() => toggleComplemento(c)}
                        className="size-3"
                      />
                      <span>{c.nome}</span>
                    </label>
                    <span className="text-green-600 mr-2">+{formatCurrency(Number(c.preco))}</span>
                    {selecionado && (
                      <div className="flex items-center gap-1">
                        <button type="button" onClick={() => alterarQtdComplemento(c.id, -1)} className="px-1 bg-gray-200 rounded">-</button>
                        <span>{selecionado.quantidade}</span>
                        <button type="button" onClick={() => alterarQtdComplemento(c.id, 1)} className="px-1 bg-gray-200 rounded">+</button>
                      </div>
                    )}
                  </div>
                )
              })
            )}
          </div>
        )}
        {compsAtuais.length > 0 && (
          <div className="text-xs text-gray-500 mt-1">
            {compsAtuais.map((c: any) => (
              <span key={c.id} className="mr-2">{c.tipo === 'sabor' ? flavorLabel(c) : `${c.quantidade > 1 ? `${c.quantidade}x ` : ''}${c.nome}`}</span>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// Componente para mostrar os itens do pedido (carrega sob demanda)
function ItensPedido({ pedidoId, compacto = false }: { pedidoId: string; compacto?: boolean }) {
  const [itens, setItens] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [expandido, setExpandido] = useState(false)
  const supabase = createClient()

  useEffect(() => {
    let mounted = true
    const load = async () => {
      const { data } = await supabase
        .from('pedido_itens')
        .select('*')
        .eq('pedido_id', pedidoId)
      if (mounted) {
        setItens(data || [])
        setLoading(false)
      }
    }
    load()
    return () => { mounted = false }
  }, [pedidoId])

  if (loading) return <div className="p-3 text-xs text-gray-400">Carregando itens...</div>
  if (!itens.length) return null

  const LIMITE_VISIVEL = 3
  const mostrarTodos = expandido || !compacto || itens.length <= LIMITE_VISIVEL
  const itensVisiveis = mostrarTodos ? itens : itens.slice(0, LIMITE_VISIVEL)
  const temMais = compacto && itens.length > LIMITE_VISIVEL

  return (
    <div className="p-3 border-b border-gray-100">
      <p className="text-xs font-medium text-gray-500 mb-1">🛒 ITENS ({itens.length}):</p>
      <div className="space-y-1">
        {itensVisiveis.map((item) => {
          const comps = parseComplements(item.complementos)
          return (
            <div key={item.id} className="text-xs">
              <div className="flex justify-between gap-1">
                <span className="truncate"><strong>{item.quantidade}x {item.nome}</strong>{item.variante_nome ? ` (${item.variante_nome})` : ''}</span>
                <span className="font-medium whitespace-nowrap">{formatCurrency(savedItemTotal(item))}</span>
              </div>
              {comps.length > 0 && (
                <div className="ml-2 text-gray-600 text-xs font-medium">
                  {comps.map((c: any, i: number) => (
                    <div key={i} className="flex justify-between gap-4">
                      <span>{c.tipo === 'sabor' ? flavorLabel(c) : `${c.quantidade > 1 ? `${c.quantidade}x ` : ''}${c.nome}`}</span>
                      <span className="whitespace-nowrap">{formatCurrency(c.valor * (c.quantidade || 1))}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
      {temMais && (
        <button
          onClick={() => setExpandido(!expandido)}
          className="mt-1 text-xs text-blue-600 hover:underline"
        >
          {expandido ? '↑ Ver menos' : `↓ Ver mais ${itens.length - LIMITE_VISIVEL} itens`}
        </button>
      )}
    </div>
  )
}

export default function PedidosPage() {
  const mobile = useMerchantMobile()
  const [aceiteAutomatico, setAceiteAutomatico] = useState(false)
  const [salvandoAceite, setSalvandoAceite] = useState(false)
  useEffect(() => {
    fetch('/api/configuracoes/aceite-automatico', { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null).then(d => { if (d) setAceiteAutomatico(d.ativo === true) }).catch(() => {})
  }, [])
  const alternarAceiteAutomatico = async (ativo: boolean) => {
    setSalvandoAceite(true); setAceiteAutomatico(ativo)
    try {
      const r = await fetch('/api/configuracoes/aceite-automatico', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ativo }) })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) { setAceiteAutomatico(!ativo); toastError(d.error || 'Não foi possível salvar') }
    } catch { setAceiteAutomatico(!ativo); toastError('Sem conexão. Tente novamente.') }
    finally { setSalvandoAceite(false) }
  }
  const { somAtivado, alternarSom } = useOrderSound()
  const { error: toastError, success: toastSuccess, warning: toastWarning } = useToast()
  const [pedidos, setPedidos] = useState<Pedido[]>([])
  const [loading, setLoading] = useState(true)
  const [pedidosTab, setPedidosTab] = useState<'fluxo' | 'mesas' | 'historico'>('fluxo')
  const [sessoesMesa, setSessoesMesa] = useState<any[]>([])
  // ENTRA DIRETO NA SUBSEÇÃO "NOVO" + FILTRO "HOJE"
  const [selectedPedido, setSelectedPedido] = useState<Pedido | null>(null)
  const pedidoBusca = useSearchParams().get('buscarPedido')
  const [itensPedido, setItensPedido] = useState<any[]>([])
  const [motoboys, setMotoboys] = useState<any[]>([])
  const [novosPedidosCount, setNovosPedidosCount] = useState(0)
  const [detalhesExpandidos, setDetalhesExpandidos] = useState<Set<string>>(new Set())
  const [filtroStatus, setFiltroStatus] = useState<string>('novo') // Padrão: subseção "Novo"
  // FILTRO PADRÃO: HOJE (somente pedidos do dia atual) - usa data LOCAL de Brasília
  const [filtroPeriodo, setFiltroPeriodo] = useState<'hoje' | 'ontem' | 'todos'>('hoje')
  const getDataLocal = () => {
    const agora = new Date()
    return brasiliaDay(agora)
  }
  const [filtroDataDe, setFiltroDataDe] = useState<string>(getDataLocal()) // Hoje LOCAL
  const [filtroDataAte, setFiltroDataAte] = useState<string>(getDataLocal()) // Hoje LOCAL
  const [modalEditarAberto, setModalEditarAberto] = useState(false)
  const [pedidoEditando, setPedidoEditando] = useState<any>(null)
  const [itensEditando, setItensEditando] = useState<any[]>([])
  const [salvandoEdicao, setSalvandoEdicao] = useState(false)
  const [carregandoItensEdicao, setCarregandoItensEdicao] = useState(false)
  const orderEditorRef = useRef<HTMLDivElement>(null)
  const [tenantIdAtual, setTenantIdAtual] = useState<string>('')
  const [tenantSlugAtual, setTenantSlugAtual] = useState<string>('')
  const [tenantNomeAtual, setTenantNomeAtual] = useState<string>('Nossa Loja')
  const [modalCancelarAberto, setModalCancelarAberto] = useState(false)
  const [pedidoCancelando, setPedidoCancelando] = useState<any>(null)
  const [motivoSelecionado, setMotivoSelecionado] = useState('')
  const [motivoDetalhe, setMotivoDetalhe] = useState('')
  const [salvandoCancelamento, setSalvandoCancelamento] = useState(false)
  const supabase = createClient()

  useEffect(() => {
    let subscription: any = null

    const setupRealtime = async () => {
      // Verificar sessão primeiro
      const sessionRes = await fetch('/api/auth/session', { cache: 'no-store' })
      const sessionData = await sessionRes.json()

      const tenantId = await activeTenantId()
      if (!tenantId) {
        setLoading(false)
        return
      }
      setTenantIdAtual(tenantId)

      // Buscar slug do tenant para gerar o link do WhatsApp corretamente
      const { data: tenantData } = await supabase
        .from('tenants')
        .select('slug,nome')
        .eq('id', tenantId)
        .single()
      if (tenantData?.slug) {
        setTenantSlugAtual(tenantData.slug)
        setTenantNomeAtual(tenantData.nome || 'Nossa Loja')
      }

      // 1. Carrega pedidos iniciais via API do servidor (garante RLS correto)

      // Verificar autenticação do supabase client
      await supabase.auth.getSession()

      // Buscar via API do servidor (garante token correto)
      const apiRes = await fetch('/api/pedidos/list', { cache: 'no-store' })
      const apiData = await apiRes.json()

      if (!apiRes.ok || !apiData.ok) {
        console.error('Erro ao carregar pedidos:', apiData)
        setPedidos([])
        setLoading(false)
        return
      }

      const pedidosData: any[] = apiData.pedidos || []

      const countNovos = pedidosData.filter((p: any) => p.status === 'novo').length
      setNovosPedidosCount(countNovos)
      setPedidos(pedidosData)

      // Motoboys agora são pessoas da Equipe (login por celular).
      const equipeRes = await fetch('/api/equipe', { cache: 'no-store' }).catch(() => null)
      const equipeBody = equipeRes?.ok ? await equipeRes.json() : { equipe: [] }
      setMotoboys((equipeBody.equipe || []).filter((m: { role: string; ativo: boolean }) => m.role === 'motoboy' && m.ativo))
      setLoading(false)

      // 2. Inscreve para receber novos pedidos INSTANTANEAMENTE
      subscription = supabase
        .channel('pedidos-realtime')
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'pedidos',
          },
          (payload) => {
            const novoPedido = payload.new as Pedido
            // Filtrar apenas pedidos do tenant atual
            if (novoPedido.tenant_id !== tenantId) return
            // Filtrar pedidos apagados
            if (novoPedido.deleted_at) return
            setPedidos((prev) => {
              // Filtrar pedidos apagados
              const filtrados = prev.filter(p => !p.deleted_at)
              if (filtrados.some(p => p.id === novoPedido.id)) {
                return filtrados
              }
              const novosPedidos = [novoPedido, ...filtrados]
              const count = novosPedidos.filter((p) => p.status === 'novo').length
              setNovosPedidosCount(count)
              return novosPedidos
            })
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'pedidos',
          },
          (payload) => {
            const atualizado = payload.new as Pedido
            // Filtrar apenas pedidos do tenant atual
            if (atualizado.tenant_id !== tenantId) return
            setPedidos((prev) => {
              // Se foi apagado, remover da lista
              if (atualizado.deleted_at) {
                return prev.filter(p => p.id !== atualizado.id)
              }
              const novos = prev.map(p => p.id === atualizado.id ? atualizado : p)
              const count = novos.filter((p) => p.status === 'novo').length
              setNovosPedidosCount(count)
              return novos
            })
          }
        )
        .subscribe((status) => {
          if (status !== 'SUBSCRIBED') {
            console.warn('Realtime status:', status)
          }
        })
    }

    setupRealtime()

    return () => {
      if (subscription) {
        supabase.removeChannel(subscription)
      }
    }
  }, [])

  // Keep Hoje/Ontem correct across midnight and when returning to the page.
  useEffect(() => {
    if (filtroPeriodo === 'todos') return
    const sync = () => {
      const range = orderPeriodRange(filtroPeriodo)
      setFiltroDataDe(range.from); setFiltroDataAte(range.to)
    }
    sync()
    const timer = window.setInterval(sync, 60000)
    document.addEventListener('visibilitychange', sync)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', sync) }
  }, [filtroPeriodo])

  // Carrega pedidos do servidor
  const loadPedidos = useCallback(async () => {
    try {
      const apiRes = await fetch('/api/pedidos/list', { cache: 'no-store' })
      const apiData = await apiRes.json()

      if (!apiRes.ok || !apiData.ok) {
        console.error('Erro no loadPedidos:', apiData)
        return
      }

      const pedidosData: any[] = apiData.pedidos || []


      const countNovos = pedidosData.filter((p: any) => p.status === 'novo').length
      setNovosPedidosCount(countNovos)

      setPedidos(pedidosData)
    } catch (err) {
      console.error('Erro no loadPedidos:', err)
    } finally {
      setLoading(false)
    }
  }, [])

  const loadSessoesMesa = useCallback(async () => {
    try {
      const res = await fetch('/api/sessoes-mesa', { cache: 'no-store' })
      const data = await res.json()
      if (res.ok) setSessoesMesa(data.sessoes || [])
    } catch (e) {
      console.error('Erro ao carregar sessões de mesa:', e)
    }
  }, [])

  // Mantém a contagem de mesas abertas atualizada em TODAS as abas.
  // Carrega na montagem, sincroniza a cada 30s e ao retornar ao navegador.
  useEffect(() => {
    loadSessoesMesa()
    const refresh = () => {
      if (document.visibilityState === 'visible') {
        loadPedidos()
        loadSessoesMesa()
      }
    }
    const interval = window.setInterval(refresh, 30000)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [loadPedidos, loadSessoesMesa])

  // Ao selecionar Mesas, atualiza também os cards da comanda imediatamente.
  useEffect(() => {
    if (pedidosTab === 'mesas') loadSessoesMesa()
  }, [pedidosTab, loadSessoesMesa])

  const atribuirMotoboy = async (pedidoId: string, entregadorId: string) => {
    const res = await fetch(`/api/pedidos/${pedidoId}/entregador`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ entregador_id: entregadorId || null }) })
    const body = await res.json().catch(() => ({}))
    if (!res.ok) {
      toastError(body.error || 'Erro ao escolher o motoboy')
      return
    }
    setSelectedPedido((p: any) => p?.id === pedidoId ? { ...p, entregador_id: entregadorId || null } : p)
    loadPedidos()
  }

  const gerarConviteAvaliacao = async (pedidoId: string) => {
    try {
      const response = await fetch(`/api/pedidos/${encodeURIComponent(pedidoId)}/avaliacao-convite`, { method: 'POST' })
      const body = await response.json()
      if (!response.ok) {
        toastError(body.error || 'Nao foi possivel gerar o convite')
        return
      }
      const link = `${window.location.origin}/avaliar/${body.token}`
      await navigator.clipboard.writeText(link)
      const clienteNome = (pedidos.find((p: any) => p.id === pedidoId) as any)?.cliente_nome || 'Cliente'
      toastSuccess('Link copiado!', `Cliente: ${clienteNome} - Cole no WhatsApp do cliente`)
    } catch (err: any) {
      toastError('Erro ao gerar convite', err?.message)
    }
  }

  const updateStatus = async (pedido: Pedido, newStatus: PedidoStatus, motivo?: { tipo: string; descricao?: string }) => {
    try {
      const res = await fetch(`/api/pedidos/${pedido.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          pedido_id: pedido.id,
          status: newStatus,
          motivo_cancelamento: motivo?.tipo,
          motivo_cancelamento_detalhe: motivo?.descricao,
        })
      })
      const data = await res.json()

      if (!res.ok) {
        console.error('Erro ao atualizar status:', data.error)
        toastError('Erro ao atualizar status', data.error || 'Erro desconhecido')
      } else {
        window.dispatchEvent(new CustomEvent('wd:order-updated', { detail: { ...pedido, status: newStatus } }))
        loadPedidos()
      }
    } catch (err: any) {
      console.error('Erro completo ao atualizar status:', err)
      toastError('Erro ao atualizar status', err?.message || 'Erro desconhecido')
    }
  }

  // Toggle pago/nao pago via API
  const togglePago = async (pedido: any) => {
    const novoStatus = !Boolean(pedido.pago)
    try {
      const res = await fetch(`/api/pedidos/${pedido.id}/pago`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ pedido_id: pedido.id, pago: novoStatus })
      })
      const data = await res.json()
      if (!res.ok) {
        console.error('Erro ao marcar pago:', data.error)
        toastError('Erro ao marcar como pago', data.error || 'Erro desconhecido')
      } else {
        loadPedidos()
        toastSuccess(novoStatus ? 'Pedido marcado como pago' : 'Pagamento removido')
      }
    } catch (err) {
      console.error('Erro ao marcar pago:', err)
      toastError('Erro ao marcar como pago')
    }
  }

  // Modal de cancelamento
  const abrirModalCancelamento = (pedido: any) => {
    setPedidoCancelando(pedido)
    setMotivoSelecionado('')
    setMotivoDetalhe('')
    setModalCancelarAberto(true)
  }

  const confirmarCancelamento = async () => {
    if (!pedidoCancelando) return
    if (!motivoSelecionado) {
      toastWarning('Selecione um motivo para o cancelamento')
      return
    }
    if (motivoSelecionado === 'outro' && !motivoDetalhe.trim()) {
      toastWarning('Descreva o motivo do cancelamento')
      return
    }

    setSalvandoCancelamento(true)
    await updateStatus(pedidoCancelando, 'cancelado', {
      tipo: motivoSelecionado,
      descricao: motivoDetalhe.trim() || undefined
    })
    setSalvandoCancelamento(false)
    setModalCancelarAberto(false)
    setPedidoCancelando(null)
    setMotivoSelecionado('')
    setMotivoDetalhe('')
  }

  // Confirmar pedido via WPP (envia msg ao cliente)
  const confirmarPedidoWPP = async (pedido: any) => {
    const abaWhatsApp = window.open('about:blank', '_blank')
    try {
      // Buscar itens inline se não estiverem no cache (evita itens vazios)
      let itens = itensCache[pedido.id]
      if (!itens || itens.length === 0) {
        const { data: fetched } = await supabase.from('pedido_itens').select('*').eq('pedido_id', pedido.id)
        itens = fetched || []
      }

      // Mesmo formato do checkout público: Nome: R$ total.
      const { data: formasPg } = await supabase.from('formas_pagamento')
        .select('id,nome').eq('tenant_id', pedido.tenant_id)
      const forma = normalizarFormaPagamento(pedido.forma_pagamento)
      const formaNome = formasPg?.find(f => f.id === forma)?.nome ||
        ({ pix: 'Pix', dinheiro: 'Dinheiro', cartao_credito: 'Cartão de crédito', cartao_debito: 'Cartão de débito' } as Record<string, string>)[forma] || forma
      const pagamentosTexto = forma === '—' ? 'Não informado' : `${formaNome}: ${formatCurrency(Number(pedido.valor_total || 0))}`

      const mensagem = gerarMensagemWhatsApp({
        pedidoId: pedido.id,
        pedidoCodigo: pedido.codigo || null,
        tenantSlug: tenantSlugAtual || undefined,
        tenantNome: tenantNomeAtual || 'Nossa Loja',
        clienteNome: pedido.cliente_nome || '',
        clienteWhatsapp: pedido.cliente_whatsapp || '',
        itens: itens.map((it: any) => ({
          nome: it.nome,
          quantidade: it.quantidade,
          valor_unitario: Number(it.valor_unitario) || 0,
          variante_nome: it.variante_nome,
          complementos: parseComplements(it.complementos),
          observacao: it.observacao,
        })),
        subtotal: pedido.valor_subtotal || (pedido.valor_total - (pedido.taxa_entrega || 0)),
        taxaEntrega: pedido.taxa_entrega || 0,
        desconto: pedido.valor_desconto || 0,
        total: pedido.valor_total,
        formaPagamento: pagamentosTexto,
        trocoPara: Number(pedido.troco_para) || undefined,
        endereco: pedido.endereco_entrega || '',
        numero: pedido.numero_entrega || '',
        complemento: pedido.complemento_entrega,
        bairro: pedido.bairro_entrega || '',
        observacoes: pedido.observacoes || '',
        tipoEntrega: pedido.tipo_entrega || 'delivery',
        agendamentoPara: pedido.agendamento_para || undefined,
      })
      const fone = (pedido.cliente_whatsapp || '').replace(/\D/g, '')
      if (!fone) {
        abaWhatsApp?.close()
        toastWarning('Cliente sem WhatsApp cadastrado neste pedido.')
        return
      }
      const url = `https://wa.me/${fone.startsWith('55') ? fone : '55' + fone}?text=${encodeURIComponent(mensagem)}`
      if (abaWhatsApp) abaWhatsApp.location.href = url
      else window.location.href = url
    } catch (err: any) {
      abaWhatsApp?.close()
      console.error('Erro ao gerar mensagem WhatsApp:', err)
      toastError('Erro ao abrir WhatsApp', err?.message || 'falha desconhecida')
    }
  }

  // Impressão térmica: diálogo nativo direto, sem janela intermediária.
  const imprimirPedido = async (pedido: any) => {
    try {
      const { data: itens, error } = await supabase.from('pedido_itens')
        .select('*').eq('pedido_id', pedido.id)
      if (error) throw error
      const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, ch =>
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[ch])
      const moeda = (v: unknown) => formatCurrency(Number(v) || 0)
      const itensHtml = (itens || []).map((i: any) => {
        const comps = parseComplements(i.complementos)
        const cab = `<tr><td><b>${esc(i.quantidade)}x ${esc(i.nome)}${i.variante_nome ? ' (' + esc(i.variante_nome) + ')' : ''}</b></td><td class="valor"><b>${moeda(savedItemTotal(i))}</b></td></tr>`
        const adic = comps.map((c: any) => `<tr><td class="complemento">+ ${esc(c.tipo === 'sabor' ? flavorLabel(c) : (c.quantidade > 1 ? c.quantidade + 'x ' : '') + c.nome)}</td><td class="valor complemento">${moeda((c.valor || 0) * (c.quantidade || 1))}</td></tr>`).join('')
        const obs = i.observacao ? `<tr><td colspan="2"><b>OBS: ${esc(i.observacao)}</b></td></tr>` : ''
        return cab + adic + obs
      }).join('')
      const forma = normalizarFormaPagamento(pedido.forma_pagamento)
      const troco = Number(pedido.troco_para) || 0
      const dinheiro = forma.toLowerCase().includes('dinheiro')
      const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Pedido ${esc(pedido.codigo || pedido.id)}</title>
        <style>
          @page { size: auto; margin: 2mm; }
          html,body { margin:0; padding:0; background:#fff !important; color:#000 !important; }
          body { font-family:Arial,Helvetica,sans-serif; font-size:13px; line-height:1.35; font-weight:600; overflow-wrap:anywhere; }
          *,*::before,*::after { color:#000 !important; opacity:1 !important; text-shadow:none !important; box-shadow:none !important; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
          h1 { text-align:center; font-size:19px; margin:0 0 8px; font-weight:900; border-bottom:2px solid #000; }
          h2 { font-size:14px; margin:10px 0 5px; font-weight:900; border-bottom:2px solid #000; }
          p { margin:4px 0; }
          table { width:100%; border-collapse:collapse; table-layout:fixed; }
          td { padding:5px 2px; vertical-align:top; font-size:13px; border-bottom:1px solid #000; font-weight:700; }
          td.valor { text-align:right; width:32%; overflow-wrap:normal; }
          td.complemento { font-size:13px; font-weight:700; }
          .total { font-size:19px; font-weight:900; border-top:3px solid #000; padding-top:6px; }
          strong,b { font-weight:900; }
        </style></head><body>
        <h1>PEDIDO ${esc(pedido.codigo || pedido.id)}</h1>
        <h2>CLIENTE</h2><p>${esc(pedido.cliente_nome || 'Cliente')}</p><p>${esc(pedido.cliente_whatsapp || '')}</p>
        <h2>${pedido.tipo_entrega === 'retirada' ? 'RETIRADA' : pedido.tipo_entrega === 'mesa' ? 'MESA' : 'ENTREGA'}</h2>
        ${pedido.tipo_entrega === 'retirada' ? '<p>Retirada no balcão</p>' : pedido.tipo_entrega === 'mesa' ? `<p>Mesa ${esc(pedido.mesa_numero || '')}</p>` : `<p>${esc(pedido.endereco_entrega || '')}, ${esc(pedido.numero_entrega || '')}</p><p>${esc(pedido.bairro_entrega || '')} ${esc(pedido.complemento_entrega || '')}</p>`}
        <h2>ITENS DO PEDIDO</h2><table>${itensHtml}</table>
        <p>Subtotal: ${moeda(pedido.valor_subtotal)}</p>
        ${Number(pedido.valor_desconto)>0 ? `<p>Desconto: -${moeda(pedido.valor_desconto)}</p>` : ''}
        ${Number(pedido.taxa_entrega)>0 ? `<p>Entrega: ${moeda(pedido.taxa_entrega)}</p>` : ''}
        <p class="total">TOTAL: ${moeda(pedido.valor_total)}</p>
        <h2>PAGAMENTO</h2><p>${esc(formatarFormaPagamentoDisplay(pedido.forma_pagamento))}</p>
        ${dinheiro && troco>0 ? `<p><b>TROCO PARA: ${moeda(troco)}</b></p><p>DEVOLVER: ${moeda(Math.max(0,troco-Number(pedido.valor_total||0)))}</p>` : ''}
        ${pedido.observacoes ? `<h2>OBSERVAÇÕES</h2><p><b>${esc(pedido.observacoes)}</b></p>` : ''}
        </body></html>`
      const iframe = document.createElement('iframe')
      iframe.setAttribute('aria-hidden', 'true')
      iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden'
      document.body.appendChild(iframe)
      const doc = iframe.contentDocument
      if (!doc) throw new Error('Não foi possível preparar a impressão')
      let printed = false
      const imprimir = () => {
        if (printed) return
        printed = true
        iframe.contentWindow?.focus()
        iframe.contentWindow?.print()
        window.setTimeout(() => iframe.remove(), 60000)
      }
      iframe.onload = imprimir
      doc.open()
      doc.write(html)
      doc.close()
      window.setTimeout(imprimir, 700)
    } catch (err: any) {
      console.error('Erro ao imprimir pedido:', err)
      toastError('Erro ao imprimir', err?.message || 'falha desconhecida')
    }
  }

  // Dar desconto
  const [showDescontoModal, setShowDescontoModal] = useState(false)
  const [pedidoDesconto, setPedidoDesconto] = useState<any>(null)
  const [valorDesconto, setValorDesconto] = useState('')
  const [tipoDesconto, setTipoDesconto] = useState<'valor' | 'percentual'>('valor')

  const abrirModalDesconto = (pedido: any) => {
    setPedidoDesconto(pedido)
    setValorDesconto(String(pedido.valor_desconto || 0))
    setTipoDesconto('valor')
    setShowDescontoModal(true)
  }
  const previa = calcularDesconto(pedidoDesconto ?? { valor_total: 0 }, valorDesconto, tipoDesconto)
  const aplicarDesconto = async () => {
    if (!pedidoDesconto || !previa.valido) return

    try {
      const res = await fetch(`/api/pedidos/${pedidoDesconto.id}/desconto`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          valor_desconto: previa.desconto,
          valor_total: previa.novoTotal
        })
      })
      const data = await res.json()
      if (!res.ok) {
        toastError(data.error || 'Erro ao aplicar desconto')
      } else {
        setShowDescontoModal(false)
        loadPedidos()
        toastSuccess('Desconto aplicado')
        // Atualizar o pedido selecionado se o modal de detalhes estiver aberto
        if (selectedPedido && selectedPedido.id === pedidoDesconto.id) {
          const pedidoAtualizado = { ...selectedPedido, valor_desconto: data.valor_desconto, valor_total: data.valor_total }
          setSelectedPedido(pedidoAtualizado)
        }
      }
    } catch (err) {
      toastError('Erro ao aplicar desconto')
    }
  }

  // Apagar pedido cancelado
  const apagarPedido = async (pedido: any) => {
    if (!confirm(`Apagar o pedido ${pedido.codigo || '#' + pedido.id.slice(0,8)}?\n\nEsta ação não pode ser desfeita.\nO registro será mantido apenas para auditoria do admin.`)) return

    try {
      const res = await fetch(`/api/pedidos/${pedido.id}/apagar`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' }
      })
      const data = await res.json()
      if (!res.ok) {
        toastError(data.error || 'Erro ao apagar pedido')
      } else {
        loadPedidos()
        toastSuccess('Pedido apagado')
      }
    } catch (err) {
      toastError('Erro ao apagar pedido')
    }
  }

  // Editar pedido - abre modal real
  const abrirModalEditar = (pedido: any) => {
    setCarregandoItensEdicao(true)
    setItensEditando([])
    setPedidoEditando(pedido)
    setModalEditarAberto(true)
  }

  const salvarEdicao = async () => {
    if (!pedidoEditando || carregandoItensEdicao || salvandoEdicao) return
    setSalvandoEdicao(true)
    try {
      const body = {
        cliente_id: pedidoEditando.cliente_id,
        cliente_nome: pedidoEditando.cliente_nome,
        cliente_whatsapp: pedidoEditando.cliente_whatsapp,
        endereco_entrega: pedidoEditando.endereco_entrega,
        numero_entrega: pedidoEditando.numero_entrega,
        complemento_entrega: pedidoEditando.complemento_entrega,
        bairro_entrega: pedidoEditando.bairro_entrega,
        observacoes: pedidoEditando.observacoes,
        taxa_entrega: Number(pedidoEditando.taxa_entrega) || 0,
        valor_desconto: Number(pedidoEditando.valor_desconto) || 0,
        itens: itensEditando,
      }
      const r = await fetch(`/api/pedidos/${pedidoEditando.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!r.ok) {
        const err = await r.json()
        throw new Error(err.error || 'Erro ao salvar')
      }
      toastSuccess('Pedido atualizado!')
      setModalEditarAberto(false)
      setPedidoEditando(null)
      setItensEditando([])
      loadPedidos()
    } catch (e: any) {
      toastError(e.message || 'Erro ao salvar')
    } finally {
      setSalvandoEdicao(false)
    }
  }

  // Cache de itens por pedido (carrega sob demanda)
  // Catálogo visual compartilhado pelo editor de pedidos desktop e mobile.
  const [catalogoEdicao, setCatalogoEdicao] = useState<any[]>([])
  const [buscaCatalogoEdicao, setBuscaCatalogoEdicao] = useState('')
  useEffect(() => {
    if (!modalEditarAberto || !tenantIdAtual) return
    let cancelled = false
    supabase.from('produtos').select('id,nome,preco,imagem_url,ativo,sabores_grupo_id,exibir_preco_a_partir_de').eq('tenant_id', tenantIdAtual).eq('ativo', true).order('nome').then(({ data, error }) => {
      if (!cancelled) {
        if (error) toastError('Não foi possível carregar o catálogo de produtos.')
        setCatalogoEdicao(data || [])
      }
    })
    return () => { cancelled = true }
  }, [modalEditarAberto, tenantIdAtual])
  const adicionarProdutoEdicao = (produto: any) => {
    abrirProdutoEdicao(produto)
  }

  const [produtoConfigurando, setProdutoConfigurando] = useState<any>(null)
  const [indiceConfigurando, setIndiceConfigurando] = useState<number | null>(null)
  const [listasPorProdutoEdicao, setListasPorProdutoEdicao] = useState<Record<string, any[]>>({})
  const [clientesEdicao, setClientesEdicao] = useState<any[]>([])
  const [buscaClienteEdicao, setBuscaClienteEdicao] = useState('')
  const [novoClienteEdicao, setNovoClienteEdicao] = useState(false)
  const [novoClienteNome, setNovoClienteNome] = useState('')
  const [novoClienteTelefone, setNovoClienteTelefone] = useState('')
  useEffect(() => {
    if (!modalEditarAberto || !tenantIdAtual || !catalogoEdicao.length) return
    let cancelled = false
    const carregar = async () => {
      const ids = catalogoEdicao.map(p => p.id)
      const [clientes, grupos, comps, links] = await Promise.all([
        supabase.from('clientes').select('*').eq('tenant_id',tenantIdAtual).eq('ativo',true).order('nome'),
        supabase.from('categorias_complementos').select('*').eq('tenant_id',tenantIdAtual).eq('ativo',true).order('ordem'),
        supabase.from('complementos').select('*').eq('tenant_id',tenantIdAtual).eq('ativo',true).order('ordem'),
        supabase.from('produto_complementos').select('produto_id,complemento_id').in('produto_id',ids),
      ])
      if(cancelled)return
      setClientesEdicao(clientes.data||[])
      const mapped:Record<string,any[]> = {}
      for(const produto of catalogoEdicao){
        const vinculados=(comps.data||[]).filter(comp=>(links.data||[]).some(link=>link.produto_id===produto.id && link.complemento_id===comp.id))
        const gruposProduto=(grupos.data||[]).map(grupo=>({...grupo,complementos:vinculados.filter(comp=>comp.categoria_id===grupo.id)})).filter(grupo=>grupo.complementos.length)
        const avulsos=vinculados.filter(comp=>!comp.categoria_id)
        if(avulsos.length)gruposProduto.push({id:'avulsos',nome:'Adicionais',qtd_minima:0,qtd_maxima:99,max_um_de_cada:false,complementos:avulsos})
        mapped[produto.id]=gruposProduto
      }
      setListasPorProdutoEdicao(mapped)
    }
    void carregar()
    return()=>{cancelled=true}
  },[modalEditarAberto,tenantIdAtual,catalogoEdicao])
  const abrirProdutoEdicao = (produto:any, indice:number|null=null) => {
    setProdutoConfigurando(produto)
    setIndiceConfigurando(indice)
  }
  const aplicarProdutoEdicao = (item:any) => {
    if(indiceConfigurando===null)setItensEditando(ant=>[...ant,{...item,id:undefined}])
    else setItensEditando(ant=>ant.map((antigo,i)=>i===indiceConfigurando?{...item,id:antigo.id}:antigo))
    setProdutoConfigurando(null)
    setIndiceConfigurando(null)
  }
  const selecionarClienteEdicao = (cliente:any) => {
    setPedidoEditando((p:any)=>({...p,cliente_id:cliente.id,cliente_nome:cliente.nome,cliente_whatsapp:cliente.telefone||'',endereco_entrega:cliente.endereco||'',numero_entrega:cliente.numero||'',bairro_entrega:cliente.bairro||'',complemento_entrega:cliente.complemento||''}))
    setBuscaClienteEdicao('')
  }
  const cadastrarClienteEdicao = async () => {
    if(!novoClienteNome.trim()||!novoClienteTelefone.replace(/\\D/g,''))return toastError('Informe nome e telefone.')
    const {data,error}=await supabase.from('clientes').insert({tenant_id:tenantIdAtual,nome:novoClienteNome.trim(),telefone:novoClienteTelefone.replace(/\\D/g,''),ativo:true}).select().single()
    if(error||!data)return toastError(error?.message||'Erro ao cadastrar cliente')
    setClientesEdicao(ant=>[...ant,data]);selecionarClienteEdicao(data);setNovoClienteEdicao(false);setNovoClienteNome('');setNovoClienteTelefone('')
  }

  const [itensCache, setItensCache] = useState<Record<string, any[]>>({})
  useEffect(() => {
    let cancelled = false
    const carregarItensCache = async () => {
      try {
        const batches = Array.from({ length: Math.ceil(pedidos.length / 50) }, (_, index) => pedidos.slice(index * 50, (index + 1) * 50))
        const groups = await Promise.all(batches.map(async batch => {
          const rows: any[] = []
          for (let offset = 0; ; offset += 1000) {
            const { data, error } = await supabase.from('pedido_itens').select('*').in('pedido_id', batch.map(p => p.id)).order('id').range(offset, offset + 999)
            if (error) throw error
            rows.push(...(data || []))
            if (!data || data.length < 1000) return rows
          }
        }))
        if (cancelled) return
        const cache: Record<string, any[]> = Object.fromEntries(pedidos.map(p => [p.id, []]))
        for (const row of groups.flat()) cache[row.pedido_id]?.push(row)
        setItensCache(cache)
      } catch { if (!cancelled) toastError('Não foi possível carregar os itens dos pedidos.') }
    }
    void carregarItensCache()
    return () => { cancelled = true }
  }, [pedidos])

  const [mesasInfo, setMesasInfo] = useState<any[]>([])

  useEffect(() => {
    const carregarMesas = async () => {
      const tid = await activeTenantId()
      if (!tid) return
      const { data } = await supabase.from('mesas').select('*').eq('tenant_id', tid).eq('ativa', true).order('numero')
      setMesasInfo(data || [])
    }
    carregarMesas()
  }, [])

  // Fetch once per open/order, never on field edits or background refreshes.
  useEffect(() => {
    if (!modalEditarAberto || !pedidoEditando?.id) return
    let cancelled = false
    setCarregandoItensEdicao(true)
    supabase.from('pedido_itens').select('*').eq('pedido_id', pedidoEditando.id).then(({ data, error }) => {
      if (cancelled) return
      if (error) { toastError('Não foi possível carregar os itens. Feche e tente novamente.'); return }
      setItensEditando(data || [])
      setCarregandoItensEdicao(false)
    })
    return () => { cancelled = true }
  }, [modalEditarAberto, pedidoEditando?.id])

  useEffect(() => {
    if (!modalEditarAberto) return
    const previousFocus = document.activeElement as HTMLElement | null
    const scrollY = window.scrollY, previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const panel = orderEditorRef.current
    panel?.querySelector<HTMLElement>('button, input')?.focus({ preventScroll: true })
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !panel) return
      const nodes = Array.from(panel.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, a[href]')).filter(node => node.getClientRects().length)
      const first = nodes[0], last = nodes[nodes.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = previousOverflow; document.removeEventListener('keydown', onKey); window.scrollTo(0, scrollY); previousFocus?.focus({ preventScroll: true }) }
  }, [modalEditarAberto])

  const loadDetalhesPedido = async (pedido: Pedido, signal?: AbortSignal) => {
    setSelectedPedido(pedido)
    const query = supabase.from('pedido_itens').select('*').eq('pedido_id', pedido.id)
    const { data } = await (signal ? query.abortSignal(signal) : query)
    if (!signal?.aborted) setItensPedido(data || [])
  }

  useEffect(() => {
    if (!pedidoBusca) return
    const controle = new AbortController()
    async function abrirPedido() {
      try {
        const response = await fetch('/api/pedidos/list?id=' + encodeURIComponent(pedidoBusca!), {
          cache: 'no-store', signal: controle.signal,
        })
        const dados = await response.json()
        if (!controle.signal.aborted && response.ok && dados.pedidos?.[0]) {
          setItensPedido([])
          await loadDetalhesPedido(dados.pedidos[0], controle.signal)
        } else if (!controle.signal.aborted) {
          toastError('Pedido indisponível.')
        }
      } catch {
        if (!controle.signal.aborted) toastError('Não foi possível abrir o pedido.')
      }
    }
    void abrirPedido()
    return () => controle.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedidoBusca])

  const toggleDetalhes = (pedidoId: string) => {
    setDetalhesExpandidos(prev => {
      const next = new Set(prev)
      if (next.has(pedidoId)) {
        next.delete(pedidoId)
      } else {
        next.add(pedidoId)
      }
      return next
    })
  }

  const formatDate = (date: string) => {
    return formatBrasilia(date,'datetime',{
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  const formatDateFull = (date: string) => {
    return formatBrasilia(date,'datetime',{
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  if (loading) {
    return <div className="text-center py-8">Carregando...</div>
  }

  return (
    <div className="wd-orders-page px-3 md:px-0">
      <div className="mb-3 md:mb-4">
        <div className="wd-orders-heading flex items-start justify-between gap-3 mb-3">
          <div className="flex-1 min-w-0">
            <h1 className="text-3xl font-semibold tracking-tight mb-1 flex items-center gap-2 flex-wrap" style={{ color: 'var(--ink)' }}>
              <span>Pedidos</span>
              {novosPedidosCount > 0 && (
                <span className="ml-3 inline-flex items-center gap-1.5 px-3 py-1 bg-orange-500 text-white text-base font-medium rounded-full animate-pulse">
                  🔔 {novosPedidosCount} novo{novosPedidosCount > 1 ? 's' : ''}
                </span>
              )}
            </h1>
          </div>
          <div className="flex items-center gap-2 md:gap-3 shrink-0">
            <div className="wd-desktop-orders-controls flex items-center gap-3">
            {pedidosTab === 'fluxo' && !mobile && (
              <label className="wd-auto-accept" title="Novos pedidos entram direto em Preparando">
                <input type="checkbox" checked={aceiteAutomatico} disabled={salvandoAceite} onChange={e => alternarAceiteAutomatico(e.target.checked)} />
                Aceitar automático
              </label>
            )}
            {/* Botão Som só aparece no desktop (no mobile some pra economizar espaço) */}
            <button
              type="button"
              onClick={alternarSom}
              aria-label={somAtivado ? 'Silenciar alerta de pedidos' : 'Ativar alerta de pedidos'}
              aria-pressed={!somAtivado}
              className="hidden md:flex p-2.5 rounded-xl items-center justify-center border"
              style={{
                background: somAtivado ? '#F0FDF4' : '#F3F4F6',
                borderColor: somAtivado ? '#86EFAC' : '#D1D5DB',
                color: somAtivado ? '#15803D' : '#6B7280',
              }}
              title={somAtivado ? 'Som ativado - clique para silenciar' : 'Som desativado - clique para ativar'}
            >
              {somAtivado ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
            </button>
            </div>
            <Link
              href="/pedidos/novo"
              className="btn-primary flex items-center gap-2"
              style={{ background: '#16A34A' }}
            >
              <Plus className="w-4 h-4" />
              Novo Pedido
            </Link>
          </div>
        </div>

        {/* TABS - inline no desktop, grid no mobile */}
        <div className="wd-orders-tabs grid grid-cols-3 md:flex md:w-fit md:mx-auto md:gap-1 gap-1 bg-white rounded-2xl border p-1 mb-3">
          <button
            onClick={() => { setPedidosTab('fluxo'); setFiltroStatus('') }}
            className={`px-2 md:px-4 py-2.5 md:py-2 rounded-xl text-sm font-medium transition flex items-center justify-center gap-1.5 md:gap-2 ${
              pedidosTab === 'fluxo'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-gray-600 hover:bg-gray-50'
            }`}
          >
            <Activity size={14} />
            <span>Fluxo</span>
            {novosPedidosCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-5 h-5 px-1 text-[10px] font-bold bg-orange-500 text-white rounded-full">
                {novosPedidosCount}
              </span>
            )}
          </button>
          <button
            onClick={() => { setPedidosTab('historico'); setFiltroStatus('') }}
            className={`px-2 md:px-4 py-2.5 md:py-2 rounded-xl text-sm font-medium transition flex items-center justify-center gap-1.5 md:gap-2 ${
              pedidosTab === 'historico'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-gray-600 hover:bg-gray-50'
            }`}
          >
            <History size={14} />
            <span>Histórico</span>
          </button>
          <button
            onClick={() => { setPedidosTab('mesas'); setFiltroStatus('') }}
            className={`px-2 md:px-4 py-2.5 md:py-2 rounded-xl text-sm font-medium transition flex items-center justify-center gap-1.5 md:gap-2 ${
              pedidosTab === 'mesas'
                ? 'bg-amber-500 text-white shadow-sm'
                : 'text-gray-600 hover:bg-gray-50'
            }`}
          >
            <Utensils size={14} />
            <span>Mesas</span>
            {sessoesMesa.filter((s) => s.status === 'aberta').length > 0 && (
              <span className="inline-flex items-center justify-center min-w-5 h-5 px-1 text-[10px] font-bold bg-amber-500 text-white rounded-full">
                {sessoesMesa.filter((s) => s.status === 'aberta').length}
              </span>
            )}
          </button>
        </div>

        </div>

      {mobile && pedidosTab === 'historico' ? (
        <MerchantDateRange from={filtroDataDe} to={filtroDataAte} onApply={({ from, to }) => {
          setFiltroDataDe(from)
          setFiltroDataAte(to)
          setFiltroPeriodo('todos')
        }} />
      ) : (
      <div className="flex items-center justify-center gap-3 mb-3 md:mb-4 bg-white md:bg-transparent p-3 md:p-0 rounded-xl md:rounded-none border md:border-0 shadow-sm md:shadow-none flex-wrap">
        {pedidosTab === 'historico' && (
          <MerchantDateRange from={filtroDataDe} to={filtroDataAte} onApply={({ from, to }) => {
            setFiltroDataDe(from)
            setFiltroDataAte(to)
            setFiltroPeriodo('todos')
          }} />
        )}
        <div className="flex items-center gap-2">
          {pedidosTab === 'fluxo' ? (
            <>
              {/* ABA FLUXO: só "Hoje" e "Ontem" */}
              <button
                onClick={() => {
                  const range = orderPeriodRange('hoje')
                  setFiltroDataDe(range.from)
                  setFiltroDataAte(range.to)
                  setFiltroPeriodo('hoje')
                }}
                className={`px-2 py-1 text-xs rounded transition-colors ${filtroPeriodo === 'hoje' ? 'bg-green-600 text-white' : 'bg-green-100 hover:bg-green-200 text-green-700'}`}
              >
                Hoje
              </button>
              <button
                onClick={() => {
                  const range = orderPeriodRange('ontem')
                  setFiltroDataDe(range.from)
                  setFiltroDataAte(range.to)
                  setFiltroPeriodo('ontem')
                }}
                className={`px-2 py-1 text-xs rounded transition-colors ${filtroPeriodo === 'ontem' ? 'bg-blue-600 text-white' : 'bg-gray-100 hover:bg-gray-200 text-gray-700'}`}
              >
                Ontem
              </button>
            </>
          ) : (
            <>
              {/* ABA HISTÓRICO: só "Todos" */}
              <button
                onClick={() => {
                  setFiltroDataDe('')
                  setFiltroDataAte('')
                  setFiltroPeriodo('todos')
                }}
                className={`px-2 py-1 text-xs rounded transition-colors ${filtroPeriodo === 'todos' && !filtroDataDe && !filtroDataAte ? 'bg-gray-700 text-white' : 'bg-gray-100 hover:bg-gray-200 text-gray-700'}`}
              >
                Todos
              </button>
            </>
          )}
        </div>
      </div>

      )}

      {pedidosTab !== 'mesas' && <MerchantOrderStages
        selected={filtroStatus}
        onSelect={setFiltroStatus}
        stages={(pedidosTab === 'fluxo'
          ? [{ id: '', label: 'Todos' }, ...(['novo', 'preparando', 'pronto', 'saiu', 'entregue'] as const).map(id => ({ id, label: STATUS_CONFIG[id].label }))]
          : [{ id: '', label: 'Todos' }, { id: 'concluidos', label: 'Entregue' }, { id: 'cancelado', label: 'Cancelado' }]
        ).map(stage => ({ ...stage, count: pedidos.filter(p => {
          if (pedidosTab === 'fluxo' && ((p as any).tipo_pedido === 'consolidado')) return false
          if (stage.id === 'concluidos' && p.status !== 'entregue') return false
          if (stage.id && stage.id !== 'concluidos' && p.status !== stage.id) return false
          if (pedidosTab === 'historico' && !stage.id && p.status === 'cancelado') return false
          const date = new Date(p.data_criacao)
          if (Number.isNaN(date.getTime())) return true
          const local = brasiliaDay(date)
          return (!filtroDataDe || local >= filtroDataDe) && (!filtroDataAte || local <= filtroDataAte)
        }).length }))}
      />}

      {/* Stats Bar - BOTOES POR ABA */}
      <div className="wd-order-stats-desktop flex flex-wrap items-center justify-start gap-2 mb-3 md:mb-4">
        {pedidosTab === 'fluxo' && mobile && (() => {
          // Usa o mesmo filtro aplicado ao grid (status + período) para que os
          // contadores batam com o que está exibido.
          const dataLocalISO = (dateStr: string) => {
            const d = new Date(dateStr)
            if (Number.isNaN(d.getTime())) return ''
            return brasiliaDay(d)
          }
          // Pedidos válidos para o Fluxo (exclui mesas/consolidados), respeitando o período
          const fluxoBase = pedidos.filter(
            (p) => (p as any).tipo_pedido !== 'consolidado'
          )
          const fluxoPorData = (filtroDataDe || filtroDataAte)
            ? fluxoBase.filter((p) => {
                const dp = dataLocalISO(p.data_criacao)
                if (!dp) return true
                const deOk = !filtroDataDe || dp >= filtroDataDe
                const ateOk = !filtroDataAte || dp <= filtroDataAte
                return deOk && ateOk
              })
            : fluxoBase
          const countPor = (st: string) => fluxoPorData.filter((p) => p.status === st).length
          return (
            <>
            {/* Novo */}
            {(() => {
              const count = countPor('novo')
              const isActive = filtroStatus === 'novo'
              return (
                <button
                  key="novo"
                  onClick={() => setFiltroStatus(isActive ? '' : 'novo')}
                  className={`px-2.5 py-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-all border whitespace-nowrap ${isActive ? 'bg-purple-100 text-purple-700 shadow-md border-purple-300' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Novo</span>
                  <span className={`px-1.5 py-0.5 rounded text-xs font-bold ${isActive ? 'bg-white/30' : 'bg-gray-100'}`}>{count}</span>
                </button>
              )
            })()}
            {/* Preparando */}
            {(() => {
              const count = countPor('preparando')
              const isActive = filtroStatus === 'preparando'
              return (
                <button
                  key="preparando"
                  onClick={() => setFiltroStatus(isActive ? '' : 'preparando')}
                  className={`px-2.5 py-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-all border whitespace-nowrap ${isActive ? 'bg-blue-100 text-blue-700 shadow-md border-blue-300' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
                >
                  <ChefHat className="w-3.5 h-3.5" />
                  <span>Preparando</span>
                  <span className={`px-1.5 py-0.5 rounded text-xs font-bold ${isActive ? 'bg-white/30' : 'bg-gray-100'}`}>{count}</span>
                </button>
              )
            })()}
            {/* Pronto */}
            {(() => {
              const count = countPor('pronto')
              const isActive = filtroStatus === 'pronto'
              return (
                <button
                  key="pronto"
                  onClick={() => setFiltroStatus(isActive ? '' : 'pronto')}
                  className={`px-2.5 py-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-all border whitespace-nowrap ${isActive ? 'bg-amber-100 text-amber-700 shadow-md border-amber-300' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span>Pronto</span>
                  <span className={`px-1.5 py-0.5 rounded text-xs font-bold ${isActive ? 'bg-white/30' : 'bg-gray-100'}`}>{count}</span>
                </button>
              )
            })()}
            {/* Saiu */}
            {(() => {
              const count = countPor('saiu')
              const isActive = filtroStatus === 'saiu'
              return (
                <button
                  key="saiu"
                  onClick={() => setFiltroStatus(isActive ? '' : 'saiu')}
                  className={`px-2.5 py-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-all border whitespace-nowrap ${isActive ? 'bg-indigo-100 text-indigo-700 shadow-md border-indigo-300' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
                >
                  <Bike className="w-3.5 h-3.5" />
                  <span>Saiu</span>
                  <span className={`px-1.5 py-0.5 rounded text-xs font-bold ${isActive ? 'bg-white/30' : 'bg-gray-100'}`}>{count}</span>
                </button>
              )
            })()}
            {/* Entregue */}
            {(() => {
              const count = countPor('entregue')
              const isActive = filtroStatus === 'entregue'
              return (
                <button
                  key="entregue"
                  onClick={() => setFiltroStatus(isActive ? '' : 'entregue')}
                  className={`px-2.5 py-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-all border whitespace-nowrap ${isActive ? 'bg-green-100 text-green-700 shadow-md border-green-300' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Entregue</span>
                  <span className={`px-1.5 py-0.5 rounded text-xs font-bold ${isActive ? 'bg-white/30' : 'bg-gray-100'}`}>{count}</span>
                </button>
              )
            })()}
            </>
          )
        })()}

        {pedidosTab === 'historico' && (
          <>
            {/* Concluídos */}
            {(() => {
              const count = pedidos.filter((p) => p.status === 'entregue').length
              const isActive = filtroStatus === 'concluidos'
              return (
                <button
                  key="concluidos"
                  onClick={() => setFiltroStatus(isActive ? '' : 'concluidos')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all border ${isActive ? 'bg-gray-100 text-gray-700 shadow-md border-gray-400' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
                >
                  <Check className="w-3 h-3" />
                  <span>Concluídos</span>
                  <span className={`px-1.5 py-0.5 rounded text-xs font-bold ${isActive ? 'bg-white/30' : 'bg-gray-100'}`}>{count}</span>
                </button>
              )
            })()}
            {/* Cancelados */}
            {(() => {
              const count = pedidos.filter((p) => p.status === 'cancelado').length
              const isActive = filtroStatus === 'cancelado'
              return (
                <button
                  key="cancelado"
                  onClick={() => setFiltroStatus(isActive ? '' : 'cancelado')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all border ${isActive ? 'bg-red-100 text-red-700 shadow-md border-red-300' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
                >
                  <X className="w-3 h-3" />
                  <span>Cancelados</span>
                  <span className={`px-1.5 py-0.5 rounded text-xs font-bold ${isActive ? 'bg-white/30' : 'bg-gray-100'}`}>{count}</span>
                </button>
              )
            })()}
          </>
        )}
      </div>

      {/* Pedidos filtrados ou todos */}
      {(() => {
        let pedidosFiltrados = pedidos

        // Filtro por tab e status
        if (pedidosTab === 'fluxo') {
          // Fluxo: pedidos de mesa aparecem para a cozinha; apenas consolidados são ocultados
          pedidosFiltrados = pedidos.filter((p) => (p as any).tipo_pedido !== 'consolidado')
          if (filtroStatus) {
            pedidosFiltrados = pedidosFiltrados.filter(p => p.status === filtroStatus)
          }
        } else if (pedidosTab === 'mesas') {
          // Mesas: vazio aqui (renderiza MesaCard mais abaixo)
          pedidosFiltrados = []
        } else {
          // Historico: sem filtro = todos não cancelados
          if (!filtroStatus) {
            pedidosFiltrados = pedidos.filter(p => p.status !== 'cancelado')
          } else if (filtroStatus === 'concluidos') {
            pedidosFiltrados = pedidos.filter(p => p.status === 'entregue')
          } else if (filtroStatus === 'cancelado') {
            pedidosFiltrados = pedidos.filter(p => p.status === 'cancelado')
          } else {
            pedidosFiltrados = pedidos.filter(p => p.status === filtroStatus)
          }
        }

        // Filtro de data: aplica-se a TODAS as subseções do Fluxo e do Histórico
        // Compara usando a data local (YYYY-MM-DD) para evitar problemas de fuso horário
        const dataLocalISO = (dateStr: string) => {
          const d = new Date(dateStr)
          if (Number.isNaN(d.getTime())) return ''
          return brasiliaDay(d)
        }
        const pedidosPorData = (filtroDataDe || filtroDataAte)
          ? pedidosFiltrados.filter(p => {
              const dataPedido = dataLocalISO(p.data_criacao)
              if (!dataPedido) return true
              const deOk = !filtroDataDe || dataPedido >= filtroDataDe
              const ateOk = !filtroDataAte || dataPedido <= filtroDataAte
              return deOk && ateOk
            })
          : pedidosFiltrados

        const renderPedidoCard = (pedido: Pedido) => {
            const config = STATUS_CONFIG[pedido.status]
            const StatusIcon = config.icon
            const nextStatus = (pedido as any).tipo_pedido === 'mesa' && pedido.status === 'pronto' ? 'entregue' : NEXT_STATUS[pedido.status]
            const isNovo = pedido.status === 'novo'
            const isCancelado = pedido.status === 'cancelado'
            const isEntregue = pedido.status === 'entregue'

            const itensDoCard = itensCache[pedido.id] || []
            const totalItens = itensDoCard.reduce((acc: number, i: any) => acc + (Number(i.quantidade) || 1), 0)

            return (
              <div key={pedido.id} className="wd-order-pair">
                {mobile && pedidosTab === 'historico' ? <MerchantHistoryOrder pedido={pedido} statusLabel={config.label}>
                <MerchantOrderCard pedido={pedido} items={itensCache[pedido.id]} statusLabel={config.label}
                  nextLabel={nextStatus ? STATUS_CONFIG[nextStatus].label : undefined}
                  onAdvance={() => { if (nextStatus) updateStatus(pedido, nextStatus) }}
                  onEdit={() => abrirModalEditar(pedido)} onPaid={() => { if ((pedido as any).tipo_pedido !== 'mesa') togglePago(pedido) }}
                  onWhatsApp={() => confirmarPedidoWPP(pedido)} onPrint={() => imprimirPedido(pedido)}
                  onDiscount={() => abrirModalDesconto(pedido)} onCancel={() => abrirModalCancelamento(pedido)}
                  onDelete={() => apagarPedido(pedido)} onDetails={() => loadDetalhesPedido(pedido)}
                  onReview={() => gerarConviteAvaliacao(pedido.id)}>
                  {pedido.status !== 'entregue' && pedido.status !== 'cancelado' && <TempoAlerta dataCriacao={pedido.data_criacao} tempoEstimadoMin={(pedido as any).tempo_estimado_min} />}
                </MerchantOrderCard>
                </MerchantHistoryOrder> : <>
                <MerchantOrderCard pedido={pedido} items={itensCache[pedido.id]} statusLabel={config.label}
                  nextLabel={nextStatus ? STATUS_CONFIG[nextStatus].label : undefined}
                  onAdvance={() => { if (nextStatus) updateStatus(pedido, nextStatus) }}
                  onEdit={() => abrirModalEditar(pedido)} onPaid={() => { if ((pedido as any).tipo_pedido !== 'mesa') togglePago(pedido) }}
                  onWhatsApp={() => confirmarPedidoWPP(pedido)} onPrint={() => imprimirPedido(pedido)}
                  onDiscount={() => abrirModalDesconto(pedido)} onCancel={() => abrirModalCancelamento(pedido)}
                  onDelete={() => apagarPedido(pedido)} onDetails={() => loadDetalhesPedido(pedido)}
                  onReview={() => gerarConviteAvaliacao(pedido.id)}>
                  {pedido.status !== 'entregue' && pedido.status !== 'cancelado' && <TempoAlerta dataCriacao={pedido.data_criacao} tempoEstimadoMin={(pedido as any).tempo_estimado_min} />}
                </MerchantOrderCard>
                </>}
              <div
                className={`wd-order-desktop-card order-card-redesign bg-white rounded-[18px] border overflow-hidden flex flex-col transition-all shadow-sm ${
                  isNovo ? 'ring-2 ring-orange-300' : ''
                }`}
                style={{ borderColor: '#E4E8EE' }}
              >
                {/* HEADER */}
                <div className="px-4 py-4 border-b" style={{ borderColor: '#E4E8EE' }}>
                  <div className="flex items-start justify-between gap-2 mb-2 flex-wrap">
                    <h2 className="text-[22px] font-medium tracking-tight min-w-0" style={{ color: '#172033' }}>
                      Pedido {formatarCodigoPedido(pedido.id, pedido.data_criacao, (pedido as any).codigo)}
                    </h2>
                    {(pedido as any).tipo_pedido === 'mesa' && <span className="inline-flex items-center shrink-0 whitespace-nowrap rounded-full bg-amber-100 text-amber-900 px-2 py-1 text-xs font-semibold">Mesa {(pedido as any).mesa_numero || '—'}</span>}
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium"
                        style={{
                          background: isCancelado ? '#FFF1F1' : isEntregue ? '#EEFAF3' : '#FFF7E8',
                          color: isCancelado ? '#D92D35' : isEntregue ? '#00A240' : '#B55C00',
                        }}
                      >
                        <StatusIcon size={12} />
                        {config.label}
                      </span>
                      {pedido.status === 'entregue' && (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); gerarConviteAvaliacao(pedido.id) }}
                          className="flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full transition"
                          style={{ background: '#FEF9C3', color: '#92400E', border: '1px solid #FDE68A' }}
                          title="Copiar link de avaliação"
                        >
                          <Star size={10} />
                          Avaliação
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-xs" style={{ color: '#697386' }}>
                    <Clock size={12} />
                    <span>{formatDate(pedido.data_criacao)}</span>
                  </div>
                </div>

                {/* CLIENTE + ENDEREÇO */}
                <div className="mx-3 mt-3 p-4 rounded-[18px]" style={{ background: '#F8FAFC' }}>
                  <div className="flex items-center gap-2.5 mb-3">
                    <div
                      className="size-10 rounded-full grid place-items-center font-medium text-sm shrink-0"
                      style={{ background: '#EEFAF3', color: '#00A240' }}
                    >
                      {((pedido as any).cliente_nome || 'C').split(' ').map((n: string) => n[0]).slice(0, 2).join('').toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-[15px]" style={{ color: '#172033' }}>
                        {(pedido as any).cliente_nome || 'Cliente'}
                      </p>
                      {(pedido as any).cliente_whatsapp && (
                        <p className="text-xs mt-0.5" style={{ color: '#697386' }}>
                          {(pedido as any).cliente_whatsapp}
                        </p>
                      )}
                    </div>
                  </div>
                  {((pedido as any).tipo_entrega !== 'retirada') && (pedido as any).endereco_entrega && (
                    <div className="pt-3 space-y-1.5" style={{ borderTop: '1px solid #E4E8EE' }}>
                      <p className="flex items-start gap-2 text-[13px] leading-snug" style={{ color: '#172033' }}>
                        <MapPin size={12} className="mt-0.5 shrink-0" style={{ color: '#697386' }} />
                        <span>
                          {(pedido as any).endereco_entrega}
                          {(pedido as any).numero_entrega ? `, ${(pedido as any).numero_entrega}` : ''}
                          {(pedido as any).bairro_entrega ? ` — ${(pedido as any).bairro_entrega}` : ''}
                        </span>
                      </p>
                      {(pedido as any).complemento_entrega && (
                        <p className="flex items-start gap-2 text-[13px] leading-snug" style={{ color: '#697386' }}>
                          <Home size={12} className="mt-0.5 shrink-0" />
                          <span>Complemento: {(pedido as any).complemento_entrega}</span>
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* ITENS DO PEDIDO */}
                <div className="mx-3 mt-2 p-4 rounded-[18px]" style={{ background: '#F8FAFC' }}>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-medium text-sm" style={{ color: '#172033' }}>Itens do pedido</h3>
                    <span className="text-xs" style={{ color: '#697386' }}>{totalItens} {totalItens === 1 ? 'item' : 'itens'}</span>
                  </div>
                  {itensDoCard.length === 0 ? (
                    <p className="text-xs" style={{ color: '#697386' }}>Carregando...</p>
                  ) : (
                    <div className="space-y-3">
                      {itensDoCard.map((item: any) => {
                        const comps = parseComplements(item.complementos)
                        return (
                          <div key={item.id}>
                            <div className="flex justify-between gap-3 text-[14px] font-medium" style={{ color: '#172033' }}>
                              <span className="truncate">{item.quantidade}× {item.nome}</span>
                              <span className="whitespace-nowrap">{formatCurrency(savedItemTotal(item))}</span>
                            </div>
                            {comps.length > 0 && (
                              <div className="mt-2 pl-2.5 border-l-2 space-y-1.5" style={{ borderColor: '#E4E8EE' }}>
                                {comps.map((c: any, i: number) => (
                                  <div key={i} className="flex justify-between gap-3 text-xs" style={{ color: '#697386' }}>
                                    <span className="truncate">
                                      {c.tipo === 'sabor' ? flavorLabel(c) : `${c.quantidade > 1 ? `${c.quantidade}x ` : ''}${c.nome}`}
                                    </span>
                                    <span className="whitespace-nowrap">{formatCurrency((c.valor || 0) * (c.quantidade || 1))}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {/* ENTREGA / TAXA */}
                  {((pedido as any).tipo_entrega === 'retirada') ? (
                    <div
                      className="mt-3 px-3 py-2.5 rounded-xl flex items-center justify-between text-[13px] font-medium"
                      style={{ background: '#F1F5F9', color: '#475569' }}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Home size={12} /> Retirada no balcão
                      </span>
                      <span>Sem taxa</span>
                    </div>
                  ) : (
                    (pedido as any).taxa_entrega > 0 && (
                      <div
                        className="mt-3 px-3 py-2.5 rounded-xl flex items-center justify-between text-[13px] font-medium"
                        style={{ background: '#FEF3C7', color: '#92400E' }}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Bike size={12} /> Entrega (taxa)
                        </span>
                        <span>+ {formatCurrency((pedido as any).taxa_entrega)}</span>
                      </div>
                    )
                  )}

                  {/* DESCONTO */}
                  {(pedido as any).valor_desconto > 0 && (
                    <div
                      className="mt-4 px-3 py-2.5 rounded-xl flex items-center justify-between text-[13px] font-medium"
                      style={{ background: '#EEFAF3', color: '#00A240' }}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Percent size={12} /> Desconto concedido
                      </span>
                      <span>− {formatCurrency((pedido as any).valor_desconto)}</span>
                    </div>
                  )}
                </div>

                {/* OBS */}
                {(pedido as any).observacoes && (
                  <div className="mx-3 mt-2 p-3 rounded-xl text-xs" style={{ background: '#FFF7E8', color: '#B55C00' }}>
                    📝 {(pedido as any).observacoes}
                  </div>
                )}

                {/* TEMPO ALERTA */}
                {pedido.status !== 'entregue' && pedido.status !== 'cancelado' && (
                  <div className="mx-3 mt-2">
                    <TempoAlerta
                      dataCriacao={pedido.data_criacao}
                      tempoEstimadoMin={(pedido as any).tempo_estimado_min}
                    />
                  </div>
                )}

                {/* PAGAMENTO + AÇÕES */}
                <div className="mt-2 mx-3 mb-3 p-4 rounded-[18px]" style={{ background: '#F8FAFC' }}>
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <p className="text-xs" style={{ color: '#697386' }}>Forma de pagamento</p>
                      <p className="text-[14px] font-medium capitalize" style={{ color: '#172033' }}>
                        {(pedido as any).tipo_pedido === 'mesa' ? 'Pagamento ao fechar a mesa' : formatarFormaPagamentoDisplay((pedido as any).forma_pagamento)}
                      </p>
                      {normalizarFormaPagamento((pedido as any).forma_pagamento).toLowerCase().includes('dinheiro') && Number((pedido as any).troco_para) > 0 && (
                        <p className="text-sm font-bold" style={{ color: '#172033' }}>Troco para: {formatCurrency(Number((pedido as any).troco_para))}</p>
                      )}
                    </div>
                    <div className="text-right">
                      <p className="text-xs" style={{ color: '#697386' }}>Total do pedido</p>
                      <p className="text-[21px] font-medium" style={{ color: '#00A240' }}>
                        {formatCurrency(pedido.valor_total)}
                      </p>
                    </div>
                  </div>

                  {/* LINHA 1: Avançar status (quando aplicável) */}
                  {nextStatus && (
                    <button
                      onClick={() => updateStatus(pedido, nextStatus)}
                      className="w-full min-h-[48px] md:min-h-[43px] mb-2 flex items-center justify-center gap-2 rounded-xl text-base md:text-[12px] font-medium transition-all active:scale-[0.98]"
                      style={{ background: '#16A34A', color: '#FFFFFF' }}
                      title={`Avançar para ${STATUS_CONFIG[nextStatus].label}`}
                    >
                      <ChevronRight size={16} />
                      AVANÇAR PARA {STATUS_CONFIG[nextStatus].label.toUpperCase()}
                    </button>
                  )}

                  {/* LINHA 2: Grid 2x3 ações */}
                  <div className="grid grid-cols-2 gap-2 mt-3">
                    {/* Pagamento de mesa é feito exclusivamente no fechamento da comanda */}
                    {(pedido as any).tipo_pedido !== 'mesa' && <button
                      onClick={() => togglePago(pedido)}
                      className="min-h-[43px] flex items-center justify-center gap-1.5 rounded-xl text-xs font-medium transition"
                      style={{
                        background: (pedido as any).pago ? '#00A240' : '#FFFFFF',
                        color: (pedido as any).pago ? '#FFFFFF' : '#172033',
                        border: (pedido as any).pago ? 'none' : '1px solid #E4E8EE',
                      }}
                      title={(pedido as any).pago ? 'Pago - clique para desmarcar' : 'Marcar como pago'}
                    >
                      <Check size={14} /> {(pedido as any).pago ? 'Pago' : 'Marcar pago'}
                    </button>}

                    {/* Editar */}
                    <button
                      onClick={() => abrirModalEditar(pedido)}
                      className="min-h-[43px] flex items-center justify-center gap-1.5 rounded-xl text-xs font-medium transition"
                      style={{ background: '#FFFFFF', color: '#172033', border: '1px solid #E4E8EE' }}
                      title="Editar pedido"
                    >
                      <Pencil size={14} /> Editar
                    </button>

                    {/* WhatsApp apenas para Delivery e Retirada */}
                    {(pedido as any).tipo_pedido !== 'mesa' && (pedido as any).tipo_pedido !== 'consolidado' && (
                      <button
                        onClick={() => confirmarPedidoWPP(pedido)}
                        className="min-h-[43px] flex items-center justify-center gap-1.5 rounded-xl text-xs font-medium transition"
                        style={{ background: '#EEFAF3', color: '#00A240' }}
                        title="Confirmar pedido (WhatsApp)"
                      >
                        <MessageCircle size={14} /> WhatsApp
                      </button>
                    )}

                    {/* Imprimir */}
                    <button
                      onClick={() => imprimirPedido(pedido)}
                      className="min-h-[43px] flex items-center justify-center gap-1.5 rounded-xl text-xs font-medium transition"
                      style={{ background: '#FFFFFF', color: '#172033', border: '1px solid #E4E8EE' }}
                      title="Imprimir pedido"
                    >
                      <Printer size={14} /> Imprimir
                    </button>

                    {/* Desconto */}
                    <button
                      onClick={() => abrirModalDesconto(pedido)}
                      className="min-h-[43px] flex items-center justify-center gap-1.5 rounded-xl text-xs font-medium transition"
                      style={{ background: '#FFF7E8', color: '#B55C00' }}
                      title="Dar desconto"
                    >
                      <Percent size={14} /> Desconto
                    </button>

                    {/* Cancelar ou Apagar */}
                    {pedido.status === 'cancelado' ? (
                      <button
                        onClick={() => apagarPedido(pedido)}
                        className="min-h-[43px] flex items-center justify-center gap-1.5 rounded-xl text-xs font-medium transition"
                        style={{ background: '#FFF1F1', color: '#D92D35' }}
                        title="Apagar pedido (somente cancelados)"
                      >
                        <Trash2 size={14} /> Apagar
                      </button>
                    ) : (
                      <button
                        onClick={() => abrirModalCancelamento(pedido)}
                        className="min-h-[43px] flex items-center justify-center gap-1.5 rounded-xl text-xs font-medium transition"
                        style={{ background: '#FFF1F1', color: '#D92D35' }}
                        title="Cancelar pedido"
                      >
                        <X size={14} /> Cancelar
                      </button>
                    )}
                  </div>
                </div>
              </div>
              </div>
            )
        }

        // Desktop Fluxo: kanban with every stage side by side (status filter does not apply here).
        const kanbanFluxo = !mobile && pedidosTab === 'fluxo'
        const pedidosKanban = kanbanFluxo ? pedidos.filter(p => {
          if ((p as Pedido & { tipo_pedido?: string }).tipo_pedido === 'consolidado' || p.status === 'cancelado') return false
          const dataPedido = dataLocalISO(p.data_criacao)
          if (!dataPedido) return true
          return (!filtroDataDe || dataPedido >= filtroDataDe) && (!filtroDataAte || dataPedido <= filtroDataAte)
        }) : []
        const colunasKanban = (['novo', 'preparando', 'pronto', 'saiu', 'entregue'] as const)
          .filter(id => id !== 'novo' || !aceiteAutomatico || pedidosKanban.some(p => p.status === 'novo'))
          .map(id => ({ id, label: STATUS_CONFIG[id].label }))

        return (
          <>
      {kanbanFluxo ? (
        loading ? <div className="text-center py-8 text-gray-500">Carregando pedidos...</div> : (
          <MerchantOrderKanban
            columns={colunasKanban}
            orders={pedidosKanban}
            renderCard={renderPedidoCard}
            nextStatusOf={pedido => (pedido as Pedido & { tipo_pedido?: string }).tipo_pedido === 'mesa' && pedido.status === 'pronto' ? 'entregue' : NEXT_STATUS[pedido.status]}
            onMove={(pedido, status) => updateStatus(pedido, status as PedidoStatus)}
          />
        )
      ) : (
      /* Lista de Pedidos em GRID 3 COLUNAS - key forca re-render quando filtro muda */
      <div key={`grid-${filtroPeriodo}-${filtroDataDe}-${filtroDataAte}-${pedidosTab}`} className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {loading ? (
          <div className="col-span-full text-center py-8 text-gray-500">Carregando pedidos...</div>
        ) : pedidosPorData.length === 0 ? (
          <div className="col-span-full text-center py-12">
            <div className="text-gray-400 mb-2">📦 Nenhum pedido encontrado</div>
            <div className="text-xs text-gray-400">
              {pedidos.length === 0 ? 'Os pedidos aparecem automaticamente quando chegarem.' : 'Tente outro filtro ou período.'}
            </div>
          </div>
        ) : (
          pedidosPorData.map(renderPedidoCard)
        )}
      </div>
      )}
          </>
        )
      })()}

      {/* GRID DE MESAS — aparece quando aba 'mesas' selecionada */}
      {pedidosTab === 'mesas' && (
        <MesasGrid
          sessoes={sessoesMesa}
          onRefresh={loadSessoesMesa}
          toastError={toastError}
          toastSuccess={toastSuccess}
        />
      )}

      {/* Modal de Detalhes Completos */}
      {selectedPedido && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl w-full max-w-lg max-h-[80vh] overflow-auto">
            <div className="p-6 border-b">
              <div className="flex justify-between items-start">
                <div>
                  <h2 className="text-xl font-bold">Pedido {formatarCodigoPedido(selectedPedido.id, selectedPedido.data_criacao, (selectedPedido as any).codigo)}</h2>
                  {(selectedPedido as any).lancado_em ? <p className="text-gray-500">Data do pedido · {brasiliaDay(new Date(selectedPedido.data_criacao)).split('-').reverse().join('/')}<br/>Lançado em {new Date((selectedPedido as any).lancado_em).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})}</p> : <p className="text-gray-500">{formatDateFull(selectedPedido.data_criacao)}</p>}
                </div>
                <button onClick={() => {
                  setSelectedPedido(null)
                  if (pedidoBusca) window.history.replaceState(null, '', '/pedidos')
                }} className="text-gray-400 hover:text-gray-600">
                  <X className="w-6 h-6" />
                </button>
              </div>
              <span className={`inline-block mt-2 px-3 py-1 rounded-full text-sm ${STATUS_CONFIG[selectedPedido.status].bgColor} ${STATUS_CONFIG[selectedPedido.status].color}`}>
                {STATUS_CONFIG[selectedPedido.status].label}
              </span>

              {/* Motivo do cancelamento - aparece quando o pedido está cancelado */}
              {selectedPedido.status === 'cancelado' && (
                <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-lg">
                  <p className="text-xs font-semibold text-red-700 mb-1">⚠️ Motivo do cancelamento:</p>
                  <p className="text-sm text-red-900">
                    {(selectedPedido as any).motivo_cancelamento
                      ? (selectedPedido as any).motivo_cancelamento.replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase())
                      : 'Não informado'}
                  </p>
                  {(selectedPedido as any).motivo_cancelamento_detalhe && (
                    <p className="text-sm text-red-800 italic mt-2 border-l-2 border-red-300 pl-2">
                      "{(selectedPedido as any).motivo_cancelamento_detalhe}"
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="p-6 space-y-6">
              {/* Cliente */}
              <div>
                <h3 className="font-medium mb-2">👤 Cliente</h3>
                <p className="text-gray-900 font-medium">{(selectedPedido as any).cliente_nome || 'Não identificado'}</p>
                {(selectedPedido as any).cliente_whatsapp && (
                  <p className="text-gray-600">📱 {(selectedPedido as any).cliente_whatsapp}</p>
                )}
              </div>

              {/* Itens */}
              <div>
                <h3 className="font-medium mb-3">📋 Itens do Pedido</h3>
                <div className="space-y-2">
                  {itensPedido.map((item) => (
                    <div key={item.id} className="flex justify-between text-sm">
                      <span>
                        {item.quantidade}x {item.nome}
                        {item.variante_nome && <span className="text-gray-500"> ({item.variante_nome})</span>}
                        {item.complementos && item.complementos.length > 0 && (
                          <span className="text-gray-500"> + {parseComplements(item.complementos).map(flavorLabel).join(', ')}</span>
                        )}
                      </span>
                      <span className="font-medium">{formatCurrency(savedItemTotal(item))}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Totais */}
              <div className="border-t pt-4 space-y-2">
                <div className="flex justify-between text-sm">
                  <span>Subtotal</span>
                  <span>{formatCurrency((selectedPedido as any).valor_subtotal || (selectedPedido.valor_total - ((selectedPedido as any).taxa_entrega || 0)))}</span>
                </div>
                {((selectedPedido as any).taxa_entrega > 0 || selectedPedido.taxa_entrega > 0) && (
                  <div className="flex justify-between text-sm">
                    <span>Taxa de entrega</span>
                    <span>{formatCurrency((selectedPedido as any).taxa_entrega || selectedPedido.taxa_entrega)}</span>
                  </div>
                )}
                {(selectedPedido as any).valor_desconto > 0 && (
                  <div className="flex justify-between text-sm text-green-600">
                    <span>Desconto</span>
                    <span>-{formatCurrency((selectedPedido as any).valor_desconto)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-lg pt-2 border-t">
                  <span>Total</span>
                  <span className="text-green-600">{formatCurrency(selectedPedido.valor_total)}</span>
                </div>
              </div>

              {/* Pagamento */}
              <div>
                <h3 className="font-medium mb-2">💳 Pagamento</h3>
                <p className="text-sm text-gray-600">
                  {formatarFormaPagamentoDisplay((selectedPedido as any).forma_pagamento)}
                  {(selectedPedido as any).troco_para > 0 && (
                    <span> • Troco para: {formatCurrency((selectedPedido as any).troco_para)}</span>
                  )}
                </p>
              </div>

              {/* Entrega */}
              <div>
                <h3 className="font-medium mb-2">🚚 {((selectedPedido as any).tipo_entrega === 'retirada') ? 'Retirada' : 'Entrega'}</h3>
                {((selectedPedido as any).tipo_entrega === 'retirada') ? (
                  <p className="text-sm text-gray-600">Cliente vai retirar no local</p>
                ) : (
                  <p className="text-sm text-gray-600">
                    {((selectedPedido as any).endereco_entrega || '-')}{((selectedPedido as any).numero_entrega ? `, ${(selectedPedido as any).numero_entrega}` : '')}
                    {((selectedPedido as any).bairro_entrega ? ` - ${(selectedPedido as any).bairro_entrega}` : '')}
                    {((selectedPedido as any).complemento_entrega ? ` (${(selectedPedido as any).complemento_entrega})` : '')}
                  </p>
                )}
              </div>

              {/* Observações */}
              {((selectedPedido as any).observacoes) && (
                <div>
                  <h3 className="font-medium mb-2">📝 Observações</h3>
                  <p className="text-sm text-gray-600">{((selectedPedido as any).observacoes)}</p>
                </div>
              )}

              {/* Cupom */}
              {((selectedPedido as any).cupom_aplicado) && (
                <div>
                  <h3 className="font-medium mb-2">🎟️ Cupom</h3>
                  <p className="text-sm text-green-600 font-medium">{((selectedPedido as any).cupom_aplicado)}</p>
                </div>
              )}

              {/* Motoboy (pessoa da Equipe) — só para entregas */}
              {(selectedPedido as any).tipo_entrega === 'delivery' && !(selectedPedido as any).sessao_mesa_id && (
              <div className="border-t pt-4">
                <h3 className="font-medium mb-2">🛵 Motoboy</h3>
                <select
                  className="form-input w-full"
                  value={(selectedPedido as any).entregador_id || ''}
                  onChange={e => atribuirMotoboy(selectedPedido.id, e.target.value)}
                  disabled={['entregue', 'cancelado'].includes(selectedPedido.status)}
                >
                  <option value="">{motoboys.length ? 'Escolher motoboy...' : 'Cadastre motoboys em Equipe'}</option>
                  {motoboys.map(m => (
                    <option key={m.id} value={m.user_id}>
                      {m.nome}{m.disponivel ? ' · disponível' : ' · inativo'}
                    </option>
                  ))}
                </select>
              </div>
              )}

              {/* Avaliação - só aparece quando pedido está entregue */}
              {selectedPedido.status === 'entregue' && (
                <div className="bg-green-50 border border-green-200 rounded-xl p-4 mt-4">
                  <h3 className="font-semibold text-green-800 mb-2 flex items-center gap-2">
                    <Star className="w-4 h-4" />
                    Avaliação do Cliente
                  </h3>
                  <p className="text-sm text-green-700 mb-3">
                    Envie um convite para o cliente avaliar sua experiência
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      className="flex-1 px-3 py-2 bg-white border border-green-300 text-green-700 text-sm rounded-lg hover:bg-green-100 flex items-center justify-center gap-2"
                      onClick={() => gerarConviteAvaliacao(selectedPedido.id)}
                    >
                      <Copy className="w-4 h-4" />
                      Copiar link
                    </button>
                    {(selectedPedido as any).cliente_whatsapp && (
                      <button
                        type="button"
                        className="flex-1 px-3 py-2 bg-green-600 text-white text-sm rounded-lg hover:bg-green-700 flex items-center justify-center gap-2"
                        onClick={async () => {
                          // Gerar o convite
                          const response = await fetch(`/api/pedidos/${encodeURIComponent(selectedPedido.id)}/avaliacao-convite`, { method: 'POST' })
                          const body = await response.json()
                          if (!response.ok) return toastError(body.error || 'Erro ao gerar convite')

                          const link = `${window.location.origin}/avaliar/${body.token}`
                          const fone = ((selectedPedido as any).cliente_whatsapp || '').replace(/\D/g, '')

                          // Gerar mensagem de avaliação
                          const { gerarMensagemAvaliacao } = await import('@/lib/whatsapp/template')
                          const msg = gerarMensagemAvaliacao({
                            tenantNome: tenantNomeAtual || 'Nossa Loja',
                            codigo: selectedPedido.codigo || selectedPedido.id.slice(0, 8),
                            linkAvaliacao: link
                          })

                          window.open(`https://wa.me/55${fone}?text=${encodeURIComponent(msg)}`, '_blank')
                        }}
                      >
                        <MessageCircle className="w-4 h-4" />
                        Enviar via WhatsApp
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Botões de ação */}
              <div className="border-t pt-4 flex flex-wrap gap-2">
                {NEXT_STATUS[selectedPedido.status] && (
                  <button
                    onClick={() => {
                      updateStatus(selectedPedido, NEXT_STATUS[selectedPedido.status]!)
                      setSelectedPedido({ ...selectedPedido, status: NEXT_STATUS[selectedPedido.status]! })
                    }}
                    className="flex-1 px-3 py-2 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 flex items-center justify-center gap-1"
                  >
                    {STATUS_CONFIG[NEXT_STATUS[selectedPedido.status]!].label}
                    <ChevronRight className="w-4 h-4" />
                  </button>
                )}

                {selectedPedido.status !== 'cancelado' &&
                  selectedPedido.status !== 'entregue' &&
                  NEXT_STATUS[selectedPedido.status] && (
                    <button
                      onClick={() => {
                        if (!confirm('Cancelar este pedido?')) return
                        updateStatus(selectedPedido, 'cancelado')
                        setSelectedPedido({ ...selectedPedido, status: 'cancelado' })
                      }}
                      className="px-3 py-2 text-red-600 border border-red-200 hover:bg-red-50 text-sm rounded-lg flex items-center gap-1"
                    >
                      <X className="w-4 h-4" />
                      Cancelar
                    </button>
                  )}

                {((selectedPedido as any).cliente_whatsapp) && (
                  <a
                    href={`https://wa.me/${((selectedPedido as any).cliente_whatsapp).replace(/\D/g, '')}?text=${encodeURIComponent(`Olá ${((selectedPedido as any).cliente_nome || '')}! Sobre seu pedido ${((selectedPedido as any).codigo || '')}...`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-2 bg-green-600 text-white text-sm rounded-lg hover:bg-green-700 flex items-center gap-1"
                  >
                    <MessageCircle className="w-4 h-4" />
                    WhatsApp
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE DESCONTO */}
      {showDescontoModal && pedidoDesconto && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-6 w-full max-w-md">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold">Aplicar Desconto</h2>
              <button onClick={() => setShowDescontoModal(false)} className="p-2 hover:bg-gray-100 rounded-lg">
                <X size={20} />
              </button>
            </div>

            <p className="text-sm text-gray-600 mb-4">
              Pedido: <strong>{pedidoDesconto.codigo || '#' + pedidoDesconto.id.slice(0, 8)}</strong>
            </p>
            <div className="mb-4 text-sm space-y-1">
              <div className="flex justify-between">Produtos <span>{formatCurrency(previa.produtos)}</span></div>
              <div className="flex justify-between">Frete <span>{formatCurrency(previa.frete)}</span></div>
              <div className="flex justify-between font-bold">Total antes do desconto <span>{formatCurrency(previa.total)}</span></div>
            </div>

            {/* Tipo de desconto */}
            <div className="mb-4">
              <label className="block text-sm font-medium mb-2">Tipo de desconto</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setTipoDesconto('valor')}
                  className={`p-3 rounded-xl border-2 font-medium transition ${
                    tipoDesconto === 'valor' ? 'border-green-500 bg-green-50' : 'border-gray-200'
                  }`}
                >
                  Valor (R$)
                </button>
                <button
                  onClick={() => setTipoDesconto('percentual')}
                  className={`p-3 rounded-xl border-2 font-medium transition ${
                    tipoDesconto === 'percentual' ? 'border-green-500 bg-green-50' : 'border-gray-200'
                  }`}
                >
                  Percentual (%)
                </button>
              </div>
            </div>

            {/* Valor */}
            <div className="mb-4">
              <label className="block text-sm font-medium mb-2">
                {tipoDesconto === 'valor' ? 'Valor do desconto (R$)' : 'Percentual de desconto (%)'}
              </label>
              <input
                type="number"
                min={0} max={tipoDesconto === 'valor' ? previa.total : 100} step="0.01"
                value={valorDesconto}
                onChange={(e) => setValorDesconto(e.target.value)}
                placeholder={tipoDesconto === 'valor' ? '0,00' : '0'}
                className="form-input w-full text-xl"
                autoFocus
              />
            </div>

            {/* Preview */}
            {(() => {
              if (!previa.valido) return <p role="alert" className="mb-4 text-red-600">
                Informe um desconto de 0 a {tipoDesconto === 'valor' ? formatCurrency(previa.total) : '100%'} com até duas casas decimais.
              </p>
              const { desconto, novoTotal } = previa
              return (
                <div className="mb-4 p-4 bg-green-50 rounded-xl">
                  <div className="flex justify-between text-sm mb-1">
                    <span>Desconto:</span>
                    <span className="font-bold text-red-600">-{formatCurrency(desconto)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-lg">
                    <span>Novo total:</span>
                    <span className="text-green-600">{formatCurrency(novoTotal)}</span>
                  </div>
                </div>
              )
            })()}

            <div className="flex gap-3">
              <button onClick={() => setShowDescontoModal(false)} className="btn-secondary flex-1 justify-center">
                Cancelar
              </button>
              <button disabled={!previa.valido} onClick={aplicarDesconto} className="btn-primary flex-1 justify-center">
                Aplicar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE CANCELAMENTO */}
      {modalCancelarAberto && pedidoCancelando && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl w-full max-w-md overflow-hidden">
            <div className="p-5 bg-red-50 border-b border-red-200">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-xl bg-red-100 flex items-center justify-center">
                  <X className="w-5 h-5 text-red-600" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-red-900">Cancelar pedido?</h2>
                  <p className="text-sm text-red-700">
                    {pedidoCancelando.codigo || `#${pedidoCancelando.id.slice(0, 8)}`} - {pedidoCancelando.cliente_nome || 'Cliente'}
                  </p>
                </div>
              </div>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <p className="text-sm font-medium text-gray-700 mb-2">
                  ⚠️ Tem certeza que deseja cancelar este pedido?
                </p>
                <p className="text-xs text-gray-500 mb-4">
                  Esta ação não pode ser desfeita. O pedido não será mais processado.
                </p>
              </div>

              <div>
                <label className="text-sm font-medium text-gray-700 mb-2 block">
                  Motivo do cancelamento *
                </label>
                <div className="space-y-2">
                  {[
                    { id: 'cliente_desistiu', label: 'Cliente desistiu do pedido' },
                    { id: 'nao_conseguimos_atender', label: 'Não conseguimos atender' },
                    { id: 'fora_area_entrega', label: 'Fora da área de entrega' },
                    { id: 'cliente_nao_respondeu', label: 'Cliente não respondeu' },
                    { id: 'pagamento_recusado', label: 'Pagamento recusado' },
                    { id: 'produto_indisponivel', label: 'Produto indisponível' },
                    { id: 'erro_pedido', label: 'Erro no pedido (lojista)' },
                    { id: 'outro', label: 'Outro motivo' },
                  ].map((op) => (
                    <label key={op.id} className="flex items-center gap-2 p-2 border rounded-lg cursor-pointer hover:bg-gray-50"
                      style={{ borderColor: motivoSelecionado === op.id ? 'var(--green)' : '#E5E7EB', background: motivoSelecionado === op.id ? 'rgba(22,163,74,.06)' : 'transparent' }}>
                      <input
                        type="radio"
                        name="motivo"
                        checked={motivoSelecionado === op.id}
                        onChange={() => setMotivoSelecionado(op.id)}
                        className="size-4"
                      />
                      <span className="text-sm">{op.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {(motivoSelecionado === 'outro' || motivoSelecionado) && (
                <div>
                  <label className="text-sm font-medium text-gray-700 mb-1 block">
                    Detalhes {motivoSelecionado === 'outro' ? '*' : '(opcional)'}
                  </label>
                  <textarea
                    className="form-input w-full"
                    rows={3}
                    value={motivoDetalhe}
                    onChange={(e) => setMotivoDetalhe(e.target.value)}
                    placeholder="Descreva o motivo do cancelamento..."
                  />
                </div>
              )}
            </div>

            <div className="p-4 bg-gray-50 border-t flex justify-end gap-2">
              <button
                onClick={() => {
                  setModalCancelarAberto(false)
                  setPedidoCancelando(null)
                  setMotivoSelecionado('')
                  setMotivoDetalhe('')
                }}
                className="px-4 py-2 border rounded-lg text-sm"
                disabled={salvandoCancelamento}
              >
                Voltar
              </button>
              <button
                onClick={confirmarCancelamento}
                disabled={salvandoCancelamento || !motivoSelecionado}
                className="px-4 py-2 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700 disabled:opacity-50 flex items-center gap-1"
              >
                <X className="w-4 h-4" />
                {salvandoCancelamento ? 'Cancelando...' : 'Confirmar cancelamento'}
              </button>
            </div>
          </div>
        </div>
      )}

      {produtoConfigurando?.sabores_grupo_id && <ProdutoModal isOpen onClose={()=>setProdutoConfigurando(null)} produto={produtoConfigurando}
        variantes={[]} listas={listasPorProdutoEdicao[produtoConfigurando.id]||[]}
        complementos={(listasPorProdutoEdicao[produtoConfigurando.id]||[]).flatMap((l:any)=>l.complementos)} saboresAtivo paletaCor="#16a34a"
        initialItem={indiceConfigurando===null?undefined:itensEditando[indiceConfigurando]}
        onAddToCart={aplicarProdutoEdicao} onReplaceItem={(_id:any,item:any)=>aplicarProdutoEdicao(item)} />}
      {produtoConfigurando && !produtoConfigurando.sabores_grupo_id && <ProdutoManualModal
        isOpen onClose={()=>setProdutoConfigurando(null)} produto={produtoConfigurando}
        listas={listasPorProdutoEdicao[produtoConfigurando.id]||[]}
        initialItem={indiceConfigurando===null?undefined:itensEditando[indiceConfigurando]}
        onAdd={aplicarProdutoEdicao} onReplace={(_id:any,item:any)=>aplicarProdutoEdicao(item)} />}
      {/* MODAL DE EDIÇÃO */}
      {modalEditarAberto && pedidoEditando && (
        <div className="wd-order-editor fixed inset-0 bg-black/60 flex items-center justify-center z-40 p-4 overflow-y-auto">
          <div ref={orderEditorRef} role="dialog" aria-modal="true" aria-labelledby="wd-order-edit-title" className="wd-oe-panel bg-white rounded-2xl w-full max-w-6xl h-[min(94vh,950px)] overflow-hidden flex flex-col shadow-2xl">
            <div className="wd-oe-header p-4 sm:px-6 border-b bg-white shrink-0 flex items-center justify-between">
              <h2 id="wd-order-edit-title" className="text-xl font-bold">Editar pedido {pedidoEditando.codigo || pedidoEditando.id.slice(0, 8)}</h2>
              <button type="button" aria-label="Voltar aos pedidos" disabled={salvandoEdicao} onClick={() => setModalEditarAberto(false)} className="p-2 hover:bg-gray-100 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto">
            {mobile ? (
            <div className="wd-oe-body p-4 space-y-4">
              <section className="border rounded-xl p-4 bg-white space-y-2">
                <div className="flex justify-between items-center"><h3 className="font-semibold text-sm">Selecionar cliente</h3><button type="button" className="text-green-700 text-xs font-semibold" onClick={()=>setNovoClienteEdicao(v=>!v)}>+ Novo cliente</button></div>
                <input className="form-input w-full text-sm" placeholder="Buscar por nome ou telefone" value={buscaClienteEdicao} onChange={e=>setBuscaClienteEdicao(e.target.value)} />
                {buscaClienteEdicao.trim() && <div className="max-h-44 overflow-auto border rounded-lg">{clientesEdicao.filter(cl=>(cl.nome||'').toLowerCase().includes(buscaClienteEdicao.toLowerCase())||(cl.telefone||'').includes(buscaClienteEdicao)).slice(0,30).map(cl=><button type="button" key={cl.id} className="block w-full text-left px-3 py-2 hover:bg-green-50 border-b text-sm" onClick={()=>selecionarClienteEdicao(cl)}>{cl.nome} · {cl.telefone}</button>)}</div>}
                {novoClienteEdicao && <div className="space-y-2 border-t pt-2"><input className="form-input w-full" placeholder="Nome" value={novoClienteNome} onChange={e=>setNovoClienteNome(e.target.value)}/><input className="form-input w-full" placeholder="Telefone" value={novoClienteTelefone} onChange={e=>setNovoClienteTelefone(e.target.value)}/><button type="button" onClick={cadastrarClienteEdicao} className="rounded-lg bg-green-600 text-white px-4 py-2 text-sm">Cadastrar e selecionar</button></div>}
              </section>
              {/* BLOCO 1: DADOS DO CLIENTE */}
              <MerchantDisclosure title="Dados do cliente" className="wd-oe-group" initiallyOpen>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <label className="text-sm">
                    <span className="font-medium block mb-1">Nome</span>
                    <input
                      className="form-input w-full"
                      value={pedidoEditando.cliente_nome || ''}
                      onChange={e => setPedidoEditando({ ...pedidoEditando, cliente_nome: e.target.value })}
                    />
                  </label>
                  <label className="text-sm">
                    <span className="font-medium block mb-1">WhatsApp</span>
                    <input
                      className="form-input w-full"
                      value={pedidoEditando.cliente_whatsapp || ''}
                      onChange={e => setPedidoEditando({ ...pedidoEditando, cliente_whatsapp: e.target.value })}
                    />
                  </label>
                </div>
              </MerchantDisclosure>

              {/* BLOCO 2: ENDEREÇO DE ENTREGA */}
              <MerchantDisclosure title="Endereço e observações" className="wd-oe-group">

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <label className="text-sm md:col-span-2">
                    <span className="font-medium block mb-1">Endereço</span>
                    <input
                      className="form-input w-full"
                      value={pedidoEditando.endereco_entrega || ''}
                      onChange={e => setPedidoEditando({ ...pedidoEditando, endereco_entrega: e.target.value })}
                    />
                  </label>
                  <label className="text-sm">
                    <span className="font-medium block mb-1">Número</span>
                    <input
                      className="form-input w-full"
                      value={pedidoEditando.numero_entrega || ''}
                      onChange={e => setPedidoEditando({ ...pedidoEditando, numero_entrega: e.target.value })}
                    />
                  </label>
                  <label className="text-sm">
                    <span className="font-medium block mb-1">Bairro</span>
                    <input
                      className="form-input w-full"
                      value={pedidoEditando.bairro_entrega || ''}
                      onChange={e => setPedidoEditando({ ...pedidoEditando, bairro_entrega: e.target.value })}
                    />
                  </label>
                  <label className="text-sm">
                    <span className="font-medium block mb-1">Complemento</span>
                    <input
                      className="form-input w-full"
                      value={pedidoEditando.complemento_entrega || ''}
                      onChange={e => setPedidoEditando({ ...pedidoEditando, complemento_entrega: e.target.value })}
                    />
                  </label>
                  <label className="text-sm md:col-span-2">
                    <span className="font-medium block mb-1">Observações</span>
                    <textarea
                      className="form-input w-full"
                      rows={2}
                      value={pedidoEditando.observacoes || ''}
                      onChange={e => setPedidoEditando({ ...pedidoEditando, observacoes: e.target.value })}
                    />
                  </label>
                </div>
              </MerchantDisclosure>

              {/* BLOCO 3: VALORES */}
              <MerchantDisclosure title="Taxa e desconto" className="wd-oe-group">

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <label className="text-sm">
                    <span className="font-medium block mb-1">Taxa de entrega (R$)</span>
                    <NumericInput
                      step="0.01"
                      className="form-input w-full"
                      value={pedidoEditando.taxa_entrega || 0}
                      onValueChange={v => setPedidoEditando({ ...pedidoEditando, taxa_entrega: v ?? 0 })}
                    />
                  </label>
                  <label className="text-sm">
                    <span className="font-medium block mb-1">Desconto (R$)</span>
                    <NumericInput
                      step="0.01"
                      className="form-input w-full"
                      value={pedidoEditando.valor_desconto || 0}
                      onValueChange={v => setPedidoEditando({ ...pedidoEditando, valor_desconto: v ?? 0 })}
                    />
                  </label>
                </div>
              </MerchantDisclosure>

              {/* BLOCO 4: ITENS */}
              <MerchantDisclosure title="Itens do pedido" className="wd-oe-group" initiallyOpen>
                <div className="flex items-center justify-between mb-2">
                  <span />
                  <button
                    onClick={() => {
                      const novoItem = { produto_id: '', nome: '', quantidade: 1, valor_unitario: 0, complementos: [] }
                      setItensEditando([...itensEditando, novoItem])
                    }}
                    className="px-3 py-1.5 bg-green-600 text-white text-xs rounded hover:bg-green-700 flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" /> Adicionar item
                  </button>
                </div>

                <div className="space-y-2">
                  {itensEditando.map((item, idx) => (
                    <div key={item.id || idx} className="space-y-1">
                    <div className="flex gap-3 rounded-xl border border-gray-200 p-3 bg-white items-start">
                      {catalogoEdicao.find(p=>p.id===item.produto_id)?.imagem_url ? <img src={catalogoEdicao.find(p=>p.id===item.produto_id)?.imagem_url} alt="" className="size-20 sm:size-24 rounded-lg object-contain bg-gray-50 shrink-0" /> : <div className="size-20 sm:size-24 rounded-lg bg-gray-100 shrink-0 flex items-center justify-center"><Plus className="size-5 text-gray-400" /></div>}
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold text-sm">{item.quantidade || 1}x {item.nome}</div>
                        {(item.complementos || []).length > 0 && <p className="text-xs text-gray-500 mt-1">{item.complementos.map((comp:any)=>comp.nome).join(', ')}</p>}
                        <p className="text-sm text-green-700 font-semibold mt-1">{formatCurrency((Number(item.valor_unitario)||0)*(Number(item.quantidade)||1))}</p>
                        <button type="button" onClick={()=>{const produto=catalogoEdicao.find(p=>p.id===item.produto_id);if(produto)abrirProdutoEdicao(produto,idx);else toastError('Produto indisponível para edição pelo catálogo.')}} className="mt-2 text-sm text-green-700 font-semibold underline">Editar produto e complementos</button>
                      </div>
                      <button type="button" aria-label="Remover produto" onClick={()=>setItensEditando(ant=>ant.filter((_,i)=>i!==idx))} className="p-2 text-red-600 hover:bg-red-50 rounded-lg"><Trash2 className="size-4" /></button>
                    </div>
                    </div>
                  ))}
                </div>

                {/* TOTAL */}
                <div className="mt-3 pt-3 border-t">
                  {(() => {
                    const subtotal = itensEditando.reduce((acc, i) => {
                      const compTotal = (parseComplements(i.complementos)
                      ).reduce((s: number, c: any) => s + (Number(c.valor) || 0) * (Number(c.quantidade) || 1), 0)
                      return acc + ((Number(i.valor_unitario) || 0) + compTotal) * (Number(i.quantidade) || 1)
                    }, 0)
                    const taxa = Number(pedidoEditando.taxa_entrega) || 0
                    const desconto = Number(pedidoEditando.valor_desconto) || 0
                    const total = Math.max(0, subtotal + taxa - desconto)
                    return (
                      <div className="space-y-1 text-sm">
                        <div className="flex justify-between"><span>Subtotal:</span><span>{formatCurrency(subtotal)}</span></div>
                        {taxa > 0 && <div className="flex justify-between"><span>Taxa:</span><span>{formatCurrency(taxa)}</span></div>}
                        {desconto > 0 && <div className="flex justify-between text-green-600"><span>Desconto:</span><span>-{formatCurrency(desconto)}</span></div>}
                        <div className="flex justify-between font-bold text-lg pt-1 border-t"><span>TOTAL:</span><span className="text-green-600">{formatCurrency(total)}</span></div>
                      </div>
                    )
                  })()}
                </div>
              </MerchantDisclosure>
            </div>
            ) : (
            <div className="p-5 grid grid-cols-1 lg:grid-cols-[minmax(280px,0.9fr)_minmax(0,1.7fr)] gap-5 items-start">
              <div className="space-y-4">
              <section className="border rounded-xl p-4 bg-white space-y-2">
                <div className="flex justify-between items-center"><h3 className="font-semibold text-sm">Selecionar cliente</h3><button type="button" className="text-green-700 text-xs font-semibold" onClick={()=>setNovoClienteEdicao(v=>!v)}>+ Novo cliente</button></div>
                <input className="form-input w-full text-sm" placeholder="Buscar por nome ou telefone" value={buscaClienteEdicao} onChange={e=>setBuscaClienteEdicao(e.target.value)} />
                {buscaClienteEdicao.trim() && <div className="max-h-44 overflow-auto border rounded-lg">{clientesEdicao.filter(cl=>(cl.nome||'').toLowerCase().includes(buscaClienteEdicao.toLowerCase())||(cl.telefone||'').includes(buscaClienteEdicao)).slice(0,30).map(cl=><button type="button" key={cl.id} className="block w-full text-left px-3 py-2 hover:bg-green-50 border-b text-sm" onClick={()=>selecionarClienteEdicao(cl)}>{cl.nome} · {cl.telefone}</button>)}</div>}
                {novoClienteEdicao && <div className="space-y-2 border-t pt-2"><input className="form-input w-full" placeholder="Nome" value={novoClienteNome} onChange={e=>setNovoClienteNome(e.target.value)}/><input className="form-input w-full" placeholder="Telefone" value={novoClienteTelefone} onChange={e=>setNovoClienteTelefone(e.target.value)}/><button type="button" onClick={cadastrarClienteEdicao} className="rounded-lg bg-green-600 text-white px-4 py-2 text-sm">Cadastrar e selecionar</button></div>}
              </section>
              {/* BLOCO 1: DADOS DO CLIENTE */}
              <div className="bg-white border border-gray-200 rounded-xl p-4">
                <h3 className="font-semibold text-blue-800 mb-3 flex items-center gap-2">
                  <span>Cliente</span>
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <label className="text-sm">
                    <span className="font-medium block mb-1">Nome</span>
                    <input
                      className="form-input w-full"
                      value={pedidoEditando.cliente_nome || ''}
                      onChange={e => setPedidoEditando({ ...pedidoEditando, cliente_nome: e.target.value })}
                    />
                  </label>
                  <label className="text-sm">
                    <span className="font-medium block mb-1">WhatsApp</span>
                    <input
                      className="form-input w-full"
                      value={pedidoEditando.cliente_whatsapp || ''}
                      onChange={e => setPedidoEditando({ ...pedidoEditando, cliente_whatsapp: e.target.value })}
                    />
                  </label>
                </div>
              </div>

              {/* BLOCO 2: ENDEREÇO DE ENTREGA */}
              <div className="bg-white border border-gray-200 rounded-xl p-4">
                <h3 className="font-semibold text-green-800 mb-3 flex items-center gap-2">
                  <span>Endereço de Entrega</span>
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <label className="text-sm md:col-span-2">
                    <span className="font-medium block mb-1">Endereço</span>
                    <input
                      className="form-input w-full"
                      value={pedidoEditando.endereco_entrega || ''}
                      onChange={e => setPedidoEditando({ ...pedidoEditando, endereco_entrega: e.target.value })}
                    />
                  </label>
                  <label className="text-sm">
                    <span className="font-medium block mb-1">Número</span>
                    <input
                      className="form-input w-full"
                      value={pedidoEditando.numero_entrega || ''}
                      onChange={e => setPedidoEditando({ ...pedidoEditando, numero_entrega: e.target.value })}
                    />
                  </label>
                  <label className="text-sm">
                    <span className="font-medium block mb-1">Bairro</span>
                    <input
                      className="form-input w-full"
                      value={pedidoEditando.bairro_entrega || ''}
                      onChange={e => setPedidoEditando({ ...pedidoEditando, bairro_entrega: e.target.value })}
                    />
                  </label>
                  <label className="text-sm">
                    <span className="font-medium block mb-1">Complemento</span>
                    <input
                      className="form-input w-full"
                      value={pedidoEditando.complemento_entrega || ''}
                      onChange={e => setPedidoEditando({ ...pedidoEditando, complemento_entrega: e.target.value })}
                    />
                  </label>
                  <label className="text-sm md:col-span-2">
                    <span className="font-medium block mb-1">Observações</span>
                    <textarea
                      className="form-input w-full"
                      rows={2}
                      value={pedidoEditando.observacoes || ''}
                      onChange={e => setPedidoEditando({ ...pedidoEditando, observacoes: e.target.value })}
                    />
                  </label>
                </div>
              </div>

              {/* BLOCO 3: VALORES */}
              <div className="bg-white border border-gray-200 rounded-xl p-4">
                <h3 className="font-semibold text-yellow-800 mb-3 flex items-center gap-2">
                  <span>Ajuste de Valor</span>
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <label className="text-sm">
                    <span className="font-medium block mb-1">Taxa de entrega (R$)</span>
                    <NumericInput
                      step="0.01"
                      className="form-input w-full"
                      value={pedidoEditando.taxa_entrega || 0}
                      onValueChange={v => setPedidoEditando({ ...pedidoEditando, taxa_entrega: v ?? 0 })}
                    />
                  </label>
                  <label className="text-sm">
                    <span className="font-medium block mb-1">Desconto (R$)</span>
                    <NumericInput
                      step="0.01"
                      className="form-input w-full"
                      value={pedidoEditando.valor_desconto || 0}
                      onValueChange={v => setPedidoEditando({ ...pedidoEditando, valor_desconto: v ?? 0 })}
                    />
                  </label>
                </div>
              </div>

              </div>
              <div className="space-y-4 min-w-0">
              <section className="rounded-xl border border-gray-200 p-4 bg-white min-w-0">
                <div className="flex items-center justify-between gap-3 mb-3">
                  <h3 className="font-semibold text-gray-900">Produtos</h3>
                  <span className="text-xs text-gray-500">Selecione para adicionar ao pedido</span>
                </div>
                <div className="relative mb-3">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input className="form-input w-full pl-9 text-sm" placeholder="Buscar produtos do cardápio..."
                    value={buscaCatalogoEdicao} onChange={e => setBuscaCatalogoEdicao(e.target.value)} />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-64 overflow-y-auto pr-1">
                  {catalogoEdicao.filter(p => p.nome.toLocaleLowerCase('pt-BR').includes(buscaCatalogoEdicao.toLocaleLowerCase('pt-BR'))).map(p => (
                    <button key={p.id} type="button" onClick={() => adicionarProdutoEdicao(p)}
                      className="min-w-0 text-left border border-gray-200 rounded-xl p-2 hover:border-green-500 hover:bg-green-50 focus-visible:ring-2 focus-visible:ring-green-600 transition">
                      {p.imagem_url ? <img src={p.imagem_url} alt={p.nome} className="w-full aspect-square rounded-lg object-contain bg-gray-50 mb-2" /> :
                        <div className="w-full aspect-square rounded-lg bg-gray-100 flex items-center justify-center mb-2 text-gray-400"><Plus className="w-6 h-6" /></div>}
                      <div className="text-xs font-medium text-gray-900 line-clamp-2">{p.nome}</div>
                      <div className="text-xs font-semibold text-green-700 mt-1">{formatCurrency(Number(p.preco) || 0)}</div>
                    </button>
                  ))}
                </div>
              </section>
              {/* BLOCO 4: ITENS */}
              <div className="rounded-xl border border-gray-200 p-4 min-w-0 bg-white">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="font-semibold">Itens do pedido</h3>
                  <button
                    onClick={() => {
                      const novoItem = { produto_id: '', nome: '', quantidade: 1, valor_unitario: 0, complementos: [] }
                      setItensEditando([...itensEditando, novoItem])
                    }}
                    className="px-3 py-1.5 bg-green-600 text-white text-xs rounded hover:bg-green-700 flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" /> Adicionar item
                  </button>
                </div>

                <div className="space-y-2">
                  {itensEditando.map((item, idx) => (
                    <div key={item.id || idx} className="space-y-1">
                    <div className="flex gap-3 rounded-xl border border-gray-200 p-3 bg-white items-start">
                      {catalogoEdicao.find(p=>p.id===item.produto_id)?.imagem_url ? <img src={catalogoEdicao.find(p=>p.id===item.produto_id)?.imagem_url} alt="" className="size-20 sm:size-24 rounded-lg object-contain bg-gray-50 shrink-0" /> : <div className="size-20 sm:size-24 rounded-lg bg-gray-100 shrink-0 flex items-center justify-center"><Plus className="size-5 text-gray-400" /></div>}
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold text-sm">{item.quantidade || 1}x {item.nome}</div>
                        {(item.complementos || []).length > 0 && <p className="text-xs text-gray-500 mt-1">{item.complementos.map((comp:any)=>comp.nome).join(', ')}</p>}
                        <p className="text-sm text-green-700 font-semibold mt-1">{formatCurrency((Number(item.valor_unitario)||0)*(Number(item.quantidade)||1))}</p>
                        <button type="button" onClick={()=>{const produto=catalogoEdicao.find(p=>p.id===item.produto_id);if(produto)abrirProdutoEdicao(produto,idx);else toastError('Produto indisponível para edição pelo catálogo.')}} className="mt-2 text-sm text-green-700 font-semibold underline">Editar produto e complementos</button>
                      </div>
                      <button type="button" aria-label="Remover produto" onClick={()=>setItensEditando(ant=>ant.filter((_,i)=>i!==idx))} className="p-2 text-red-600 hover:bg-red-50 rounded-lg"><Trash2 className="size-4" /></button>
                    </div>
                    </div>
                  ))}
                </div>

                {/* TOTAL */}
                <div className="mt-3 pt-3 border-t">
                  {(() => {
                    const subtotal = itensEditando.reduce((acc, i) => {
                      const compTotal = (parseComplements(i.complementos)
                      ).reduce((s: number, c: any) => s + (Number(c.valor) || 0) * (Number(c.quantidade) || 1), 0)
                      return acc + ((Number(i.valor_unitario) || 0) + compTotal) * (Number(i.quantidade) || 1)
                    }, 0)
                    const taxa = Number(pedidoEditando.taxa_entrega) || 0
                    const desconto = Number(pedidoEditando.valor_desconto) || 0
                    const total = Math.max(0, subtotal + taxa - desconto)
                    return (
                      <div className="space-y-1 text-sm">
                        <div className="flex justify-between"><span>Subtotal:</span><span>{formatCurrency(subtotal)}</span></div>
                        {taxa > 0 && <div className="flex justify-between"><span>Taxa:</span><span>{formatCurrency(taxa)}</span></div>}
                        {desconto > 0 && <div className="flex justify-between text-green-600"><span>Desconto:</span><span>-{formatCurrency(desconto)}</span></div>}
                        <div className="flex justify-between font-bold text-lg pt-1 border-t"><span>TOTAL:</span><span className="text-green-600">{formatCurrency(total)}</span></div>
                      </div>
                    )
                  })()}
                </div>
              </div>
              </div>
            </div>
            )}
            </div>

            <div className="wd-oe-footer p-4 border-t bg-white shrink-0 flex justify-end gap-2">
              <button
                onClick={() => setModalEditarAberto(false)}
                className="px-4 py-2 border rounded-lg text-sm"
              >
                Cancelar
              </button>
              <button
                onClick={salvarEdicao}
                disabled={salvandoEdicao || carregandoItensEdicao}
                className="px-6 py-3 bg-green-600 text-white rounded-xl text-sm font-semibold hover:bg-green-700 disabled:opacity-50 flex items-center gap-2"
              >
                <Save className="w-4 h-4" />
                {salvandoEdicao ? 'Salvando...' : carregandoItensEdicao ? 'Carregando itens...' : 'Salvar alterações'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * MesasGrid — renderiza cards de sessões de mesa abertas
 */
interface MesaCardProps {
  sessoes: any[]
  onRefresh: () => void
  toastError: (msg: string, desc?: string) => void
  toastSuccess: (msg: string, desc?: string) => void
}

function MesasGrid({ sessoes, onRefresh, toastError, toastSuccess }: MesaCardProps) {
  const [criandoMesa, setCriandoMesa] = useState(false)
  const [numeroNovaMesa, setNumeroNovaMesa] = useState('')
  const [clienteNovaMesa, setClienteNovaMesa] = useState('')
  const [salvandoMesa, setSalvandoMesa] = useState(false)
  async function criarMesa() {
    if (!numeroNovaMesa.trim()) return toastError('Informe o número da mesa')
    setSalvandoMesa(true)
    try {
      const res = await fetch('/api/sessoes-mesa', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mesa_numero: numeroNovaMesa.trim(), cliente_nome: clienteNovaMesa.trim() || 'Mesa ' + numeroNovaMesa.trim() }) })
      const data = await res.json()
      if (!res.ok) return toastError('Não foi possível abrir a mesa', data.error)
      toastSuccess('Mesa ' + numeroNovaMesa.trim() + ' aberta')
      setCriandoMesa(false)
      setNumeroNovaMesa('')
      setClienteNovaMesa('')
      onRefresh()
    } catch { toastError('Falha de conexão ao abrir a mesa') }
    finally { setSalvandoMesa(false) }
  }
  const abertas = sessoes.filter((s) => s.status === 'aberta')
  const fechadas = sessoes.filter((s) => s.status !== 'aberta')

  return (
    <>
      
      {criandoMesa && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Abrir mesa">
        <div className="bg-white rounded-2xl p-5 w-full max-w-sm space-y-3 shadow-xl">
          <h3 className="text-lg font-semibold">Abrir nova mesa</h3>
          <label className="block text-sm">Número da mesa<input className="w-full mt-1 rounded-lg border p-3" value={numeroNovaMesa} onChange={e => setNumeroNovaMesa(e.target.value)} placeholder="Ex.: 01" /></label>
          <label className="block text-sm">Cliente (opcional)<input className="w-full mt-1 rounded-lg border p-3" value={clienteNovaMesa} onChange={e => setClienteNovaMesa(e.target.value)} placeholder="Nome do cliente" /></label>
          <div className="flex gap-2"><button className="flex-1 rounded-lg border p-3" disabled={salvandoMesa} onClick={() => setCriandoMesa(false)}>Cancelar</button><button className="flex-1 btn-primary p-3" disabled={salvandoMesa || !numeroNovaMesa.trim()} onClick={criarMesa}>{salvandoMesa ? 'Abrindo...' : 'Abrir mesa'}</button></div>
        </div>
      </div>}
      {/* Mesas abertas */}
      {abertas.length === 0 ? (
        <div className="col-span-full text-center py-8">
          <p className="hint">Nenhuma mesa aberta no momento.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {abertas.map((s) => (
            <MesaCard
              key={s.id}
              sessao={s}
              onRefresh={onRefresh}
              toastError={toastError}
              toastSuccess={toastSuccess}
            />
          ))}
        </div>
      )}

      {/* Mesas fechadas hoje (somente visualização) */}
      {fechadas.length > 0 && (
        <details className="mt-6">
          <summary className="cursor-pointer text-sm font-medium text-gray-600 hover:text-gray-900 mb-3">
            📋 Mesas fechadas hoje ({fechadas.length})
          </summary>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 mt-3">
            {fechadas.map((s) => (
              <MesaCard
                key={s.id}
                sessao={s}
                onRefresh={onRefresh}
                toastError={toastError}
                toastSuccess={toastSuccess}
                somenteLeitura
              />
            ))}
          </div>
        </details>
      )}
    </>
  )
}

function MesaCard({ sessao, onRefresh, toastError, toastSuccess, somenteLeitura = false }: any) {
  const pedidos = sessao.pedidos || []
  const valorAcumulado = Number(sessao.valor_total || 0)
  const minutosAberta = sessao.data_abertura
    ? Math.floor((Date.now() - new Date(sessao.data_abertura).getTime()) / 60000)
    : 0
  const ehAberta = sessao.status === 'aberta'

  // Modal de fechar mesa com captura de pagamento
  const [fecharModalOpen, setFecharModalOpen] = useState(false)
  const [fecharFormaPagamento, setFecharFormaPagamento] = useState<'dinheiro' | 'pix' | 'cartao_credito' | 'cartao_debito'>('dinheiro')
  const [fecharValorPago, setFecharValorPago] = useState('')
  const [fecharLoading, setFecharLoading] = useState(false)
  const valorPagoNum = parseFloat(fecharValorPago.replace(',', '.')) || 0
  const trocoFechamento = fecharFormaPagamento === 'dinheiro' && valorPagoNum > valorAcumulado ? valorPagoNum - valorAcumulado : 0

  async function marcarEntregue(pedidoId: string) {
    const res = await fetch(`/api/pedidos/${pedidoId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pedido_id: pedidoId, status: 'entregue' }),
    })
    const data = await res.json()
    if (!res.ok) return toastError('Erro', data.error || 'Falha ao marcar')
    toastSuccess('Entregue na mesa')
    onRefresh()
  }

  async function confirmarFechamentoMesa() {
    setFecharLoading(true)
    try {
      const body: any = { forma_pagamento: fecharFormaPagamento }
      if (fecharFormaPagamento === 'dinheiro') {
        body.valor_pago = valorPagoNum || valorAcumulado
        body.troco_para = trocoFechamento
      }
      const res = await fetch(`/api/sessoes-mesa/${sessao.id}/fechar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (!res.ok) {
        toastError('Erro', data.error || 'Falha ao fechar')
        return
      }
      toastSuccess(`Mesa ${sessao.mesa_numero} fechada`, `Pagamento: ${data.forma_pagamento || '—'}`)
      setFecharModalOpen(false)
      onRefresh()
    } finally {
      setFecharLoading(false)
    }
  }

  async function reabrirMesa() {
    const res = await fetch(`/api/sessoes-mesa?id=${sessao.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'aberta' }),
    })
    const data = await res.json()
    if (!res.ok) return toastError('Erro', data.error || 'Falha ao reabrir')
    toastSuccess(`Mesa ${sessao.mesa_numero} reaberta`)
    onRefresh()
  }

  async function cancelarMesa() {
    if (!confirm(`Cancelar a Mesa ${sessao.mesa_numero}? Esta ação marca todos os pedidos como cancelados.`)) return
    // Marca cada pedido individual como cancelado
    for (const p of pedidos) {
      if (p.status !== 'cancelado' && p.status !== 'entregue') {
        await fetch(`/api/pedidos/${p.id}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pedido_id: p.id, status: 'cancelado' }),
        })
      }
    }
    // Marca sessão como cancelada
    await fetch(`/api/sessoes-mesa?id=${sessao.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'cancelada' }),
    })
    toastSuccess(`Mesa ${sessao.mesa_numero} cancelada`)
    onRefresh()
  }

  const statusColors: Record<string, string> = {
    novo: 'bg-orange-100 text-orange-800',
    preparando: 'bg-yellow-100 text-yellow-800',
    pronto: 'bg-blue-100 text-blue-800',
    entregue: 'bg-green-100 text-green-800',
    cancelado: 'bg-red-100 text-red-800',
  }

  const countProntos = pedidos.filter((p: any) => p.status === 'pronto').length
  const countPreparando = pedidos.filter((p: any) => p.status === 'preparando').length

  return (
    <div
      className={`rounded-[18px] border overflow-hidden flex flex-col shadow-sm transition ${
        ehAberta ? 'bg-white border-amber-300' : 'bg-gray-50 border-gray-200'
      }`}
    >
      {/* HEADER */}
      <div className={`px-4 py-3 border-b ${ehAberta ? 'bg-amber-50' : 'bg-gray-100'}`} style={{ borderColor: '#E4E8EE' }}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-xl font-semibold tracking-tight flex items-center gap-2" style={{ color: '#172033' }}>
              🍽️ Mesa {sessao.mesa_numero}
            </h2>
            <p className="text-xs mt-1" style={{ color: '#697386' }}>
              {sessao.cliente_nome} · aberta há {minutosAberta} min
            </p>
          </div>
          <span className={`px-2 py-1 rounded-full text-[10px] font-bold ${ehAberta ? 'bg-amber-500 text-white' : 'bg-gray-500 text-white'}`}>
            {sessao.status.toUpperCase()}
          </span>
        </div>
      </div>

      {/* PEDIDOS DA SESSÃO */}
      <div className="px-3 pt-3 space-y-2">
        {pedidos.length === 0 ? (
          <p className="hint text-sm px-2">Nenhum pedido lançado ainda.</p>
        ) : (
          pedidos.map((p: any) => (
            <div key={p.id} className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50">
              <span className="text-xs font-mono text-gray-500">#{String(p.codigo || p.id).slice(0, 6).toUpperCase()}</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${statusColors[p.status] || 'bg-gray-100 text-gray-700'}`}>
                {p.status}
              </span>
              <span className="flex-1 text-xs text-gray-500">
                {((p.pedido_itens || []).length)} {((p.pedido_itens || []).length) === 1 ? 'item' : 'itens'}
              </span>
              <span className="text-sm font-semibold">{formatCurrency(Number(p.valor_total || 0))}</span>
              {ehAberta && p.status === 'pronto' && (
                <button
                  type="button"
                  onClick={() => marcarEntregue(p.id)}
                  className="px-2 py-1 rounded-lg bg-green-500 text-white text-xs font-medium hover:bg-green-600 transition"
                  title="Marcar como entregue na mesa"
                >
                  ✓
                </button>
              )}
            </div>
          ))
        )}
      </div>

      {/* TOTAL + INFO */}
      <div className="px-4 pt-3 pb-2">
        <div className="flex items-baseline justify-between">
          <span className="text-xs" style={{ color: '#697386' }}>
            {pedidos.length} {pedidos.length === 1 ? 'pedido' : 'pedidos'}
            {countProntos > 0 && ` · ${countProntos} pronto${countProntos > 1 ? 's' : ''}`}
            {countPreparando > 0 && ` · ${countPreparando} prep.`}
          </span>
          <span className="text-xl font-bold" style={{ color: '#172033' }}>
            {formatCurrency(valorAcumulado)}
          </span>
        </div>
      </div>

      {/* BOTÕES — só pra sessões abertas */}
      {ehAberta && !somenteLeitura && (
        <div className="px-3 pb-3 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => {
              setFecharValorPago(String(valorAcumulado.toFixed(2)).replace('.', ','))
              setFecharModalOpen(true)
            }}
            className="col-span-3 min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition"
            style={{ background: '#92400E', color: '#fff' }}
            title="Fechar mesa — arquiva a sessão"
          >
            🔒 Fechar Mesa
          </button>
          {countProntos > 0 && (
            <button
              type="button"
              disabled
              className="col-span-3 min-h-[36px] flex items-center justify-center gap-1.5 rounded-xl text-xs font-medium bg-green-50 text-green-700 border border-green-200"
              title="Use o ✓ ao lado de cada pedido pronto para marcar como entregue"
            >
              ✓ Use ✓ ao lado de cada pedido pronto
            </button>
          )}
          <a
            href={`/pedidos/novo?sessao_mesa_id=${sessao.id}`}
            className="col-span-3 min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition border-2 border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
            title="Lançar mais itens nesta mesa"
          >
            <Plus size={14} /> Adicionar item
          </a>
          <button
            type="button"
            onClick={cancelarMesa}
            className="col-span-3 min-h-[36px] flex items-center justify-center gap-1.5 rounded-xl text-xs font-medium transition bg-red-50 text-red-700 border border-red-200 hover:bg-red-100"
            title="Cancelar sessão e todos pedidos"
          >
            <X size={14} /> Cancelar Mesa
          </button>
        </div>
      )}

      {/* Mesas fechadas — botão Reabrir */}
      {!ehAberta && !somenteLeitura && (
        <div className="px-3 pb-3">
          <button
            type="button"
            onClick={reabrirMesa}
            className="w-full min-h-[36px] flex items-center justify-center gap-1.5 rounded-xl text-xs font-medium transition border border-gray-300 bg-white text-gray-700 hover:bg-gray-100"
          >
            ↻ Reabrir mesa
          </button>
        </div>
      )}

      {/* MODAL — Fechar Mesa com forma de pagamento */}
      {fecharModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3"
          style={{ background: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(4px)' }}
          onClick={() => !fecharLoading && setFecharModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="fechar-mesa-title"
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-white p-5 sm:p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="fechar-mesa-title" className="text-lg font-bold mb-1 flex items-center gap-2">
              🔒 Fechar Mesa {sessao.mesa_numero}
            </h3>
            <p className="text-sm text-gray-500 mb-3">
              Total da mesa: <strong className="text-gray-900">{formatCurrency(valorAcumulado)}</strong>
            </p>
            <div className="max-h-44 overflow-y-auto rounded-xl bg-slate-50 p-3 mb-4 space-y-2" aria-label="Resumo de consumo da mesa">
              {pedidos.filter((p: any) => p.status !== 'cancelado').map((p: any) => (
                <div key={p.id} className="border-b border-slate-200 pb-2 last:border-0 last:pb-0">
                  <div className="flex justify-between gap-2 text-xs font-semibold">
                    <span>Pedido #{String(p.codigo || p.id).slice(0, 8)}</span>
                    <span>{formatCurrency(Number(p.valor_total || 0))}</span>
                  </div>
                  {(p.pedido_itens || []).map((item: any) => (
                    <p key={item.id} className="text-xs text-slate-600 mt-1">{item.quantidade}× {item.nome}</p>
                  ))}
                </div>
              ))}
              {pedidos.filter((p: any) => p.status !== 'cancelado').length === 0 && <p className="text-xs text-slate-500">Nenhum produto consumido.</p>}
            </div>

            <label className="block text-xs font-semibold text-gray-700 mb-2">
              Forma de pagamento
            </label>
            <div className="grid grid-cols-2 gap-2 mb-4">
              {([
                { v: 'dinheiro', l: 'Dinheiro' },
                { v: 'pix', l: 'PIX' },
                { v: 'cartao_credito', l: 'Crédito' },
                { v: 'cartao_debito', l: 'Débito' },
              ] as const).map((opt) => {
                const ativo = fecharFormaPagamento === opt.v
                return (
                  <button
                    key={opt.v}
                    type="button"
                    onClick={() => setFecharFormaPagamento(opt.v)}
                    className={`px-3 py-2.5 rounded-xl text-sm font-medium border-2 transition ${
                      ativo
                        ? 'border-amber-700 bg-amber-50 text-amber-900'
                        : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'
                    }`}
                  >
                    {opt.l}
                  </button>
                )
              })}
            </div>

            {fecharFormaPagamento === 'dinheiro' && (
              <>
                <label className="block text-xs font-semibold text-gray-700 mb-2">
                  Valor entregue pelo cliente
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={fecharValorPago}
                  onChange={(e) => setFecharValorPago(e.target.value)}
                  placeholder="0,00"
                  className="w-full px-4 py-3 border border-gray-200 rounded-xl text-sm focus:border-amber-600 focus:ring-2 focus:ring-amber-100 outline-none mb-2"
                />
                {trocoFechamento > 0 && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl mb-4">
                    <p className="text-xs text-amber-800">Troco a devolver</p>
                    <p className="font-bold text-amber-900 text-lg">{formatCurrency(trocoFechamento)}</p>
                  </div>
                )}
                {valorPagoNum > 0 && valorPagoNum < valorAcumulado && (
                  <p className="text-xs text-red-600 mb-3">
                    Valor pago é menor que o total da mesa.
                  </p>
                )}
              </>
            )}

            <div className="flex items-center gap-2 mt-2">
              <button
                type="button"
                onClick={() => setFecharModalOpen(false)}
                disabled={fecharLoading}
                className="flex-1 py-3 rounded-xl font-semibold border border-gray-300 text-gray-700 hover:bg-gray-50 transition disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmarFechamentoMesa}
                disabled={fecharLoading || valorAcumulado <= 0 || (fecharFormaPagamento === 'dinheiro' && valorPagoNum < valorAcumulado)}
                className="flex-1 py-3 rounded-xl font-semibold text-white transition active:scale-95 disabled:opacity-50"
                style={{ background: 'linear-gradient(135deg, #92400E, #B45309)' }}
              >
                {fecharLoading ? 'Fechando…' : 'Confirmar fechamento'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}


