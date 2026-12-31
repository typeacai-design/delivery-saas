'use client'
import dynamic from 'next/dynamic'
const DeliveryMap=dynamic(()=>import('@/components/coordinate-map').then(m=>m.CoordinateMap),{ssr:false,loading:()=> <p>Carregando mapa…</p>})
import { createFlavorSnapshot, flavorLabel } from '@/lib/flavor-pricing'
import { chargedProductBase } from '@/lib/product-pricing'

import { useState, useEffect, useMemo, useRef } from 'react'
import { X, Plus, Minus, ShoppingCart, Clock, MapPin, User, Phone, CreditCard, Calendar, MessageSquare, ChevronDown, Tag, Loader2, Check, AlertCircle, Trash2, Search } from 'lucide-react'
import { formatCurrency, ordenarComplementos } from '@/lib/utils'
import { formatBirthdayInput, isValidBirthday, birthdayToIso } from '@/lib/checkout-date'
import { gerarMensagemWhatsApp } from '@/lib/whatsapp/template'

// ============================================================
// TIPOS
// ============================================================
export interface CartItem {
  id: string
  produto_id: string
  sabores_quantidade?: number
  nome: string
  quantidade: number
  valor_unitario: number
  variante_id?: string
  variante_nome?: string
  variante_preco?: number
  complementos: CartComplemento[]
  tempo_preparo_min?: number
  observacao?: string
  pontos?: number
}

export interface CartComplemento {
  tipo?: string
  grupo_id?: string
  fracao_denominador?: number
  preco_integral?: number
  regra_preco?: string
  id: string
  nome: string
  quantidade: number
  valor: number
}

export interface EnderecoEntrega {
  id: string
  bairro: string
  taxa: number
  tempo_entrega_min?: number
  prazo_min?: number
}

export interface FormaPagamento {
  id: string
  nome: string
  icone?: string
}

export interface ClienteLocal {
  nome: string
  whatsapp: string
  aniversario: string
  endereco: string
  numero: string
  bairro: string
  complemento: string
  observacoes: string
  tipo_recebimento?: 'delivery' | 'retirada'
  cpf?: string
  accessToken?: string
  latitude?: number
  longitude?: number
  confirmado?: boolean
  cotacao?: {km:number;ate:number;sinal:string}
  taxa_km?: number
}

// ============================================================
// Perfil inicial do checkout
// ============================================================

const perfilVazio: ClienteLocal = {
  nome: '', whatsapp: '', aniversario: '', endereco: '', numero: '', bairro: '',
  complemento: '', observacoes: '', cpf: '', accessToken: '',
}

const digitosTelefone = (value: string) => value.replace(/\D/g, '')

// ============================================================
// UTILITÁRIOS
// ============================================================
function formatPhone(v: string) {
  const c = (v || '').replace(/\D/g, '').slice(0, 11)
  return c.replace(/(\d{2})(\d{5})(\d{0,4})/, '($1) $2-$3').trim()
}

function normalizeCpf(v: string) { return (v || '').replace(/\D/g, '').slice(0, 11) }
function formatCpf(v: string) { return normalizeCpf(v).replace(/(\d{3})(\d)/,'$1.$2').replace(/(\d{3})(\d)/,'$1.$2').replace(/(\d{3})(\d{1,2})$/,'$1-$2') }
function validCpf(v: string) {
  const cpf = normalizeCpf(v)
  if (!cpf) return true
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false
  const digit = (size: number) => {
    let sum = 0
    for (let i = 0; i < size; i++) sum += Number(cpf[i]) * (size + 1 - i)
    const value = (sum * 10) % 11
    return value === 10 ? 0 : value
  }
  return digit(9) === Number(cpf[9]) && digit(10) === Number(cpf[10])
}

