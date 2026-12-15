'use client'

import StoreAvatar from '@/components/store-avatar'

import BuscaPainel from '@/components/busca-painel'
import NotificationBell from '@/components/notification-bell'

import { brasiliaWall,brasiliaDay,brasiliaInstant,civilDayShift } from '@/lib/brasilia'
import { useState, useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { activeTenantId } from '@/lib/active-tenant-client'
import { Copy, ShoppingCart, Check, ArrowUpRight, TrendingUp, Calendar, Power, Store, Plus, ExternalLink, BellRing, ChevronRight, X, Headset } from 'lucide-react'
import Link from 'next/link'
import MerchantDisclosure from '@/components/merchant-disclosure'
import { formatCurrency } from '@/lib/utils'

// Função para verificar se a loja está aberta baseado no horário configurado (mesma lógica do cardápio público)
function verificarLojaAbertaPorHorario(config: any): { aberto: boolean; horarioMsg: string } {
  const horariosDias = config?.horarios_dias
  const horarioLegado = config?.horario || { abre: '08:00', fecha: '22:00' }

  // Se não há horários configurados, loja fica FECHADA
  if (!horariosDias || Object.keys(horariosDias).length === 0) {
    return { aberto: false, horarioMsg: '' }
  }

  // Usar timezone do Brasil
  const agora = new Date()
  const brasilia = brasiliaWall(agora)
  const diaAtual = brasilia.getUTCDay()
  const minutosAgora = brasilia.getUTCHours() * 60 + brasilia.getUTCMinutes()

  // Mapear dia da semana (0-6) para chave
  const DIAS_CHAVES = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab']
  const chaveDia = DIAS_CHAVES[diaAtual]

  // Pegar horários do dia
  let horariosDia = horariosDias[chaveDia]

  // Se não encontrar pelo nome, tenta pelo índice numérico
  if (!horariosDia && Array.isArray(horariosDias)) {
    horariosDia = horariosDias.find((item: any) => Number(item.dia ?? item.dia_semana) === diaAtual)
  }

  // Parse do horário
  const parseTime = (s: any) => {
    if (!s) return null
    const parts = String(s).split(':').map(Number)
    return parts.length >= 2 ? parts[0] * 60 + parts[1] : null
  }

  const inicioMin = parseTime(horariosDia?.abre || horariosDia?.inicio) ?? parseTime(horarioLegado.abre) ?? 480
  const fimMin = parseTime(horariosDia?.fecha || horariosDia?.fim) ?? parseTime(horarioLegado.fecha) ?? 1320

  // Verificar se o dia está marcado como inativo
  const diaInativo = horariosDia?.ativo === false
  const dentroHorario = !diaInativo && minutosAgora >= inicioMin && minutosAgora <= fimMin

  // Mensagem do horário
  const abre = horariosDia?.abre || horariosDia?.inicio || horarioLegado.abre || '08:00'
  const fecha = horariosDia?.fecha || horariosDia?.fim || horarioLegado.fecha || '22:00'
  const horarioMsg = diaInativo ? `${chaveDia} - Fechado` : `${abre} - ${fecha}`

  return { aberto: dentroHorario, horarioMsg }
}

// ---------------------------------------------------------------------------
// Calcula o timestamp em que um override manual deve expirar.
//
// tipo === 'abrir'  -> loja foi aberta manualmente. Expira no proximo
//                       horario PROGRAMADO de fechamento (do dia atual
//                       se ainda nao fechou, senao do proximo dia ativo).
// tipo === 'fechar' -> loja foi fechada manualmente. Expira no proximo
//                       horario PROGRAMADO de abertura (hoje se ainda nao
//                       abriu, senao no proximo dia ativo).
//
// Retorna Date ou null se nenhum horario configurado.
// ---------------------------------------------------------------------------
function calcularExpiracaoOverride(
  horariosDias: any,
  tipo: 'abrir' | 'fechar'
): Date | null {
  if (!horariosDias || Object.keys(horariosDias).length === 0) return null

  const agora = new Date()
  // Minutos de hoje no fuso de Brasilia (mesmo criterio do verificarLojaAbertaPorHorario)
  const brasilia = brasiliaWall(agora)
  const diaAtualIdx = brasilia.getUTCDay()
  const minutosHoje = brasilia.getUTCHours() * 60 + brasilia.getUTCMinutes()

  const parseTime = (s: any): number | null => {
    if (!s) return null
    const parts = String(s).split(':').map(Number)
    return parts.length >= 2 ? parts[0] * 60 + parts[1] : null
  }

  const DIAS_CHAVES = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab']

  // Tenta encontrar o slot do dia. Aceita formato {seg:{abre,fecha,ativo}} ou array.
  const slotDoDia = (diaIdx: number): any => {
    const chave = DIAS_CHAVES[diaIdx]
    const item = horariosDias[chave]
    if (item) return item
    if (Array.isArray(horariosDias)) {
      return horariosDias.find((x: any) => Number(x.dia ?? x.dia_semana) === diaIdx)
    }
    return null
  }

  // Calcula a diferenca em dias entre hoje (Brasilia) e o dia destino
  const diffDias = (diaDestinoIdx: number): number => {
    let diff = (diaDestinoIdx - diaAtualIdx + 7) % 7
    return diff
  }

  // Constrói um Date em Brasilia (UTC-3) para dia+hora especificados
  const diaParaTimestamp = (diaIdx: number, minutos: number): Date => {
    const delta=diffDias(diaIdx)|| (minutos<=minutosHoje?7:0)
    return brasiliaInstant(civilDayShift(brasiliaDay(agora),delta),minutos)
  }

  if (tipo === 'abrir') {
    // Precisa achar o proximo horario de FECHAMENTO programado (fecha >= agora)
    // Tenta hoje primeiro
    const slotHoje = slotDoDia(diaAtualIdx)
    if (slotHoje && slotHoje.ativo !== false) {
      const fimMin = parseTime(slotHoje.fecha || slotHoje.fim)
      if (fimMin != null && fimMin > minutosHoje) {
        return diaParaTimestamp(diaAtualIdx, fimMin)
      }
    }
    // Senao, procura o proximo dia ativo
    for (let i = 1; i <= 7; i++) {
      const diaIdx = (diaAtualIdx + i) % 7
      const slot = slotDoDia(diaIdx)
      if (slot && slot.ativo !== false) {
        const fimMin = parseTime(slot.fecha || slot.fim)
        if (fimMin != null) return diaParaTimestamp(diaIdx, fimMin)
      }
    }
    return null
  }

  // tipo === 'fechar'
  // Precisa achar o proximo horario de ABERTURA programado (abre >= agora)
  const slotHoje = slotDoDia(diaAtualIdx)
  if (slotHoje && slotHoje.ativo !== false) {
    const inicioMin = parseTime(slotHoje.abre || slotHoje.inicio)
    if (inicioMin != null && inicioMin > minutosHoje) {
      return diaParaTimestamp(diaAtualIdx, inicioMin)
    }
  }
  for (let i = 1; i <= 7; i++) {
    const diaIdx = (diaAtualIdx + i) % 7
    const slot = slotDoDia(diaIdx)
    if (slot && slot.ativo !== false) {
      const inicioMin = parseTime(slot.abre || slot.inicio)
      if (inicioMin != null) return diaParaTimestamp(diaIdx, inicioMin)
    }
  }
  return null
}

export default function VisaoGeralPage() {
  const hora = brasiliaWall().getUTCHours()
  const saudacao = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite'
  const [loading, setLoading] = useState(true)
  const [totalHoje, setTotalHoje] = useState(0)
  const [totalMes, setTotalMes] = useState(0)
  const [pedidosHoje, setPedidosHoje] = useState(0)
  const [pedidosMes, setPedidosMes] = useState(0)
  const [slug, setSlug] = useState('')
  const [nomeLoja, setNomeLoja] = useState('Sua loja')
  const [logoLoja, setLogoLoja] = useState('')
  const [novosHoje, setNovosHoje] = useState(0)
  const [andamentoHoje, setAndamentoHoje] = useState(0)
  const [showCardapioLink, setShowCardapioLink] = useState(false)
  const [copied, setCopied] = useState(false)
  const [lojaAberta, setLojaAberta] = useState<boolean | null>(null) // null = seguir horário
  const [horarios, setHorarios] = useState<any>(null)
  const [toggleLoading, setToggleLoading] = useState(false)
  const supabase = createClient()

  useEffect(() => {
    loadData()
  }, [])

  const loadData = async () => {
    try {
      const tenantId = await activeTenantId()
      if (!tenantId) { setLoading(false); return }

      const { data: tenant } = await supabase
        .from('tenants')
        .select('slug, config, nome, logo_url')
        .eq('id', tenantId)
        .single()
      if (tenant) {
        setSlug(tenant.slug)
        setNomeLoja(tenant.nome || 'Sua loja')
        setLogoLoja(tenant.logo_url || '')
        const config = (tenant.config as any) || {}
        const horariosDias = config.horarios_dias || null
        setHorarios(horariosDias)

        // Calcula se está dentro do horário ATUALMENTE
        const { aberto: horarioAtual, horarioMsg } = verificarLojaAbertaPorHorario(config)

        // Override manual persiste ate o timestamp em
        // config.loja_aberta_override_until. Enquanto nao passou, respeitamos
        // o override (true=aberto, false=fechado). Quando passa, removemos
        // do banco e seguimos o horario automatico.
        const overrideManual = config.loja_aberta
        const overrideUntil = config.loja_aberta_override_until
          ? new Date(config.loja_aberta_override_until)
          : null

        if (overrideManual !== undefined && overrideManual !== null) {
          // Override existe. Verifica se ja expirou.
          const expirou = overrideUntil && overrideUntil.getTime() <= Date.now()
          if (expirou) {
            // Override expirou - remove do banco e segue horario
            const newConfig = { ...config }
            delete newConfig.loja_aberta
            delete newConfig.loja_aberta_override_until
            await supabase.from('tenants').update({ config: newConfig }).eq('id', tenantId)
            setLojaAberta(null)
          } else {
            // Override ainda valido. Respeita o que o lojista definiu,
            // mesmo que esteja fora do horario programado.
            setLojaAberta(overrideManual)
          }
        } else {
          setLojaAberta(null)
        }
      }

      // Usar data local (Brasília) para evitar problemas de timezone
      const agora = new Date()
      const brasilia = brasiliaWall(agora)

      // Calcular início e fim do dia em São Paulo, em UTC
      // Brasília = UTC-3
      // Pegar YYYY-MM-DD do dia de hoje em Brasília
      const ano = brasilia.getUTCFullYear()
      const mes = brasilia.getUTCMonth()
      const dia = brasilia.getUTCDate()

      // Início: 08/09 00:00:00 BRT → 08/09 03:00:00 UTC
      const inicioHojeUTC = new Date(Date.UTC(ano, mes, dia, 3, 0, 0, 0))
      // Fim: 08/09 23:59:59.999 BRT → 09/09 02:59:59.999 UTC
      const fimHojeUTC = new Date(Date.UTC(ano, mes, dia + 1, 2, 59, 59, 999))

      const { data: vendasHojeRaw } = await supabase
        .from('pedidos')
        .select('valor_total, pago, status, forma_pagamento, data_criacao')
        .eq('tenant_id', tenantId)
        .gte('data_criacao', inicioHojeUTC.toISOString())
        .lte('data_criacao', fimHojeUTC.toISOString())
        .neq('status', 'cancelado')

      // Faturamento: pago=true OU (entregue E dinheiro)
      const vendasHoje = (vendasHojeRaw || []).filter(p =>
        p.pago === true || (p.status === 'entregue' && p.forma_pagamento === 'dinheiro')
      )
      setTotalHoje(vendasHoje.reduce((s, p) => s + Number(p.valor_total), 0))
      setPedidosHoje(vendasHoje.length)
      setNovosHoje((vendasHojeRaw || []).filter(p => p.status === 'novo').length)
      setAndamentoHoje((vendasHojeRaw || []).filter(p => ['novo', 'preparando', 'pronto', 'saiu'].includes(p.status)).length)

      // Primeiro dia do mês em São Paulo → UTC
      // 01/09 00:00:00 BRT → 01/09 03:00:00 UTC
      const primeiroDiaUTC = new Date(Date.UTC(ano, mes, 1, 3, 0, 0, 0))

      const { data: vendasMesRaw } = await supabase
        .from('pedidos')
        .select('valor_total, pago, status, forma_pagamento')
        .eq('tenant_id', tenantId)
        .gte('data_criacao', primeiroDiaUTC.toISOString())
        .neq('status', 'cancelado')

      const vendasMes = (vendasMesRaw || []).filter(p =>
        p.pago === true || (p.status === 'entregue' && p.forma_pagamento === 'dinheiro')
      )
      setTotalMes(vendasMes.reduce((s, p) => s + Number(p.valor_total), 0))
      setPedidosMes(vendasMes.length)
    } catch (err) {
      console.error('Erro loadData:', err)
    } finally {
      setLoading(false)
    }
  }

  // Recalcular status baseado no horarios state
  const calculoHorario = horarios
    ? verificarLojaAbertaPorHorario({ horarios_dias: horarios })
    : { aberto: false, horarioMsg: '' }
  const abertoPorHorario = calculoHorario.aberto
  const horarioMsg = calculoHorario.horarioMsg

  // Lógica: lojaAbertaOverride pode ser true/false/null
  // - null = seguir horário automático
  // - true = forçar aberta
  // - false = forçar fechada

  const estaForaDoHorario = !abertoPorHorario
  const temOverride = lojaAberta !== null
  const lojaEstaAberta = lojaAberta === true || (!temOverride && abertoPorHorario)

  // Lojista pode SEMPRE abrir ou fechar manualmente
  const podeFechar = lojaEstaAberta
  const podeAbrir = !lojaEstaAberta

  const copiarLink = async () => {
    const url = `${window.location.origin}/${slug}`
    await navigator.clipboard.writeText(url)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const abrirLoja = async () => {
    setToggleLoading(true)
    try {
      const tenantId = await activeTenantId()
      if (!tenantId) { setToggleLoading(false); return }

      // Busca config atual
      const { data: current } = await supabase
        .from('tenants')
        .select('config')
        .eq('id', tenantId)
        .single()

      const config = (current?.config as any) || {}
      config.loja_aberta = true // Forçar aberta
      // Calcula ate quando o override vale: proximo horario programado
      // de fechamento do dia (ou proximo dia ativo se ja fechou).
      const expiraEm = calcularExpiracaoOverride(config.horarios_dias, 'abrir')
      if (expiraEm) {
        config.loja_aberta_override_until = expiraEm.toISOString()
      } else {
        delete config.loja_aberta_override_until
      }

      await supabase
        .from('tenants')
        .update({ config })
        .eq('id', tenantId)

      setLojaAberta(true)
    } catch (err) {
      console.error('Erro abrir loja:', err)
    } finally {
      setToggleLoading(false)
    }
  }

  const fecharLoja = async () => {
    setToggleLoading(true)
    try {
      const tenantId = await activeTenantId()
      if (!tenantId) { setToggleLoading(false); return }

      // Busca config atual
      const { data: current } = await supabase
        .from('tenants')
        .select('config')
        .eq('id', tenantId)
        .single()

      const config = (current?.config as any) || {}
      config.loja_aberta = false // Forçar fechada
      // Expira no proximo horario programado de abertura (hoje se ainda
      // nao abriu, senao proximo dia ativo).
      const expiraEm = calcularExpiracaoOverride(config.horarios_dias, 'fechar')
      if (expiraEm) {
        config.loja_aberta_override_until = expiraEm.toISOString()
      } else {
        delete config.loja_aberta_override_until
      }

      await supabase
        .from('tenants')
        .update({ config })
        .eq('id', tenantId)

      setLojaAberta(false)
    } catch (err) {
      console.error('Erro fechar loja:', err)
    } finally {
      setToggleLoading(false)
    }
  }

  if (loading) return <div className="text-center py-8 hint">Carregando...</div>

  return (
    <div>
      <section className="wd-mobile-home">
        <header className="wd-top">
          <div className="wd-brand"><span className="wd-logo overflow-hidden"><StoreAvatar key={logoLoja} url={logoLoja} size={42}><Store size={22} aria-hidden="true" /></StoreAvatar></span><div><strong>{nomeLoja}</strong><small>We Delivery · Painel da loja</small></div></div>
          <div className="relative z-20 mt-3 flex items-center gap-2">
            <BuscaPainel />
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <Link href="/suporte" className="btn-icon-round" aria-label="Suporte"><Headset size={16} aria-hidden="true" /></Link>
              <NotificationBell />
            </div>
          </div>
          <div className="wd-store-bar"><span className="wd-status" data-open={lojaEstaAberta}><span className="wd-dot" />Loja {lojaEstaAberta ? 'aberta' : 'fechada'}</span><button type="button" className="wd-store-toggle" onClick={lojaEstaAberta ? fecharLoja : abrirLoja} disabled={toggleLoading}>{toggleLoading ? 'Aguarde…' : lojaEstaAberta ? 'Fechar loja' : 'Abrir loja'}</button></div>
          {(horarioMsg || temOverride) && <p className="wd-store-hours">{horarioMsg}{temOverride ? ' · Alterada manualmente até o próximo horário programado' : ''}</p>}
        </header>
        <div className="wd-home-body">
          <div className="wd-page-heading"><h1>Sua loja, em dia.</h1><p>{new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Sao_Paulo' })}</p></div>
          <section className="wd-sales"><div className="wd-sales-top"><span>Vendas de hoje</span><TrendingUp size={20} aria-hidden="true" /></div><strong className="wd-total">{formatCurrency(totalHoje)}</strong><p>Pedidos pagos não cancelados</p><div className="wd-sales-bottom"><div><b>{pedidosHoje}</b>pedidos</div><div><b>{formatCurrency(pedidosHoje ? totalHoje / pedidosHoje : 0)}</b>ticket médio</div></div></section>
          <div className="wd-actions"><Link href="/pedidos/novo" className="wd-action wd-primary"><Plus size={20} aria-hidden="true" />Novo pedido</Link><button type="button" className="wd-action" onClick={() => setShowCardapioLink(true)}><ExternalLink size={20} aria-hidden="true" />Meu cardápio</button></div>
          <section className="wd-section"><h2>Agora na cozinha</h2><Link href="/pedidos" className="wd-home-link">Ver pedidos</Link><Link href="/pedidos" className="wd-queue"><span className="wd-queue-icon"><BellRing size={20} aria-hidden="true" /></span><span><strong>{novosHoje} pedido{novosHoje !== 1 ? 's' : ''} novo{novosHoje !== 1 ? 's' : ''}</strong><small>{andamentoHoje} pedido{andamentoHoje !== 1 ? 's' : ''} em andamento hoje</small></span><ChevronRight size={18} aria-hidden="true" /></Link></section>
          <MerchantDisclosure title="Resumo do mês" className="wd-month-summary"><div className="wd-metric"><span>Faturamento do mês</span><b>{formatCurrency(totalMes)}</b></div><div className="wd-metric"><span>Pedidos no mês</span><b>{pedidosMes}</b></div></MerchantDisclosure>
        </div>
        {showCardapioLink && <div className="wd-home-overlay" onClick={() => setShowCardapioLink(false)}><section role="dialog" aria-modal="true" aria-labelledby="wd-share-title" className="wd-home-sheet" onClick={event => event.stopPropagation()}><div className="wd-sheet-title"><h2 id="wd-share-title">Meu cardápio</h2><button type="button" aria-label="Fechar" onClick={() => setShowCardapioLink(false)}><X size={20} /></button></div><p>wedelivery.site/{slug}</p><button type="button" onClick={copiarLink} className="wd-action wd-primary"><Copy size={18} aria-hidden="true" />{copied ? 'Link copiado!' : 'Copiar link'}</button><a href={'/' + slug} target="_blank" rel="noopener noreferrer" className="wd-action">Abrir cardápio</a></section></div>}
      </section>
      <div className="wd-desktop-home">
      {/* Hero iridescente + botão loja */}
      <div className="glass-iridescent px-7 py-7 mb-5 relative">
        <div className="relative z-10 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="eyebrow mb-2">Visão geral</div>
            <h1 className="text-3xl md:text-4xl font-semibold tracking-tight" style={{ color: 'var(--ink)' }}>
              {saudacao}, <span className="gradient-text">chefe!</span>
            </h1>
            <p className="wd-redundant hint mt-2 max-w-md">
              Aqui está o resumo das vendas de hoje e do mês.
            </p>
          </div>
          <div className="flex gap-2 items-center">
            {/* Status da loja */}
            <div className="flex items-center gap-1.5 text-xs">
              <span
                className="inline-block w-2 h-2 rounded-full"
                style={{ background: lojaEstaAberta ? '#16A34A' : '#DC2626' }}
              />
              <span style={{ color: lojaEstaAberta ? '#15803D' : '#B91C1C' }}>
                {lojaEstaAberta ? 'Aberta' : 'Fechada'}
              </span>
              {horarioMsg && (
                <span className="text-gray-400">· {horarioMsg}</span>
              )}
              {temOverride && (
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                  lojaAberta ? 'bg-green-200 text-green-800' : 'bg-red-200 text-red-800'
                }`} title={lojaAberta ? 'Loja aberta manualmente - fechará no próximo horário programado' : 'Loja fechada manualmente - abrirá no próximo horário programado'}>
                  {lojaAberta ? 'manual' : 'manual'}
                </span>
              )}
            </div>

            {/* Botão Abrir/Fechar - aparece sempre quando lojista quer mudar */}
            {(podeAbrir || podeFechar || temOverride) && (
              <button
                onClick={lojaEstaAberta ? fecharLoja : abrirLoja}
                disabled={toggleLoading}
                className={`px-3 py-1.5 text-xs rounded-lg font-medium transition flex items-center gap-1.5 ${
                  lojaEstaAberta
                    ? 'bg-red-100 text-red-700 hover:bg-red-200'
                    : 'bg-green-100 text-green-700 hover:bg-green-200'
                }`}
                title={lojaEstaAberta ? 'Fechar loja agora (segue horário automaticamente)' : 'Abrir loja agora (fecha no próximo horário programado)'}
              >
                {toggleLoading ? (
                  <span className="w-3 h-3 border border-current border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <Power size={12} />
                    <span>
                      {lojaEstaAberta ? (temOverride ? 'Fechar agora' : 'Fechar loja') : 'Abrir loja'}
                    </span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* KPIs grandes */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">
        <div className="glass p-7 relative overflow-hidden">
          <div className="absolute -top-16 -right-16 w-48 h-48 rounded-full opacity-20" style={{ background: 'var(--green)', filter: 'blur(50px)' }} />
          <div className="relative">
            <div className="flex items-center gap-2 mb-3">
              <div className="size-9 rounded-xl flex items-center justify-center" style={{ background: 'rgba(22,163,74,.14)' }}>
                <TrendingUp size={18} style={{ color: '#15803D' }} strokeWidth={2.5} />
              </div>
              <span className="eyebrow wd-keep">Vendas hoje</span>
            </div>
            <div className="text-5xl font-semibold gradient-text tabular-nums mb-2">
              {formatCurrency(totalHoje)}
            </div>
            <div className="hint">{pedidosHoje} pedido{pedidosHoje !== 1 && 's'} hoje</div>
          </div>
        </div>

        <div className="glass p-7 relative overflow-hidden">
          <div className="absolute -top-16 -right-16 w-48 h-48 rounded-full opacity-20" style={{ background: 'var(--ink)', filter: 'blur(50px)' }} />
          <div className="relative">
            <div className="flex items-center gap-2 mb-3">
              <div className="size-9 rounded-xl flex items-center justify-center" style={{ background: 'rgba(0,0,0,.06)' }}>
                <Calendar size={18} style={{ color: '#0A0A0A' }} strokeWidth={2.5} />
              </div>
              <span className="eyebrow wd-keep">Faturamento do mês</span>
            </div>
            <div className="text-5xl font-semibold tabular-nums mb-2" style={{ color: 'var(--ink)' }}>
              {formatCurrency(totalMes)}
            </div>
            <div className="hint">{pedidosMes} pedido{pedidosMes !== 1 && 's'} no mês</div>
          </div>
        </div>
      </div>

      {/* Ações rápidas */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <button
          onClick={copiarLink}
          className="glass p-6 flex items-center gap-4 hover:bg-white/95 transition group text-left"
        >
          <div className="size-14 rounded-2xl flex items-center justify-center" style={{ background: 'var(--green)' }}>
            {copied ? <Check size={24} className="text-white" strokeWidth={2.5} /> : <Copy size={24} className="text-white" strokeWidth={2.5} />}
          </div>
          <div className="flex-1">
            <div className="text-base font-semibold mb-0.5" style={{ color: 'var(--ink)' }}>
              {copied ? 'Link copiado!' : 'Copiar link do cardápio'}
            </div>
            <div className="hint font-mono">/{slug}</div>
          </div>
          {!copied && <ArrowUpRight size={18} className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" style={{ color: 'var(--ink-faint)' }} />}
        </button>

        <a
          href="/pedidos/novo"
          className="glass p-6 flex items-center gap-4 hover:bg-white/95 transition group"
        >
          <div className="size-14 rounded-2xl flex items-center justify-center" style={{ background: 'var(--ink)' }}>
            <ShoppingCart size={24} className="text-white" strokeWidth={2.5} />
          </div>
          <div className="flex-1">
            <div className="text-base font-semibold mb-0.5" style={{ color: 'var(--ink)' }}>
              Lançar pedido manual
            </div>
            <div className="hint">Crie um pedido no balcão</div>
          </div>
          <ArrowUpRight size={18} className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" style={{ color: 'var(--ink-faint)' }} />
        </a>
      </div>
      </div>
    </div>
  )
}