function gerarSlug(texto: string) {
  return texto.toLowerCase().replace(/\s+/g, '').replace(/[^a-z0-9]/g, '')
}
function keepFocusInside(dialog: HTMLElement, event: KeyboardEvent) { if(event.key!=='Tab')return;const items=[...dialog.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href]')];if(!items.length)return;const first=items[0],last=items[items.length-1];if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()} }

// ============================================================
// COMPONENTE PRINCIPAL: CheckoutDrawer
// ============================================================
interface CheckoutDrawerProps {
  isOpen: boolean
  startAtCustomer?: boolean
  onClose: () => void
  itens: CartItem[]
  onUpdateQuantity: (itemId: string, quantidade: number) => void
  onRemoveItem: (itemId: string) => void
  onEditItem?: (item: CartItem) => void
  onLimparCarrinho: () => void
  tenantId: string
  tenantSlug?: string
  tenantNome: string
  tenantTelefone: string
  tenantEndereco?: string
  enderecos: EnderecoEntrega[]
  formasPagamento: FormaPagamento[]
  enderecoAtual?: Partial<ClienteLocal>
  entregaConfig?: any
  valorMinimoPedido?: number
  onPedidoCriado?: (pedido: any) => void
  onClienteCadastrado?: (cliente: any) => void
  /** Cardápio aberto pelo QR Code da mesa: sem entrega, WhatsApp opcional e pagamento no fim com o garçom. */
  mesa?: { numero: number; nome?: string | null; token: string } | null
}

export function CheckoutDrawer({
  isOpen,
  startAtCustomer = false,
  onClose,
  itens,
  onUpdateQuantity,
  onRemoveItem,
  onEditItem,
  onLimparCarrinho,
  tenantId,
  tenantSlug,
  tenantNome,
  tenantTelefone,
  tenantEndereco = '',
  enderecos,
  formasPagamento,
  entregaConfig, enderecoAtual,
  valorMinimoPedido = 0,
  onPedidoCriado,
  onClienteCadastrado,
  mesa = null,
}: CheckoutDrawerProps) {
  const modoMesa = Boolean(mesa)
  const etapasCheckout = (modoMesa ? ['cliente', 'pagamento', 'aniversario', 'observacoes'] : ['cliente', 'entrega', 'pagamento', 'aniversario', 'observacoes']) as string[]
  const rotulosEtapa: Record<string, string> = { cliente: 'Dados', entrega: 'Entrega', pagamento: 'Pagamento', aniversario: 'Identificacao', observacoes: 'Revisao' }
  const newIdempotencyKey = () => {
    const bytes = crypto.getRandomValues(new Uint8Array(32))
    return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('')
  }
  const idempotencyKey = useRef('')
  if (!idempotencyKey.current && typeof crypto !== 'undefined') idempotencyKey.current = newIdempotencyKey()
  const clienteKey = `delivery_cliente_dados_${tenantSlug || tenantId}`
  const carrinhoKey = `delivery_carrinho_${tenantSlug || tenantId}`
  const [step, setStep] = useState<'carrinho' | 'cliente' | 'entrega' | 'pagamento' | 'aniversario' | 'observacoes' | 'confirmacao'>('carrinho')

  // Every time the cart is opened it starts on the item list (never on a step left half-way).
  // A just-created order keeps its confirmation screen until the customer closes it.
  useEffect(() => {
    if (!isOpen) return
    setStep(current => current === 'confirmacao' ? current : startAtCustomer ? 'cliente' : 'carrinho')
  }, [isOpen, startAtCustomer])
  useEffect(()=>{if(!isOpen)return;const previous=document.activeElement as HTMLElement|null;const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose();const d=document.querySelector<HTMLElement>('.wd-checkout-dialog');if(d)keepFocusInside(d,e)};document.addEventListener('keydown',onKey);requestAnimationFrame(()=>document.querySelector<HTMLElement>('.wd-checkout-dialog button, .wd-checkout-dialog input')?.focus());return()=>{document.removeEventListener('keydown',onKey);previous?.focus()}},[isOpen,onClose])

  const [cliente, setCliente] = useState<ClienteLocal>(perfilVazio)

  useEffect(() => {
    setCliente(perfilVazio)
  }, [clienteKey])

  // Bairro selecionado
  const [bairroSelecionado, setBairroSelecionado] = useState<EnderecoEntrega | null>(null)

  useEffect(() => {
    if (!cliente.bairro || bairroSelecionado) return
    const correspondente = enderecos.find((item) => item.bairro === cliente.bairro)
    if (correspondente) setBairroSelecionado(correspondente)
  }, [cliente.bairro, bairroSelecionado, enderecos])

  // Forma única de pagamento selecionada
  const [formasPagamentoSelecionadas, setFormasPagamentoSelecionadas] = useState<{ forma: string; valor: number }[]>([])

  // Troco para
  const [trocoPara, setTrocoPara] = useState('')
  const [precisaTroco, setPrecisaTroco] = useState(false)

  // Cupom
  const [cupomCodigo, setCupomCodigo] = useState('')
  const [cupomAplicado, setCupomAplicado] = useState<{ tipo: 'percentual' | 'fixo', valor: number, desconto: number } | null>(null)
  const [cupomLoading, setCupomLoading] = useState(false)
  const [cupomErro, setCupomErro] = useState('')

  // Observação geral do pedido
  const [observacaoPedido, setObservacaoPedido] = useState('')

  useEffect(()=>{
    if(!enderecoAtual)return
    setCliente(c=>({...c,...enderecoAtual}))
    setBairroSelecionado(enderecos.find(e=>e.bairro===enderecoAtual.bairro)||null)
  },[enderecoAtual, enderecos])
  // Carregar carrinho do localStorage
  const [carrinhoLocal, setCarrinhoLocal] = useState<CartItem[]>(itens)

  function alterarTelefone(value: string) {
    const whatsapp = formatPhone(value)
    const telefone = digitosTelefone(whatsapp)
    if (telefone === digitosTelefone(cliente.whatsapp)) return
    setBairroSelecionado(null)

    const semAutopreenchimento = cliente.accessToken
      ? { ...perfilVazio, whatsapp }
      : { ...cliente, whatsapp }
    if (telefone.length >= 10) {
      for (const key of [clienteKey, clienteKey + ':' + telefone, 'delivery_cliente_dados']) {
        try {
          const saved = JSON.parse(localStorage.getItem(key) || 'null')
          if (saved?.tenantSlug === tenantSlug && typeof saved.whatsapp === 'string'
            && typeof saved.nome === 'string' && saved.nome.trim()
            && saved.accessToken && digitosTelefone(saved.whatsapp) === telefone) {
            setCliente({ ...perfilVazio, ...saved, whatsapp, confirmado:false, cotacao:undefined, taxa_km:undefined, ...enderecoAtual })
            return
          }
        } catch { /* dados locais inválidos são ignorados */ }
      }
    }
    setCliente(semAutopreenchimento)
  }

  // Sync carrinho local com props
  useEffect(() => {
    setCarrinhoLocal(itens)
  }, [itens])

  // Cálculos
  const subtotal = useMemo(() => {
    return carrinhoLocal.reduce((acc, item) => {
      const complementosTotal = item.complementos.reduce((sum, c) => sum + (c.valor * c.quantidade), 0)
      const variantePreco = item.variante_preco || 0
      return acc + ((item.valor_unitario + variantePreco + complementosTotal) * item.quantidade)
    }, 0)
  }, [carrinhoLocal])



  const taxaKm = cliente.confirmado ? Number(cliente.taxa_km||0) : 0
  const taxaEntrega = entregaConfig?.metodo === 'km' ? taxaKm : (bairroSelecionado?.taxa || 0)
  const tipoRecebimento = modoMesa ? 'mesa' : (cliente.tipo_recebimento || 'delivery')
  const taxaEntregaAplicada = tipoRecebimento === 'delivery' ? taxaEntrega : 0
  const descontoCupom = cupomAplicado?.desconto || 0
  const [saldoCashback,setSaldoCashback]=useState(0)
  const [cashbackAtivo,setCashbackAtivo]=useState(false)
  const [usarCashback,setUsarCashback]=useState(false)
  const [valorCashback,setValorCashback]=useState('')
  const [cashbackCarregando,setCashbackCarregando]=useState(false)
  useEffect(()=>{
    if(!isOpen||step!=='pagamento'||!cliente.accessToken||!tenantSlug||modoMesa){setSaldoCashback(0);setCashbackAtivo(false);setUsarCashback(false);return}
    let cancelled=false
    setCashbackCarregando(true)
    fetch('/api/clientes/public?tenant_slug='+encodeURIComponent(tenantSlug),{headers:{Authorization:'Bearer '+cliente.accessToken},cache:'no-store'})
      .then(r=>r.ok?r.json():null).then(d=>{if(!cancelled){setSaldoCashback(Number(d?.cashback?.saldo)||0);setCashbackAtivo(d?.cashback?.ativo===true)}})
      .catch(()=>{if(!cancelled){setSaldoCashback(0);setCashbackAtivo(false)}})
      .finally(()=>{if(!cancelled)setCashbackCarregando(false)})
    return()=>{cancelled=true}
  },[isOpen,step,cliente.accessToken,tenantSlug,modoMesa])
  const totalAntesCashback = Math.max(0,subtotal+taxaEntregaAplicada-descontoCupom)
  const cashbackUsado = usarCashback&&cashbackAtivo ? Math.round(Math.min(totalAntesCashback,saldoCashback,Math.max(0,Number(valorCashback.replace(',','.'))||0))*100)/100 : 0
  const total = Math.max(0,Math.round((totalAntesCashback-cashbackUsado)*100)/100)

  const totalItens = carrinhoLocal.reduce((acc, item) => acc + item.quantidade, 0)

  // Calcula tempo de preparo
  const tempoPreparo = carrinhoLocal.reduce((max, item) => {
    const t = item.tempo_preparo_min || 30
    return Math.max(max, t)
  }, 0)

  const tempoEntrega = bairroSelecionado?.prazo_min || bairroSelecionado?.tempo_entrega_min || 15
  const tempoTotal = tempoPreparo + tempoEntrega

  function formatFaixaTempo(min: number): string {
    if (min <= 0) return ''
    const minFaixa = Math.max(5, Math.round(min * 0.9))
    const maxFaixa = Math.round(min * 1.2)
    if (minFaixa === maxFaixa) return `${minFaixa} min`
    return `${minFaixa}-${maxFaixa} min`
  }

  // ============================================================
  // VALIDAÇÕES
  // ============================================================
  const validarCliente = () => {
    if (!cliente.nome.trim()) return 'Informe seu nome'
    const digitosWhats = (cliente.whatsapp || '').replace(/\D/g, '')
    if (modoMesa ? digitosWhats.length > 0 && digitosWhats.length < 10 : digitosWhats.length < 10) return 'Informe um WhatsApp válido'
    if (cliente.cpf && !validCpf(cliente.cpf)) return 'Informe um CPF válido ou deixe o campo vazio'
    return null
  }

  const validarEntrega = () => {
    if (tipoRecebimento === 'retirada') return null
    if (!cliente.endereco.trim()) return 'Informe o endereço de entrega'
    if(!cliente.numero.trim()||!cliente.bairro.trim()) return 'Informe o número e o bairro'
    if(!cliente.confirmado||cliente.latitude==null||cliente.longitude==null)return 'Confirme o ponto de entrega no mapa'
    if (entregaConfig?.metodo === 'km') {
      if(!cliente.cotacao || cliente.cotacao.ate<Date.now())return 'Atualize o frete confirmando o ponto novamente'
    } else if (!bairroSelecionado) return 'Selecione o bairro de entrega'
    return null
  }

  const podeFinalizar = () => {
    if (carrinhoLocal.length === 0) return false
    if (formasPagamentoSelecionadas.length !== 1) return false
    // Validar que a soma dos valores >= total
    const totalPago = formasPagamentoSelecionadas.reduce((sum, fp) => sum + fp.valor, 0)
    if (totalPago < total) return false
    if (precisaTroco && !trocoPara) return false
    if (valorMinimoPedido > 0 && Math.round(subtotal * 100) < Math.round(valorMinimoPedido * 100)) return false
    return true
  }

  // ============================================================
  // APLIACR CUPOM
  // ============================================================
  const aplicarCupom = async () => {
    if (!cupomCodigo.trim()) return
    setCupomLoading(true)
    setCupomErro('')

    try {
      const res = await fetch(`/api/cupom/validar?tenant=${tenantId}&codigo=${cupomCodigo.trim()}&valor=${subtotal}`)
      const data = await res.json()

      if (!res.ok || !data.valido) {
        setCupomErro(data.mensagem || 'Cupom inválido')
        setCupomAplicado(null)
        return
      }

      const desconto = data.tipo === 'percentual'
        ? subtotal * (data.valor / 100)
        : Math.min(data.valor, subtotal)

      setCupomAplicado({ tipo: data.tipo, valor: data.valor, desconto })
    } catch {
      setCupomErro('Erro ao validar cupom')
    } finally {
      setCupomLoading(false)
    }
  }

  // Atualiza o valor da única forma de pagamento ao mudar o total.
  useEffect(() => {
    setFormasPagamentoSelecionadas(prev => prev.length === 1 && Math.abs(prev[0].valor - total) > 0.01
      ? [{ ...prev[0], valor: total }] : prev)
  }, [total])

  // ============================================================
  // FINALIZAR PEDIDO
  // ============================================================
  const [finalizando, setFinalizando] = useState(false)
  const [pedidoFinalizado, setPedidoFinalizado] = useState<any>(null)
  const [erroFinalizar, setErroFinalizar] = useState('')

  const finalizarPedido = async () => {
    if (!podeFinalizar()) return
    setFinalizando(true)
    setErroFinalizar('')

    try {
      let accessToken = cliente.accessToken
      if (!accessToken) {
        const bytes = crypto.getRandomValues(new Uint8Array(32))
        accessToken = Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('')
        setCliente((current: ClienteLocal) => ({ ...current, accessToken }))
      }
      const pedidoPayload = {
        tenant_slug: tenantSlug,
        cliente_nome: cliente.nome,
        cliente_whatsapp: cliente.whatsapp,
        itens: carrinhoLocal.map(item => ({
          produto_id: item.produto_id,
          nome: item.nome,
          quantidade: item.quantidade,
          valor_unitario: item.valor_unitario,
          variante_id: item.variante_id || null,
          variante_nome: item.variante_nome || null,
          complementos: item.complementos,
          sabores_quantidade: item.sabores_quantidade,
          observacao: item.observacao || '',
          pontos: item.pontos || 0,
        })),
        valor_subtotal: subtotal,
        taxa_entrega: taxaEntregaAplicada,
        valor_desconto: descontoCupom + cashbackUsado,
        cashback_usado: cashbackUsado,
        valor_total: total,
        // Forma única de pagamento
        formas_pagamento: formasPagamentoSelecionadas.map(fp => ({
          forma: fp.forma,
          valor: fp.valor
        })),
        troco_para: precisaTroco && trocoPara ? parseFloat(trocoPara) : null,
        bairro_entrega: tipoRecebimento==='delivery'?cliente.bairro:'',
        ponto_confirmado: cliente.confirmado, cotacao:cliente.cotacao,
        taxa_bairro: taxaEntregaAplicada,
        endereco_entrega: cliente.endereco,
        numero_entrega: cliente.numero,
        complemento_entrega: cliente.complemento,
        cliente_latitude: cliente.latitude ?? null,
        cliente_longitude: cliente.longitude ?? null,
        tipo_entrega: tipoRecebimento,
        mesa_token: mesa?.token || null,
        cliente_aniversario: cliente.aniversario ? birthdayToIso(cliente.aniversario) : null,
        cliente_cpf: cliente.cpf || null,
        cliente_access_token: accessToken,
        observacoes: observacaoPedido,
        cupom_aplicado: cupomAplicado ? cupomCodigo.trim().toUpperCase() : null,
        tempo_estimado_min: tempoTotal,
      }

      const pedidoRes = await fetch('/api/pedidos/public', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey.current },
        body: JSON.stringify(pedidoPayload),
      })

      if (!pedidoRes.ok) {
        const erroData = await pedidoRes.json()
        throw new Error(erroData.error || 'Erro ao criar pedido')
      }

      const pedido = await pedidoRes.json()
      const telefone = digitosTelefone(cliente.whatsapp)
      if (telefone.length >= 10) {
        const perfil = { ...cliente, accessToken, tenantSlug, confirmado:false, cotacao:undefined, taxa_km:undefined }
        try {
          localStorage.setItem(clienteKey + ':' + telefone, JSON.stringify(perfil))
          localStorage.setItem(clienteKey, JSON.stringify(perfil))
        } catch { /* armazenamento local indisponível */ }
        onClienteCadastrado?.(perfil)
      }
      // NÃO processamos pagamento aqui - o cliente seleciona a forma e conversa com o lojista via WhatsApp
      setPedidoFinalizado(pedido)
      setStep('confirmacao')
      onPedidoCriado?.(pedido)
      idempotencyKey.current = newIdempotencyKey()

    } catch (err: any) {
      setErroFinalizar(err.message || 'Erro ao finalizar pedido')
    } finally {
      setFinalizando(false)
    }
  }

  // ============================================================
  // ENVIAR WHATSAPP
  // ============================================================
  function enviarWhatsApp(pedido?: any) {
    // Formatar forma única para exibição
    const pagamentosTexto = formasPagamentoSelecionadas
      .map(fp => {
        const formaNome = formasPagamento.find(f => f.id === fp.forma)?.nome || fp.forma
        return `${formaNome}: ${formatCurrency(fp.valor)}`
      })
      .join(', ')

    const mensagemUnificada = gerarMensagemWhatsApp({
      pedidoId: pedido?.id || String(Date.now()),
      pedidoCodigo: pedido?.codigo || null,
      tenantSlug,
      tenantNome, clienteNome: cliente.nome,
      clienteWhatsapp: cliente.whatsapp,
      itens: carrinhoLocal.map(item => ({ nome: item.nome, quantidade: item.quantidade,
        valor_unitario: item.valor_unitario + (item.variante_preco || 0), variante_nome: item.variante_nome,
        complementos: item.complementos, observacao: item.observacao })),
      subtotal, taxaEntrega: taxaEntregaAplicada, desconto: pedido?.valor_desconto ?? descontoCupom,
      total: pedido?.valor_total ?? total, formaPagamento: pagamentosTexto,
      trocoPara: precisaTroco && trocoPara ? Number(trocoPara) : undefined,
      endereco: tipoRecebimento === 'retirada' ? tenantEndereco : cliente.endereco,
      numero: tipoRecebimento === 'retirada' ? '' : cliente.numero,
      complemento: tipoRecebimento === 'retirada' ? undefined : cliente.complemento,
      bairro: tipoRecebimento === 'retirada' ? '' : cliente.bairro,
      observacoes: observacaoPedido, tipoEntrega: tipoRecebimento === 'mesa' ? 'retirada' : tipoRecebimento,
    })
    const telefoneUnificado = tenantTelefone?.replace(/\D/g, '') || ''
    window.open(`https://wa.me/55${telefoneUnificado}?text=${encodeURIComponent(mensagemUnificada)}`, '_blank')
    onLimparCarrinho()
    localStorage.removeItem(carrinhoKey)
    return
  }

  // ============================================================
  // RENDER
  // ============================================================
  if (!isOpen) return null

  // TELA DE CONFIRMAÇÃO
  if (step === 'confirmacao') {
    return (
      <ModalConfirmacao
        pedido={pedidoFinalizado}
        cliente={cliente}
        total={total}
        tempoTotal={tempoTotal}
        tenantNome={tenantNome}
        mesa={mesa}
        onFechar={() => {
          setStep('carrinho')
          onLimparCarrinho()
          onClose()
          setPedidoFinalizado(null)
          // Mantém o cadastro local do cliente para a próxima compra.
          setBairroSelecionado(null)
          setFormasPagamentoSelecionadas([])
          setCupomAplicado(null)
          setObservacaoPedido('')
        }}
        onEnviarWhatsApp={() => enviarWhatsApp(pedidoFinalizado)}
      />
    )
  }

  return (
    <>
      <div aria-hidden="true" className="fixed inset-0 bg-black/50 z-[49]" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label="Finalização do pedido" className="wd-checkout-dialog wd-overlay fixed right-0 top-0 bottom-0 w-full max-w-md z-50 shadow-2xl flex flex-col animate-slide-in md:inset-auto md:left-1/2 md:top-1/2 md:-translate-x-1/2 md:-translate-y-1/2 md:w-full md:max-w-2xl md:max-h-[90vh] md:rounded-3xl md:overflow-hidden">
        {/* Header */}
        <div className="wd-overlay-header flex items-center justify-between p-4 border-b">
          <div className="flex items-center gap-2">
            {step !== 'carrinho' && (
              <button onClick={() => {
                if (step === 'entrega') setStep('cliente')
                else if (step === 'pagamento') setStep(modoMesa ? 'cliente' : 'entrega')
                else if (step === 'aniversario') setStep('pagamento')
                else if (step === 'observacoes') setStep('aniversario')
                else if (step === 'cliente') setStep('carrinho')
              }} className="p-1.5 hover:bg-gray-100 rounded-full">
                <ChevronDown className="w-5 h-5 rotate-90" />
              </button>
            )}
            <h2 className="font-bold text-lg">
              {step === 'carrinho' ? 'Seu Pedido' :
               step === 'cliente' ? 'Seus Dados' :
               step === 'entrega' ? 'Entrega' :
               step === 'pagamento' ? 'Pagamento' :
               step === 'aniversario' ? 'Aniversario' : 'Observacoes'}
            </h2>
          </div>
          <button onClick={onClose} aria-label="Fechar finalização" className="p-2 hover:bg-gray-100 rounded-full">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Progress */}
        {step !== 'carrinho' && (
          <div className="wd-progress px-4 py-2 border-b flex items-center gap-2 overflow-x-auto text-xs" aria-label="Progresso do pedido">{etapasCheckout.map((id,i)=>{const atual=etapasCheckout.indexOf(step);return <span key={id} className={`whitespace-nowrap ${i===atual?'font-bold':''}`} aria-current={i===atual?'step':undefined}>{i<atual?'✓ ':''}{rotulosEtapa[id]}{i<etapasCheckout.length-1?' →':''}</span>})}</div>
        )}

        {/* Content */}
        <div className="flex-1 overflow-y-auto">
          {step === 'carrinho' && (
            <CarrinhoView
              itens={carrinhoLocal}
              onUpdateQuantity={onUpdateQuantity}
              onRemoveItem={onRemoveItem}
              onEditItem={onEditItem}
              onContinuar={() => {
                if (carrinhoLocal.length === 0 || (valorMinimoPedido > 0 && Math.round(subtotal * 100) < Math.round(valorMinimoPedido * 100))) return
                setStep('cliente')
              }}
              onAdicionarMais={onClose}
              valorMinimoPedido={valorMinimoPedido}
              subtotal={subtotal}
            />
          )}

          {step === 'cliente' && (
            <ClienteView
              cliente={cliente}
              setCliente={setCliente}
              onTelefoneChange={alterarTelefone}
              onContinuar={() => {
                const erro = validarCliente()
                if (erro) { alert(erro); return }
                setStep(modoMesa ? 'pagamento' : 'entrega')
              }}
              modoMesa={modoMesa}
            />
          )}

          {step === 'entrega' && (
            <EntregaView
              cliente={cliente}
              setCliente={setCliente}
              bairroSelecionado={bairroSelecionado}
              setBairroSelecionado={setBairroSelecionado}
              enderecos={enderecos}
              taxaEntrega={taxaEntrega}
              tenantEndereco={tenantEndereco}
              entregaConfig={entregaConfig}
              tenantSlug={tenantSlug}
              onContinuar={() => {
                const erro = validarEntrega()
                if (erro) { alert(erro); return }
                setStep('pagamento')
              }}
            />
          )}

          {step === 'pagamento' && (
            <PagamentoView
              avisoVirtual={entregaConfig?.avisoPagamento}
              formasPagamento={formasPagamento}
              formasSelecionadas={formasPagamentoSelecionadas}
              setFormasSelecionadas={setFormasPagamentoSelecionadas}
              trocoPara={trocoPara}
              setTrocoPara={setTrocoPara}
              precisaTroco={precisaTroco}
              setPrecisaTroco={setPrecisaTroco}
              total={total}
              saldoCashback={saldoCashback}
              cashbackAtivo={cashbackAtivo}
              cashbackCarregando={cashbackCarregando}
              usarCashback={usarCashback}
              setUsarCashback={setUsarCashback}
              valorCashback={valorCashback}
              setValorCashback={setValorCashback}
              cashbackUsado={cashbackUsado}
              cupomCodigo={cupomCodigo}
              setCupomCodigo={setCupomCodigo}
              cupomAplicado={cupomAplicado}
              setCupomAplicado={setCupomAplicado}
              cupomErro={cupomErro}
              setCupomErro={setCupomErro}
              cupomLoading={cupomLoading}
              onAplicarCupom={aplicarCupom}
              observacaoPedido={observacaoPedido}
              setObservacaoPedido={setObservacaoPedido}
              subtotal={subtotal}
              taxaEntrega={taxaEntregaAplicada}
              descontoCupom={descontoCupom}
              onContinuar={() => {
                if (formasPagamentoSelecionadas.length !== 1) { alert('Selecione uma única forma de pagamento'); return }
                const totalPago = formasPagamentoSelecionadas.reduce((sum, fp) => sum + fp.valor, 0)
                if (totalPago < total) { alert('A soma dos valores pagos deve ser maior ou igual ao total'); return }
                if (precisaTroco && !trocoPara) { alert('Informe o valor para troco'); return }
                setStep('aniversario')
              }}
            />
          )}
          {step === 'aniversario' && (
            <AniversarioView
              cliente={cliente}
              setCliente={setCliente}
              onContinuar={() => setStep('observacoes')}
            />
          )}
          {step === 'observacoes' && (
            <ObservacoesView observacaoPedido={observacaoPedido} setObservacaoPedido={setObservacaoPedido} itens={carrinhoLocal} subtotal={subtotal} taxaEntrega={taxaEntregaAplicada} desconto={descontoCupom} total={total} />
          )}
        </div>

        {/* Footer */}
        {step === 'observacoes' && (
          <div className="wd-overlay-footer border-t p-4 space-y-3">
            <div className="flex justify-between items-center">
              <span className="text-sm text-gray-600">Total</span>
              <span className="wd-accent-text font-bold text-xl">{formatCurrency(total)}</span>
            </div>

            {tempoTotal > 0 && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200">
                <Clock className="w-4 h-4 text-amber-600" />
                <span className="text-sm text-amber-800">
                  Pronto em <strong>{formatFaixaTempo(tempoTotal)}</strong>
                </span>
              </div>
            )}

            {erroFinalizar && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
                {erroFinalizar}
              </div>
            )}

            <button type="button" onClick={onClose} className="wd-secondary-action w-full py-3 rounded-2xl font-semibold border-2">
                Adicionar outro produto
            </button>
            <button
              onClick={finalizarPedido}
              disabled={!podeFinalizar() || finalizando}
              className="w-full py-4 rounded-2xl font-bold text-white flex items-center justify-center gap-2 text-lg disabled:opacity-50"
              style={{
                background: podeFinalizar() ? 'var(--cardapio-button)' : '#9CA3AF',
                boxShadow: podeFinalizar() ? '0 0 0 4px rgba(34,197,94,.25), 0 8px 24px -8px rgba(22,163,74,.5)' : 'none',
              }}
            >
              {finalizando ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Processando...
                </>
              ) : (
                <>
                  <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
                  </svg>
                  Finalizar Pedido
                </>
              )}
            </button>
          </div>
        )}
      </div>

      <style jsx>{`
        @keyframes slide-in {
          from { transform: translateX(100%); }
          to { transform: translateX(0); }
        }
        .animate-slide-in {
          animation: slide-in 0.3s ease-out;
        }
      `}</style>
    </>
  )
}

// ============================================================
// SUB-VIEWS
// ============================================================

function CarrinhoView({ itens, onUpdateQuantity, onRemoveItem, onEditItem, onContinuar, onAdicionarMais, valorMinimoPedido, subtotal }: any) {
  if (itens.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="text-center py-12 text-gray-500">
          <ShoppingCart className="w-16 h-16 mx-auto mb-4 opacity-30" />
          <p className="font-medium">Carrinho vazio</p>
          <p className="text-sm mt-1">Adicione itens do cardápio</p>
        </div>
      </div>
    )
  }

  return (
    <div className="p-4 space-y-4">
      {itens.map((item: any) => {
        const subTotal = (
          (item.valor_unitario + (item.variante_preco || 0) +
            item.complementos.reduce((s: number, c: any) => s + c.valor * c.quantidade, 0)) *
          item.quantidade
        )

        return (
          <div key={item.id} className="wd-panel rounded-xl p-3">
            <div className="flex justify-between items-start">
              <div className="flex-1">
                <h3 className="font-semibold">{item.nome}</h3>
                {item.variante_nome && <p className="text-sm text-gray-500">{item.variante_nome}</p>}
                {item.complementos.length > 0 && (
                  <div className="mt-1">
                    {item.complementos.map((c: any) => (
                      <p key={c.id} className="text-xs text-gray-500">{c.tipo === 'sabor' ? flavorLabel(c) : `+ ${c.quantidade}x ${c.nome}`}</p>
                    ))}
                  </div>
                )}
              </div>
              <p className="wd-accent-text font-bold">{formatCurrency(subTotal)}</p>
            </div>

            <div className="flex items-center justify-end gap-2 mt-2">
              {onEditItem && <button onClick={() => onEditItem(item)} className="px-2 py-1 text-xs font-medium text-green-700">Editar</button>}
              <button
                onClick={() => {
                  if (item.quantidade <= 1) onRemoveItem(item.id)
                  else onUpdateQuantity(item.id, item.quantidade - 1)
                }}
                className="p-1.5 bg-white rounded-full border hover:bg-gray-100"
              >
                {item.quantidade <= 1 ? <Trash2 className="w-4 h-4 text-red-500" /> : <Minus className="w-4 h-4" />}
              </button>
              <span className="font-semibold w-8 text-center">{item.quantidade}</span>
              <button
                onClick={() => onUpdateQuantity(item.id, item.quantidade + 1)}
                className="p-1.5 bg-white rounded-full border hover:bg-gray-100"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>
        )
      })}

      {valorMinimoPedido > 0 && Math.round(subtotal * 100) < Math.round(valorMinimoPedido * 100) && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm">
          <AlertCircle className="w-4 h-4 inline mr-2" />
          Pedido mínimo: {formatCurrency(valorMinimoPedido)}. Faltam {formatCurrency(Math.max(0, Math.round((valorMinimoPedido - subtotal) * 100) / 100))} em produtos para continuar.
        </div>
      )}

      <button
        onClick={onContinuar}
        disabled={valorMinimoPedido > 0 && Math.round(subtotal * 100) < Math.round(valorMinimoPedido * 100)}
        className="w-full py-4 rounded-2xl font-bold text-white text-lg disabled:opacity-50 disabled:cursor-not-allowed"
        style={{
          background: 'var(--cardapio-button)',
          boxShadow: '0 8px 24px -8px rgba(22,163,74,.5)',
        }}
      >
        Finalizar pedido
      </button>
      {onAdicionarMais && (
        <button type="button" onClick={onAdicionarMais} className="wd-secondary-action w-full py-3 rounded-2xl font-semibold border-2">
          Adicionar mais itens
        </button>
      )}
    </div>
  )
}

function ClienteView({ cliente, setCliente, onTelefoneChange, onContinuar, modoMesa = false }: any) {
  return (
    <div className="p-4 space-y-4">
      <p className="text-sm text-gray-600 mb-4">{modoMesa ? 'Seu nome para identificarmos seu pedido na mesa' : 'Seus dados para contato e identificação'}</p>

      <div>
        <label className="block text-sm font-medium mb-1.5">{modoMesa ? 'WhatsApp (opcional)' : 'WhatsApp *'}</label>
        <div className="relative">
          <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
          <input
            type="tel"
            value={cliente.whatsapp}
            onChange={(e) => onTelefoneChange(e.target.value)}
            placeholder="(11) 99999-9999"
            className="w-full pl-10 py-3 border rounded-xl focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none"
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium mb-1.5">Nome completo *</label>
        <div className="relative">
          <User className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
          <input
            type="text"
            value={cliente.nome}
            onChange={(e) => setCliente({ ...cliente, nome: e.target.value })}
            placeholder="Seu nome"
            className="w-full pl-10 py-3 border rounded-xl focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none"
          />
        </div>
      </div>

      <button
        onClick={onContinuar}
        className="w-full py-4 rounded-2xl font-bold text-white text-lg"
        style={{ background: 'var(--cardapio-button)' }}
      >
        Continuar
      </button>
    </div>
  )
}

function AniversarioView({ cliente, setCliente, onContinuar }: any) {
  const handleContinuar = () => {
    if (cliente.aniversario && !isValidBirthday(cliente.aniversario)) {
      alert('Informe uma data válida no formato DD/MM/AAAA ou deixe vazio')
      return
    }
    if (cliente.cpf && !validCpf(cliente.cpf)) {
      alert('Informe um CPF válido ou deixe vazio')
      return
    }
    onContinuar()
  }

  return (
    <div className="p-4 space-y-4">
      <div>
        <label className="block text-sm font-medium mb-1.5">Data de aniversário <span className="font-normal text-gray-500">— opcional</span></label>
        <div className="relative">
          <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
          <input type="text" inputMode="numeric" value={cliente.aniversario} onChange={(e) => setCliente({...cliente,aniversario:formatBirthdayInput(e.target.value)})} placeholder="DD/MM/AAAA" maxLength={10} autoComplete="bday" aria-label="Data de nascimento opcional no formato dia, mês e ano" className="w-full pl-10 py-3 border rounded-xl outline-none" />
        </div>
        <p className="text-xs text-gray-500 mt-1">Use DD/MM/AAAA ou deixe em branco.</p>
      </div>
      <div><label className="block text-sm font-medium mb-1.5">CPF — opcional</label><input inputMode="numeric" value={formatCpf(cliente.cpf||'')} onChange={e=>setCliente({...cliente,cpf:normalizeCpf(e.target.value)})} placeholder="CPF — opcional" maxLength={14} className="w-full py-3 px-4 border rounded-xl outline-none"/></div>
      <button type="button" onClick={handleContinuar} className="wd-primary-action w-full py-4 rounded-2xl text-white font-bold text-lg">Continuar</button>
      <button type="button" onClick={()=>{setCliente({...cliente,aniversario:'',cpf:''});onContinuar()}} className="w-full py-2 text-sm font-semibold text-gray-600 hover:text-gray-900">Pular esta etapa</button>
    </div>
  )
}

export function EntregaView({ somenteEndereco=false, cliente, setCliente, bairroSelecionado, setBairroSelecionado, enderecos, taxaEntrega, tenantEndereco, entregaConfig, tenantSlug, onContinuar }: any) {
  const [mostrarBairros, setMostrarBairros] = useState(false)
  const [buscaBairro, setBuscaBairro] = useState('')
  const bairrosFiltrados = useMemo(
    () => (enderecos || []).filter((end: any) =>
      (end.bairro || '').toLowerCase().includes(buscaBairro.toLowerCase())
    ),
    [enderecos, buscaBairro]
  )
  const [routeError,setRouteError]=useState('')
  const [busy,setBusy]=useState(false)
  const [sugestoes,setSugestoes]=useState<any[]>([])
  const [movendo,setMovendo]=useState(false)
  const areas:string[]=Array.isArray(entregaConfig?.km?.areas)?entregaConfig.km.areas:[]
  const km=entregaConfig?.metodo==='km'
  const completo=Boolean(cliente.endereco?.trim()&&cliente.numero?.trim()&&cliente.bairro?.trim()&&(km?(!areas.length||areas.includes(cliente.bairro)):bairroSelecionado))
  const alterar=(patch:any)=>{
    setRouteError('')
    setSugestoes([])
    setCliente((c:any)=>({...c,...patch,confirmado:false,cotacao:undefined,taxa_km:undefined}))
  }
  async function consultar(action:'search'|'route'){
    if(!completo)return setRouteError('Preencha rua, número e bairro.')
    setBusy(true);setRouteError('')
    try{
      const res=await fetch('/api/mapbox/public',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        tenant_slug:tenantSlug,action,...(action==='search'?{bairro:cliente.bairro,query:[cliente.endereco,cliente.numero,areas.length?cliente.bairro.split(' • ')[0]:cliente.bairro].join(', ')}:{latitude:cliente.latitude,longitude:cliente.longitude})
      })})
      const b=await res.json()
      if(action==='search'){
        if(!b.suggestions?.length)throw new Error('Endereço não localizado. Use o GPS ou ajuste o mapa manualmente.')
        setSugestoes(b.suggestions)
      }else{
        if(!res.ok||!b.cotacao)throw new Error(b.error||'Não foi possível calcular o frete.')
        setCliente((c:any)=>c.latitude===cliente.latitude&&c.longitude===cliente.longitude&&c.endereco===cliente.endereco&&c.numero===cliente.numero&&c.bairro===cliente.bairro?{...c,confirmado:true,cotacao:b.cotacao,taxa_km:b.taxa}:c)
      }
    }catch(err){setRouteError(err instanceof Error?err.message:'Tente novamente.')}
    finally{setBusy(false)}
  }





  return (
    <div className="p-4 space-y-4">
      {!somenteEndereco&&<div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setCliente({ ...cliente, tipo_recebimento: 'delivery' })} className={`wd-option p-3 rounded-xl border-2 font-semibold ${(cliente.tipo_recebimento || 'delivery') === 'delivery' ? 'wd-option-selected' : ''}`}>Entrega</button>
        <button type="button" onClick={() => setCliente({ ...cliente, tipo_recebimento: 'retirada' })} className={`wd-option p-3 rounded-xl border-2 font-semibold ${cliente.tipo_recebimento === 'retirada' ? 'wd-option-selected' : ''}`}>Retirada</button>
      </div>}
      {cliente.tipo_recebimento === 'retirada' && (
        <div className="wd-panel p-4 rounded-xl border">
          <p className="font-semibold">Endereco para retirada</p>
          <p className="wd-muted text-sm mt-1">{tenantEndereco || 'Consulte o endereco com a loja pelo WhatsApp.'}</p>
        </div>
      )}
      {cliente.tipo_recebimento !== 'retirada' && <div className="space-y-4">
      <p className="text-sm text-gray-600 mb-4">Endereço de entrega</p>

      <div>
        <label className="block text-sm font-medium mb-1.5">Rua *</label>
        <div className="relative">
          <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
          <input
            type="text"
            value={cliente.endereco}
            onChange={e=>alterar({endereco:e.target.value})}
            placeholder="Nome da rua" required
            className="w-full pl-10 py-3 border rounded-xl focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none"
          />



        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-medium mb-1.5">Número *</label>
          <input
            type="text"
            value={cliente.numero}
            required onChange={e=>alterar({numero:e.target.value})}
            placeholder="123"
            className="w-full py-3 px-3 border rounded-xl focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none"
          />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1.5">Complemento</label>
          <input
            type="text"
            value={cliente.complemento}
            onChange={(e) => setCliente({ ...cliente, complemento: e.target.value })}
            placeholder="Apto, bloco..."
            className="w-full py-3 px-3 border rounded-xl focus:ring-2 focus:ring-green-500 focus:border-green-500 outline-none"
          />
        </div>
      </div>

      {km&&<label className="block text-sm font-medium">Bairro *{areas.length?<select required className="w-full border p-3 rounded-xl mt-1" value={cliente.bairro||''} onChange={e=>alterar({bairro:e.target.value})}><option value="">Selecione o bairro e a cidade</option>{areas.map(a=><option key={a} value={a}>{a}</option>)}</select>:<input required className="w-full border p-3 rounded-xl mt-1" value={cliente.bairro} onChange={e=>alterar({bairro:e.target.value})} placeholder="Nome do bairro"/>}</label>}

      {entregaConfig?.metodo !== 'km' && <div>
        <label className="block text-sm font-medium mb-1.5">Bairro *</label>
        <button
          onClick={() => setMostrarBairros(!mostrarBairros)}
          className="w-full py-3 px-3 border rounded-xl text-left flex items-center justify-between bg-white"
        >
          <span className={bairroSelecionado ? 'text-gray-900' : 'text-gray-400'}>
            {bairroSelecionado ? `${bairroSelecionado.bairro} (${formatCurrency(bairroSelecionado.taxa)})` : 'Selecione o bairro'}
          </span>
          <ChevronDown className={`w-5 h-5 text-gray-400 transition-transform ${mostrarBairros ? 'rotate-180' : ''}`} />
        </button>

        {mostrarBairros && (
          <div className="mt-2 border rounded-xl overflow-hidden">
            {/* Barra de pesquisa */}
            <div className="relative border-b">
              <input
                type="text"
                value={buscaBairro}
                onChange={(e) => setBuscaBairro(e.target.value)}
                placeholder="Buscar bairro…"
                className="w-full py-2.5 pl-3 pr-10 outline-none text-sm bg-white"
              />
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
            </div>
            <div className="max-h-60 overflow-y-auto">
              {enderecos.length === 0 ? (
                <p className="p-3 text-sm text-gray-500">Nenhum bairro cadastrado</p>
              ) : bairrosFiltrados.length === 0 ? (
                <p className="p-3 text-sm text-gray-500">Nenhum bairro encontrado para “{buscaBairro}”</p>
              ) : (
                bairrosFiltrados.map((end: any) => (
                  <button
                    key={end.id}
                    onClick={() => {
                      setBairroSelecionado(end)
                    alterar({bairro:end.bairro})
                      setMostrarBairros(false)
                      setBuscaBairro('')
                    }}
                    className={`w-full p-3 text-left hover:bg-gray-50 flex justify-between items-center ${
                      bairroSelecionado?.id === end.id ? 'bg-green-50' : ''
                    }`}
                  >
                    <span className="font-medium">{end.bairro}</span>
                    <span className="text-green-600 font-semibold">{formatCurrency(end.taxa)}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>}
      <section className="rounded-2xl border p-3 space-y-3">
        <h3 className="font-semibold">Ponto de entrega *</h3>
        <p className="text-sm">Marque a entrada da casa ou do prédio. A loja usará este ponto para a entrega.</p>
        <button type="button" disabled={busy||!completo} className="w-full border rounded-xl p-3 text-sm font-semibold disabled:opacity-50" onClick={()=>consultar('search')}>Localizar endereço no mapa</button>
        {sugestoes.map(s=><button key={s.id} type="button" className="w-full text-left border-b p-2 text-sm" onClick={()=>{setMovendo(false);alterar({latitude:s.latitude,longitude:s.longitude})}}>{s.label}</button>)}
        <DeliveryMap value={cliente} origin={entregaConfig?.origem} onMove={()=>{setMovendo(true);alterar({})}} onChange={p=>{setMovendo(false);alterar(p)}}/>
        {routeError&&<p role="alert" className="text-sm text-red-600">{routeError}</p>}
        {cliente.confirmado&&<p role="status" className="text-sm font-semibold text-green-700">✓ Local confirmado {km&&cliente.cotacao&&' · '+cliente.cotacao.km.toFixed(2).replace('.',',')+' km · '+formatCurrency(taxaEntrega)}</p>}
        <button type="button" disabled={busy||movendo||cliente.latitude==null||!completo} className="w-full rounded-xl p-3 text-white font-semibold disabled:opacity-50" style={{background:'var(--cardapio-button,#087944)'}} onClick={()=>km?consultar('route'):setCliente({...cliente,confirmado:true})}>{busy?'Consultando…':cliente.confirmado?'Confirmar novamente':km?'Confirmar ponto e calcular frete':'Confirmar ponto de entrega'}</button>
        <p className="text-xs text-gray-500">© openrouteservice by HeiGIT · Dados do OpenStreetMap</p>
      </section>
      {taxaEntrega > 0 && (
        <div className="wd-highlight p-3 rounded-xl border flex justify-between items-center">
          <span>Taxa de entrega</span><span className="wd-accent-text font-bold">{formatCurrency(taxaEntrega)}</span>
        </div>
      )}

      </div>}
      <button
        disabled={somenteEndereco&&(!completo||!cliente.confirmado||busy||movendo)}
        onClick={onContinuar}
        className="w-full py-4 rounded-2xl font-bold text-white text-lg disabled:opacity-40"
        style={{ background: 'var(--cardapio-button,#087944)' }}
      >
        {somenteEndereco?"Salvar endereço":"Continuar"}
      </button>
    </div>
  )
}

function PagamentoView({ avisoVirtual,
  formasPagamento, formasSelecionadas, setFormasSelecionadas,
  trocoPara, setTrocoPara, precisaTroco, setPrecisaTroco, total,
  cupomCodigo, setCupomCodigo, cupomAplicado, setCupomAplicado, cupomErro, setCupomErro, cupomLoading, onAplicarCupom,
  subtotal, taxaEntrega, descontoCupom, saldoCashback, cashbackAtivo, cashbackCarregando, usarCashback, setUsarCashback, valorCashback, setValorCashback, cashbackUsado, onContinuar
}: any) {
  const totalSelecionado = formasSelecionadas.length === 1 ? total : 0
  // Seleção exclusiva: a nova escolha substitui a anterior.
  const toggleFormaPagamento = (formaId: string) => {
    setFormasSelecionadas([{ forma: formaId, valor: total }])
    if (formaId !== 'dinheiro') {
      setPrecisaTroco(false)
      setTrocoPara('')
    }
  }

  // Verificar se tem dinheiro selecionado
  const temDinheiro = formasSelecionadas.some((fp: any) => fp.forma === 'dinheiro')

  return (
    <div className="p-4 space-y-4">
      {avisoVirtual&&<p className="rounded-xl bg-purple-50 p-4 text-center text-sm font-semibold text-purple-950">{avisoVirtual}</p>}
      <p className="text-sm text-gray-600 mb-2">💳 Forma de pagamento</p>
      <p className="text-xs text-gray-500 -mt-2">Selecione apenas uma forma de pagamento</p>

      {/* Seleção exclusiva de pagamento */}
      <div className="space-y-2">
        {formasPagamento.length === 0 ? (
          <p className="text-sm text-gray-500">Nenhuma forma de pagamento cadastrada</p>
        ) : (
          formasPagamento.map((fp: any) => {
            const selecionada = formasSelecionadas.find((fps: any) => fps.forma === fp.id)
            return (
              <div key={fp.id} className="border-2 rounded-xl overflow-hidden transition-all" style={{
                borderColor: selecionada ? '#22c55e' : '#e5e7eb',
                backgroundColor: selecionada ? '#f0fdf4' : 'white'
              }}>
                {/* Indicador de seleção exclusiva */}
                <button
                  onClick={() => toggleFormaPagamento(fp.id)}
                  className="w-full p-4 flex items-center gap-3"
                >
                  <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-colors ${selecionada ? 'bg-green-500 border-green-500' : 'border-gray-300'}`}>
                    {selecionada && <Check className="w-4 h-4 text-white" />}
                  </div>
                  <span className="font-medium">{fp.nome}</span>
                </button>

              </div>
            )
          })
        )}
      </div>

      {/* Resumo dos pagamentos */}
      {formasSelecionadas.length > 0 && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 space-y-2">
          <div className="text-sm font-medium text-blue-800">Pagamentos:</div>
          {formasSelecionadas.map((fp: any) => {
            const formaNome = formasPagamento.find((f: any) => f.id === fp.forma)?.nome || fp.forma
            return (
              <div key={fp.forma} className="flex justify-between text-sm">
                <span className="text-blue-700">{formaNome}</span>
                <span className="font-medium text-blue-900">{formatCurrency(fp.valor)}</span>
              </div>
            )
          })}
          <div className="border-t border-blue-200 pt-2 flex justify-between text-sm">
            <span className="font-medium text-blue-800">Total pago:</span>
            <span className="font-bold text-blue-900">{formatCurrency(totalSelecionado)}</span>
          </div>
          {totalSelecionado > total && (
            <div className="text-sm text-green-600 font-medium">
              ✓ Troco: {formatCurrency(totalSelecionado - total)}
            </div>
          )}
        </div>
      )}

      {/* Troco para (se dinheiro selecionado) */}
      {temDinheiro && (
        <div className="wd-panel mt-4 p-3 rounded-xl">
          <label className="flex items-center gap-2 text-sm font-medium mb-3">
            <input
              type="checkbox"
              checked={precisaTroco}
              onChange={(e) => setPrecisaTroco(e.target.checked)}
              className="w-4 h-4 rounded border-gray-300"
            />
            Precisa de troco?
          </label>
          {precisaTroco && (
            <div className="space-y-2">
              <label className="block text-xs text-gray-500">Para quanto?</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">R$</span>
                <input
                  type="number"
                  value={trocoPara}
                  onChange={(e) => setTrocoPara(e.target.value)}
                  placeholder="Ex: 50,00"
                  className="w-full pl-8 py-3 border rounded-xl focus:ring-2 focus:ring-green-500 outline-none"
                />
              </div>
              {trocoPara && parseFloat(trocoPara) > 0 && (
                <p className="text-sm text-green-600 font-medium">
                  Troco: {formatCurrency(parseFloat(trocoPara) - totalSelecionado)}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Cupom */}
      <div className="mt-4 pt-4 border-t">
        <label className="block text-sm font-medium mb-2">
          <Tag className="w-4 h-4 inline mr-1" />
          Cupom de desconto
        </label>
        {cupomAplicado ? (
          <div className="p-3 rounded-xl bg-green-50 border border-green-200 flex items-center justify-between">
            <div>
              <span className="font-medium text-green-700">{cupomCodigo}</span>
              <span className="text-sm text-green-600 ml-2">
                -{cupomAplicado.tipo === 'percentual' ? `${cupomAplicado.valor}%` : formatCurrency(cupomAplicado.desconto)}
              </span>
            </div>
            <button
              onClick={() => { setCupomAplicado(null); setCupomCodigo('') }}
              className="text-red-500 text-sm"
            >
              Remover
            </button>
          </div>
        ) : (
          <div className="flex gap-2">
            <input
              type="text"
              value={cupomCodigo}
              onChange={(e) => { setCupomCodigo(e.target.value.toUpperCase()); setCupomErro('') }}
              placeholder="Código do cupom"
              className="flex-1 py-3 px-3 border rounded-xl focus:ring-2 focus:ring-green-500 outline-none uppercase"
            />
            <button
              onClick={onAplicarCupom}
              disabled={!cupomCodigo.trim() || cupomLoading}
              className="px-4 py-3 bg-gray-900 text-white rounded-xl font-medium disabled:opacity-50"
            >
              {cupomLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Aplicar'}
            </button>
          </div>
        )}
        {cupomErro && <p className="text-sm text-red-500 mt-1">{cupomErro}</p>}
      </div>

      {cashbackAtivo && <div className="mt-4 border border-green-200 bg-green-50 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-3"><div><p className="font-semibold text-green-900">Meu Cashback</p><p className="text-xs text-green-800">Saldo disponível para usar nesta compra</p></div><strong className="text-green-700">{formatCurrency(saldoCashback)}</strong></div>
        <label className="flex gap-2 items-center text-sm font-medium"><input type="checkbox" checked={usarCashback} onChange={e=>{setUsarCashback(e.target.checked);if(e.target.checked)setValorCashback(String(Math.min(saldoCashback,total+cashbackUsado).toFixed(2)))}} className="size-4 accent-green-600"/>Quero usar meu cashback</label>
        {usarCashback&&<label className="block text-xs font-semibold text-gray-700">Valor a utilizar (R$)<input type="number" min="0" step="0.01" max={saldoCashback} value={valorCashback} onChange={e=>setValorCashback(e.target.value)} className="form-input w-full mt-1"/></label>}
      </div>}
      {cashbackCarregando&&<p className="text-xs text-gray-500 mt-3">Consultando saldo de cashback...</p>}
      {/* Resumo */}
      <div className="mt-4 pt-4 border-t space-y-2">
        <div className="flex justify-between text-sm">
          <span className="text-gray-600">Subtotal</span>
          <span>{formatCurrency(subtotal)}</span>
        </div>
        {taxaEntrega > 0 && (
          <div className="flex justify-between text-sm">
            <span className="text-gray-600">Taxa de entrega</span>
            <span>{formatCurrency(taxaEntrega)}</span>
          </div>
        )}
        {cashbackUsado>0&&<div className="flex justify-between text-sm text-green-700"><span>Cashback utilizado</span><strong>-{formatCurrency(cashbackUsado)}</strong></div>}
        {descontoCupom > 0 && (
          <div className="flex justify-between text-sm text-green-600">
            <span>Desconto</span>
            <span>-{formatCurrency(descontoCupom)}</span>
          </div>
        )}
        <div className="flex justify-between font-bold text-base pt-2 border-t">
          <span>Total do pedido</span>
          <span className="text-green-600">{formatCurrency(total)}</span>
        </div>
      </div>
      <button type="button" onClick={onContinuar} className="wd-primary-action w-full py-4 rounded-2xl text-white font-bold text-lg">Continuar</button>
    </div>
  )
}

function ObservacoesView({ observacaoPedido, setObservacaoPedido, itens, subtotal, taxaEntrega, desconto, total }: any) {
  return <div className="p-4 space-y-4">
    <div><h3 className="font-bold text-lg">Observacoes finais</h3><p className="text-sm text-gray-500">Inclua instruções gerais para a loja antes de concluir.</p></div>
    <textarea value={observacaoPedido} onChange={(e) => setObservacaoPedido(e.target.value)} placeholder="Ex: tocar interfone, enviar guardanapos..." rows={4} className="w-full p-3 border rounded-xl focus:ring-2 focus:ring-green-500 outline-none resize-none" />
    <div className="border rounded-2xl p-4 space-y-3"><h4 className="font-semibold">Resumo do pedido</h4>
      {itens.map((item: CartItem) => <div key={item.id} className="text-sm"><strong>{item.quantidade}x {item.nome}</strong>{item.complementos.length > 0 && <p className="text-gray-500">{item.complementos.map(c => c.tipo === 'sabor' ? flavorLabel(c) : `${c.quantidade}x ${c.nome}`).join(', ')}</p>}</div>)}
      <div className="pt-2 border-t text-sm space-y-1"><div className="flex justify-between"><span>Subtotal</span><span>{formatCurrency(subtotal)}</span></div>{taxaEntrega > 0 && <div className="flex justify-between"><span>Entrega</span><span>{formatCurrency(taxaEntrega)}</span></div>}{desconto > 0 && <div className="flex justify-between text-green-700"><span>Desconto</span><span>-{formatCurrency(desconto)}</span></div>}<div className="flex justify-between font-bold text-base"><span>Total</span><span>{formatCurrency(total)}</span></div></div>
    </div>
  </div>
}

function ModalConfirmacao({ pedido, cliente, total, tempoTotal, tenantNome, mesa, onFechar, onEnviarWhatsApp }: any) {
  return (
    <>
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50" />
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="wd-overlay rounded-3xl w-full max-w-md p-8 text-center animate-slide-in">
          <div className="size-20 mx-auto mb-6 rounded-full flex items-center justify-center bg-green-100">
            <Check className="w-10 h-10 text-green-600" />
          </div>

          <h2 className="text-2xl font-bold mb-2">Pedido Enviado!</h2>
          <p className="text-gray-600 mb-6">
            Seu pedido foi criado e enviado para <strong>{tenantNome || 'a loja'}</strong>.
            <br />{mesa ? `Mesa ${mesa.numero}: é só aguardar. O pagamento é feito no final, com o garçom.` : 'Aguarde a confirmação pelo WhatsApp.'}
          </p>

          <div className="wd-panel rounded-2xl p-4 mb-6 text-left space-y-2">
            <div className="flex justify-between">
              <span className="text-gray-600">Pedido</span>
              <span className="font-bold text-green-600">{pedido?.codigo || `#${pedido?.id?.slice(-6) || '---'}`}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Total</span>
              <span className="font-bold text-green-600 text-lg">{formatCurrency(total)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Tempo estimado</span>
              <span className="font-medium">~{Math.round(tempoTotal * 1.2)} min</span>
            </div>
          </div>

          {/* Pagamento é combinado via WhatsApp com o lojista */}

          {pedido?.contagem_pedidos > 1 && (
            <div className="mb-4 p-3 rounded-2xl bg-gradient-to-r from-green-50 to-yellow-50 border border-green-200">
              <p className="text-sm font-medium text-green-800">
                🎉 Parabéns! Este é seu {pedido.contagem_pedidos}º pedido!
              </p>
            </div>
          )}
          {pedido?.contagem_pedidos === 1 && (
            <div className="mb-4 p-3 rounded-2xl bg-gradient-to-r from-blue-50 to-green-50 border border-blue-200">
              <p className="text-sm font-medium text-blue-800">
                👋 Bem-vindo! Este é seu primeiro pedido na {tenantNome || 'loja'}!
              </p>
            </div>
          )}

          <div className="space-y-3">
            {!mesa && <button
              onClick={onEnviarWhatsApp}
              className="w-full py-4 rounded-2xl font-bold text-white flex items-center justify-center gap-2"
              style={{
                background: 'var(--cardapio-button)',
                boxShadow: '0 8px 24px -8px rgba(22,163,74,.5)',
              }}
            >
              <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24">
                <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
              </svg>
              Enviar via WhatsApp
            </button>}

            <button
              onClick={onFechar}
              className="w-full py-3 text-gray-600 font-medium"
            >
              Fechar
            </button>
          </div>
        </div>
      </div>

      <style jsx>{`
        @keyframes slide-in {
          from { transform: scale(0.9); opacity: 0; }
          to { transform: scale(1); opacity: 1; }
        }
        .animate-slide-in {
          animation: slide-in 0.3s ease-out;
        }
      `}</style>
    </>
  )
}

// ============================================================
// MODAL: SELEÇÃO DE PRODUTO (variantes e complementos)
// ============================================================
interface ProdutoModalProps {
  isOpen: boolean
  onClose: () => void
  produto: any
  variantes: any[]
  complementos: any[]
  listas?: any[]
  onAddToCart: (item: Omit<CartItem, 'id'>) => void
  onGoToCheckout?: () => void
  paletaCor: string
  initialItem?: CartItem | null
  onReplaceItem?: (itemId: string, item: Omit<CartItem, 'id'>) => void
  lojaAberta?: boolean
  saboresAtivo?: boolean
}

export function ProdutoModal({
  isOpen,
  onClose,
  produto,
  variantes,
  complementos,
  listas = [],
  onAddToCart,
  onGoToCheckout,
  paletaCor,
  initialItem,
  onReplaceItem,
  lojaAberta = true,
  saboresAtivo = false,
}: ProdutoModalProps) {
  const [quantidade, setQuantidade] = useState(1)
  const [varianteSelecionada, setVarianteSelecionada] = useState<string | null>(
    variantes.length === 1 ? variantes[0].id : null
  )
  const [complementosSelecionados, setComplementosSelecionados] = useState<{[key: string]: number}>({})
  const [observacao, setObservacao] = useState('')
  const [etapaLista, setEtapaLista] = useState(0)
  const [numeroSabores, setNumeroSabores] = useState<number | null>(null)
  const [montagemConcluida, setMontagemConcluida] = useState(false)

  useEffect(() => {
    if (!isOpen || !produto) return
    setQuantidade(initialItem?.quantidade || 1)
    setVarianteSelecionada(initialItem?.variante_id || (variantes.length === 1 ? variantes[0].id : null))
    setComplementosSelecionados(Object.fromEntries((initialItem?.complementos || []).map(c => [c.id, c.quantidade])))
    setObservacao(initialItem?.observacao || '')
    setEtapaLista(0)
    setNumeroSabores(null)
    setMontagemConcluida(false)
  }, [isOpen, produto, initialItem, variantes])
  useEffect(()=>{if(!isOpen)return;const previous=document.activeElement as HTMLElement|null;const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose();const d=document.querySelector<HTMLElement>('.wd-product-dialog');if(d)keepFocusInside(d,e)};document.addEventListener('keydown',onKey);requestAnimationFrame(()=>document.querySelector<HTMLElement>('.wd-product-dialog button')?.focus());return()=>{document.removeEventListener('keydown',onKey);previous?.focus()}},[isOpen,onClose])

  if (!isOpen || !produto) return null

  const modoSabores = Boolean(produto.sabores_grupo_id)
  const grupoOriginal = listas.find(l => l.id === produto.sabores_grupo_id)
  const grupoSabores = grupoOriginal ? {...grupoOriginal, complementos: (grupoOriginal.complementos || []).filter((c: any) => c.controlar_estoque !== true)} : undefined
  const bloqueado = modoSabores && (!saboresAtivo || !grupoSabores?.complementos?.length || ![2, 3].includes(Number(produto.sabores_maximo)) || variantes.length > 0)
  const escolhendoQuantidade = modoSabores && numeroSabores === null
  const listasMontagem = modoSabores && grupoSabores ? [grupoSabores, ...listas.filter(l => l.id !== grupoSabores.id)] : listas
  const idsSabores = new Set<string>((grupoSabores?.complementos || []).map((c: any) => c.id))
  const selecionadosSabores = complementos.filter(c => idsSabores.has(c.id) && complementosSelecionados[c.id])
  const saboresValidos = !modoSabores || (numeroSabores !== null && selecionadosSabores.length === numeroSabores)
  const snapshotSabores = modoSabores && saboresValidos ? createFlavorSnapshot(selecionadosSabores, produto.sabores_grupo_id, numeroSabores!) : []
  const variante = variantes.find(v => v.id === varianteSelecionada)
  const precoBase = modoSabores ? 0 : chargedProductBase(produto, variante?.preco_adicional)
  const precoComplementos = Object.entries(complementosSelecionados).reduce((acc, [id, qtd]) => {
    if (modoSabores && idsSabores.has(id)) return acc
    const comp = complementos.find(c => c.id === id)
    return acc + Number(comp?.preco || 0) * qtd
  }, 0) + snapshotSabores.reduce((acc, c) => acc + c.valor, 0)
  const total = (precoBase + precoComplementos) * quantidade

  function toggleComplemento(complementoId: string) {
    setComplementosSelecionados(prev => {
      if (prev[complementoId]) {
        const newPrev = { ...prev }
        delete newPrev[complementoId]
        return newPrev
      } else {
        return { ...prev, [complementoId]: 1 }
      }
    })
  }

  const listaAtual = listasMontagem[etapaLista]
  const listaDeSabores = modoSabores && listaAtual?.id === produto.sabores_grupo_id
  // Regra padrão: grátis no topo, depois alfabético
  const listaAtualOrdenada = listaAtual
    ? { ...listaAtual, complementos: ordenarComplementos(listaAtual.complementos || []) }
    : listaAtual
  const quantidadeLista = listaAtualOrdenada?.complementos?.reduce((s: number, c: any) => s + (complementosSelecionados[c.id] || 0), 0) || 0
  const minimoLista = listaDeSabores ? (numeroSabores || 1) : Number(listaAtualOrdenada?.qtd_minima ?? (listaAtualOrdenada?.obrigatorio ? 1 : 0))
  const maximoLista = listaDeSabores ? (numeroSabores || 1) : Number(listaAtualOrdenada?.qtd_maxima ?? listaAtualOrdenada?.max_selecoes ?? 99)
  // Limite máximo do grupo atingido: as opções não escolhidas ficam apagadas e sem interação (cada grupo conta só os próprios itens)
  const limiteListaAtingido = quantidadeLista >= maximoLista

  function alterarComplemento(comp: any, delta: number) {
    setComplementosSelecionados(prev => {
      const atual = prev[comp.id] || 0
      const maxItem = (listaDeSabores || listaAtual?.max_um_de_cada) ? 1 : Number(comp.qtd_max || 99)
      const proximo = Math.max(0, Math.min(maxItem, atual + delta))
      if (delta > 0 && quantidadeLista >= maximoLista) return prev
      const novo = { ...prev }
      if (proximo) novo[comp.id] = proximo
      else delete novo[comp.id]
      return novo
    })
  }

  function avancarLista() {
    if (quantidadeLista < minimoLista) return
    if (etapaLista < listasMontagem.length - 1) setEtapaLista(v => v + 1)
    else adicionar(true)
  }

  function adicionar(finalizar = false) {
    if (bloqueado || !saboresValidos || escolhendoQuantidade) return
    const complementoItems = [...snapshotSabores, ...Object.entries(complementosSelecionados)
      .filter(([id, qtd]) => (qtd as number) > 0 && !(modoSabores && idsSabores.has(id)))
      .map(([id, qtd]) => {
        const comp = complementos.find(c => c.id === id)!
        return {
          id,
          nome: comp.nome,
          quantidade: qtd as number,
          valor: comp.preco
        }
      })]

    const itemMontado: Omit<CartItem, 'id'> = {
      produto_id: produto.id,
      nome: produto.nome,
      quantidade,
      valor_unitario: modoSabores ? 0 : chargedProductBase(produto),
      sabores_quantidade: modoSabores ? numeroSabores! : undefined,
      variante_id: variante?.id,
      variante_nome: variante?.nome,
      variante_preco: modoSabores || produto.exibir_preco_a_partir_de === true ? 0 : variante?.preco_adicional,
      complementos: complementoItems,
      tempo_preparo_min: produto.tempo_preparo_min || 30,
      observacao: observacao.trim() || undefined,
      pontos: produto.pontos || 0,
    }
    if (initialItem && onReplaceItem) onReplaceItem(initialItem.id, itemMontado)
    else onAddToCart(itemMontado)

    // Reset
    setQuantidade(1)
    setComplementosSelecionados({})
    setObservacao('')
    setEtapaLista(0)
    setNumeroSabores(null)
    setMontagemConcluida(false)
    onClose()
    if (finalizar) onGoToCheckout?.()
  }

  return (
    <>
      <div aria-hidden="true" className="fixed inset-0 bg-black/50 z-[49]" onClick={onClose} />

      {/* Overlay bloqueante quando loja esta fora do horario */}
      {!lojaAberta && (
        <div className="fixed inset-4 md:inset-auto md:left-1/2 md:top-1/2 md:-translate-x-1/2 md:-translate-y-1/2 md:w-full md:max-w-md rounded-3xl z-[60] flex items-center justify-center p-6 shadow-2xl" style={{ background: 'var(--cardapio-surface, #FFFFFF)' }}>
          <div className="text-center w-full">
            <div className="text-5xl mb-3">🕐</div>
            <h3 className="text-xl font-bold mb-1" style={{ color: 'var(--cardapio-text, #111827)' }}>Loja Fechada</h3>
            <p className="text-sm mb-5" style={{ color: 'var(--cardapio-muted, #6B7280)' }}>
              Esta loja está fora do horário de funcionamento. Não é possível selecionar produtos agora.
            </p>
            <button
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl font-semibold text-white transition active:scale-95"
              style={{ background: paletaCor }}
            >
              Entendi
            </button>
          </div>
        </div>
      )}

      <div role="dialog" aria-modal="true" aria-label={`Personalizar ${produto.nome}`} className={`wd-product-dialog wd-overlay fixed inset-4 md:inset-auto md:left-1/2 md:top-1/2 md:-translate-x-1/2 md:-translate-y-1/2 md:w-full md:max-w-md rounded-3xl z-50 shadow-2xl flex flex-col max-h-[90vh] overflow-hidden ${!lojaAberta ? 'pointer-events-none opacity-30' : ''}`}>
        <button onClick={onClose} aria-label="Fechar" className="wd-icon-button absolute top-4 right-4 z-10 p-2 rounded-full shadow-lg">
          <X className="w-5 h-5" />
        </button>
        {/* Imagem compacta somente na primeira etapa */}
        {etapaLista === 0 && <div className="relative px-5 pt-5">
          {produto.imagem_url ? (
            <img src={produto.imagem_url} alt={produto.nome} className="w-24 h-24 mx-auto rounded-2xl object-contain bg-gray-50" />
          ) : (
            <div className="w-24 h-24 mx-auto rounded-2xl bg-gradient-to-br from-green-50 to-green-100 flex items-center justify-center">
              <span className="text-4xl">🍽️</span>
            </div>
          )}
        </div>}

        {/* Conteúdo */}
        <div className="flex-1 overflow-y-auto p-5">
          {etapaLista === 0 && <><h2 className="text-xl font-bold text-center">{produto.nome}</h2>{produto.descricao && <p className="text-gray-600 mt-2 text-center">{produto.descricao}</p>}</>}

          {etapaLista === 0 && produto.tempo_preparo_min && (
            <div className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-50 border border-amber-200">
              <Clock className="w-3.5 h-3.5 text-amber-600" />
              <span className="text-sm text-amber-800">Pronto em <strong>{produto.tempo_preparo_min} min</strong></span>
            </div>
          )}

          {/* Variantes */}
          {etapaLista === 0 && variantes.length > 0 && (
            <div className="mt-5">
              <h3 className="font-semibold text-sm mb-2">Selecione o tamanho</h3>
              <div className="flex flex-wrap gap-2">
                {variantes.map((v) => (
                  <button
                    key={v.id}
                    onClick={() => setVarianteSelecionada(v.id)}
                    className={`px-4 py-2 rounded-full border-2 font-medium transition-all ${
                      varianteSelecionada === v.id ? 'border-green-500 bg-green-50 text-green-700' : 'border-gray-200 hover:border-green-300'
                    }`}
                  >
                    {v.nome}
                    {v.preco_adicional > 0 && <span className="ml-1 text-sm opacity-70">+ {formatCurrency(v.preco_adicional)}</span>}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Complementos por lista, na ordem configurada (grátis no topo, depois alfabético) */}
          {bloqueado && <p role="alert" className="my-5 text-red-700">Este produto está indisponível para montagem no momento.</p>}
          {!bloqueado && escolhendoQuantidade && <div className="mt-5 space-y-3"><h3 className="text-xl font-bold">Quantos sabores você quer?</h3>{Array.from({length: Math.min(Number(produto.sabores_maximo || 2), grupoSabores?.complementos?.length || 0)}, (_, i) => i + 1).map(n => <button key={n} type="button" onClick={() => { setNumeroSabores(n); setComplementosSelecionados({}); setEtapaLista(0) }} className="w-full border-2 rounded-xl p-4 text-left font-semibold">{n} {n === 1 ? 'sabor — inteira' : n === 2 ? 'sabores — metade de cada' : 'sabores — um terço de cada'}</button>)}<p className="text-sm text-gray-600">O preço será a média dos sabores escolhidos. Outros adicionais são cobrados separadamente.</p></div>}
          {!bloqueado && !escolhendoQuantidade && !montagemConcluida && listaAtualOrdenada && (
            <div className="mt-5">
              <p className="text-xs text-gray-500 mb-1">Etapa {etapaLista + 1} de {listasMontagem.length}</p>
              <h3 className="text-xl font-bold mb-1 text-gray-900">{listaDeSabores ? `Escolha ${numeroSabores} ${numeroSabores === 1 ? 'sabor' : 'sabores'}` : listaAtualOrdenada.nome || 'Escolha seus complementos'}</h3>
              <p className="text-xs text-gray-500 mb-3">{listaDeSabores ? `Selecionados: ${quantidadeLista} de ${maximoLista}. O valor é a média dos sabores.` : `Escolha de ${minimoLista} até ${maximoLista} itens (${quantidadeLista}/${maximoLista})`}</p>
              <div className="space-y-2">
                {listaAtualOrdenada.complementos.map((comp: any) => {
                  const opcaoIndisponivel = limiteListaAtingido && !complementosSelecionados[comp.id]
                  return (
                  <div
                    key={comp.id}
                    data-limite-atingido={opcaoIndisponivel ? 'true' : undefined}
                    aria-disabled={opcaoIndisponivel || undefined}
                    className={`w-full flex items-center justify-between p-3 rounded-xl border transition-all duration-150 ease-out motion-reduce:transition-none ${
                      complementosSelecionados[comp.id] ? 'border-green-500 bg-green-50' : opcaoIndisponivel ? 'border-gray-200 opacity-40' : 'border-gray-200 hover:border-green-300'
                    }`}
                  >
                    <div className="flex items-start gap-3 flex-1">
                      {comp.imagem_url && <img src={comp.imagem_url} alt="" className="w-10 h-10 rounded-lg object-cover mt-0.5" />}
                      <div className="flex-1">
                        <span className="font-medium block">{comp.nome}</span>
                        {comp.descricao && <span className="text-xs text-gray-500 block mt-0.5 leading-snug">{comp.descricao}</span>}
                        <span className="text-sm text-green-600 block mt-1">{listaDeSabores ? 'Pizza inteira: ' : '+ '}{formatCurrency(comp.preco)}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" aria-label={`Remover ${comp.nome}`} disabled={!complementosSelecionados[comp.id]} onClick={() => alterarComplemento(comp, -1)} className="w-8 h-8 border rounded-full"><Minus className="w-4 h-4 mx-auto" /></button>
                      <strong>{complementosSelecionados[comp.id] || 0}</strong>
                      <button type="button" aria-label={`Selecionar ${comp.nome}`} disabled={limiteListaAtingido || (listaDeSabores && Boolean(complementosSelecionados[comp.id]))} onClick={() => alterarComplemento(comp, 1)} className="w-8 h-8 border rounded-full disabled:cursor-not-allowed"><Plus className="w-4 h-4 mx-auto" /></button>
                    </div>
                  </div>
                  )
                })}
              </div>
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="border-t p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="font-semibold">Quantidade</span>
            <div className="flex items-center gap-3">
              <button onClick={() => setQuantidade(q => Math.max(1, q - 1))} className="w-10 h-10 rounded-full border flex items-center justify-center">
                <Minus className="w-5 h-5" />
              </button>
              <span className="font-bold text-xl w-8 text-center">{quantidade}</span>
              <button onClick={() => setQuantidade(q => q + 1)} className="w-10 h-10 rounded-full border flex items-center justify-center">
                <Plus className="w-5 h-5" />
              </button>
            </div>
          </div>

          {!bloqueado && !escolhendoQuantidade && <>
          {modoSabores && saboresValidos && <p className="text-sm text-gray-600">{snapshotSabores.map(flavorLabel).join(' + ')}</p>}
          {modoSabores && etapaLista === listasMontagem.length - 1 && <label className="block text-sm">Observação da pizza<textarea value={observacao} onChange={e => setObservacao(e.target.value)} className="w-full border rounded-lg p-2 mt-1" rows={2} placeholder="Ex.: sem cebola" /></label>}
          <div className="flex justify-between items-center"><button type="button" onClick={() => etapaLista > 0 ? setEtapaLista(v => v - 1) : setNumeroSabores(null)} disabled={!modoSabores && etapaLista === 0} className="text-sm underline disabled:invisible">Voltar</button><strong>{saboresValidos ? formatCurrency(total) : 'Selecione os sabores'}</strong></div>
          {listasMontagem.length > 0 ? (
            <button disabled={quantidadeLista < minimoLista} onClick={avancarLista} style={{background: paletaCor}} className="wd-primary-action w-full py-4 rounded-2xl font-bold text-white text-lg disabled:opacity-40">Continuar</button>
          ) : <button onClick={() => adicionar(true)} className="wd-primary-action w-full py-4 rounded-2xl font-bold text-white text-lg">Continuar {formatCurrency(total)}</button>}</>}
        </div>
      </div>
    </>
  )
}


