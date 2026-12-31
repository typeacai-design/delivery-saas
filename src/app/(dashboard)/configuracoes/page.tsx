'use client'


import NumericInput from '@/components/numeric-input'
import MesaQrModal, { imprimirQrMesas, type MesaQr } from '@/components/mesa-qr-code'
import { formatBrasilia } from '@/lib/brasilia'
import { useState, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { activeTenantId } from '@/lib/active-tenant-client'
import {
  Clock, MapPin, CreditCard, User, Save, Plus, X, Sparkles, Calendar, Upload, Trash2, Image as ImageIcon, Copy, Ban, CheckCircle2, Utensils, Edit2, QrCode, Printer
} from 'lucide-react'
import { formatCurrency } from '@/lib/utils'
import { CoordinateMap } from '@/components/coordinate-map'
import { useToast } from '@/components/toast'

type Tab = 'horarios' | 'entregas' | 'mesas' | 'perfil' | 'pedidos'

const DIAS_SEMANA = [
  { id: 'seg', nome: 'Segunda' },
  { id: 'ter', nome: 'Terça' },
  { id: 'qua', nome: 'Quarta' },
  { id: 'qui', nome: 'Quinta' },
  { id: 'sex', nome: 'Sexta' },
  { id: 'sab', nome: 'Sábado' },
  { id: 'dom', nome: 'Domingo' },
]

export default function ConfiguracoesPage() {
  const { error: toastError, success: toastSuccess } = useToast()
  const router = useRouter()
  const [tab, setTab] = useState<Tab>('horarios')
  const abaBusca = useSearchParams().get('tab')
  useEffect(() => {
    if ((['horarios', 'entregas', 'mesas', 'perfil', 'pedidos'] as readonly string[]).includes(abaBusca ?? '')) setTab(abaBusca as Tab)
  }, [abaBusca])
  const [tenant, setTenant] = useState<any>(null)
  const [loadingTenant, setLoadingTenant] = useState(false)
  const supabase = createClient()

  // Carregar tenant uma vez só
  useEffect(() => {
    loadTenant()
  }, [])

  // Carrega tenant apenas na aba perfil se ainda não tiver
  useEffect(() => {
    if (tab === 'perfil' && !tenant && !loadingTenant) {
      loadTenant()
    }
  }, [tab, tenant, loadingTenant])

  const loadTenant = async () => {
    if (loadingTenant) return
    setLoadingTenant(true)
    try {
      // Tentar API principal primeiro
      const r = await fetch('/api/auth/meu-tenant', { cache: 'no-store' })
      if (r.ok) {
        const body = await r.json()
        if (body && !body.error) {
          setTenant(body)
          return
        }
      }
      // Fallback direto
      const tid = await activeTenantId()
      if (!tid) return
      const { data } = await supabase
        .from('tenants')
        .select('*')
        .eq('id', tid)
        .single()
      setTenant(data)
    } catch (e) {
      console.error('[Config] Erro ao carregar tenant:', e)
    } finally {
      setLoadingTenant(false)
    }
  }

  const tabs = [
    { id: 'horarios', label: 'Horários', icon: Clock },
    { id: 'entregas', label: 'Entregas', icon: MapPin },
    { id: 'pedidos', label: 'Pedidos', icon: CreditCard },
    { id: 'mesas', label: 'Mesas', icon: Utensils },
    { id: 'perfil', label: 'Meu perfil', icon: User },
  ] as const

  return (
    <div>
      <div className="glass-iridescent px-7 py-7 mb-5 relative">
        <div className="relative z-10">
          <div className="eyebrow mb-2 flex items-center gap-1.5">
            <Sparkles size={11} />
            Empresa
          </div>
          <h1 className="text-3xl md:text-4xl font-semibold tracking-tight" style={{ color: 'var(--ink)' }}>
            Configurações
          </h1>
          <a href="/preferencias-emails" className="block text-green-700 underline mt-2">Preferências de e-mail</a>
        </div>
      </div>

      <div className="flex gap-2 mb-5 overflow-x-auto pb-2">
        {tabs.map((t) => {
          const active = tab === t.id
          const Icon = t.icon
          return (
            <button
              key={t.id}
              onClick={() => {
                setTab(t.id)
                const url = new URL(window.location.href)
                url.searchParams.set('tab', t.id)
                window.history.replaceState(null, '', url)
              }}
              className="flex items-center gap-2 px-4 py-2 rounded-2xl text-sm font-medium transition whitespace-nowrap"
              style={
                active
                  ? { background: 'var(--green)', color: 'white', boxShadow: '0 0 24px -4px rgba(22,163,74,.5)' }
                  : { background: 'rgba(255,255,255,.7)', border: '1px solid var(--line)', color: 'var(--ink-muted)' }
              }
            >
              <Icon size={14} />
              {t.label}
            </button>
          )
        })}
      </div>

      {tab === 'horarios' && <HorariosTab tenant={tenant} loadTenantFromParent={loadTenant} />}
      {tab === 'entregas' && <EntregasTab />}
      {tab === 'pedidos' && <PedidosTab tenant={tenant} onSaved={loadTenant} />}
      {tab === 'mesas' && <MesasTab tenant={tenant} />}
      {tab === 'perfil' && <PerfilEditavel tenant={tenant} onSaved={async () => {
        await loadTenant()
        router.refresh()
      }} onReload={loadTenant} />}
    </div>
  )
}


function PedidosTab({ tenant, onSaved }: { tenant: any; onSaved: () => Promise<void> }) {
  const { error: toastError, success: toastSuccess } = useToast()
  const [ativo, setAtivo] = useState(false)
  const [valor, setValor] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    const n = Number(tenant?.config?.valor_minimo_pedido || 0)
    setAtivo(n > 0)
    setValor(n > 0 ? String(n).replace('.', ',') : '')
  }, [tenant?.id, tenant?.config?.valor_minimo_pedido])
  const salvar = async () => {
    const n = Number(valor.trim().replace(',', '.'))
    if (ativo && (!/^\d+(?:[.,]\d{1,2})?$/.test(valor.trim()) || !Number.isFinite(n) || n <= 0)) {
      toastError('Informe um valor mínimo válido, maior que zero.')
      return
    }
    setSaving(true)
    try {
      const supabase = createClient()
      const tid = await activeTenantId()
      if (!tid || tid !== tenant?.id) throw new Error('Loja ativa não encontrada.')
      const { data, error } = await supabase.from('tenants').select('config').eq('id', tid).single()
      if (error) throw error
      const config = { ...(data.config || {}), valor_minimo_pedido: ativo ? Math.round(n * 100) / 100 : 0 }
      const { error: updateError } = await supabase.from('tenants').update({ config }).eq('id', tid).select('id').single()
      if (updateError) throw updateError
      await onSaved()
      toastSuccess('Pedido mínimo salvo com sucesso!')
    } catch (e: any) {
      toastError(e.message || 'Não foi possível salvar.')
    } finally { setSaving(false) }
  }
  if (!tenant) return <div className="glass p-6 text-center">Carregando configurações...</div>
  return <div className="glass p-6 space-y-4 text-center">
    <h2 className="text-lg font-semibold">Pedido mínimo</h2>
    <label className="flex items-center justify-center gap-3">
      <input type="checkbox" checked={ativo} disabled={saving} onChange={e => setAtivo(e.target.checked)} />
      Exigir valor mínimo por pedido
    </label>
    {ativo && <label className="block space-y-2">
      <span>Valor mínimo do pedido (R$)</span>
      <input className="form-input text-center" inputMode="decimal" value={valor} disabled={saving} onChange={e => setValor(e.target.value)} placeholder="50,00" />
    </label>}
    <p className="hint">A taxa de entrega não será considerada no pedido mínimo.</p>
    <button type="button" className="btn-primary w-full justify-center" disabled={saving} onClick={salvar}><Save size={14} />{saving ? 'Salvando...' : 'Salvar pedido mínimo'}</button>
  </div>
}

function HorariosTab({ tenant, loadTenantFromParent }: { tenant: any; loadTenantFromParent?: () => Promise<void> }) {
  const { error: toastError } = useToast()
  const supabase = createClient()
  const config = (tenant?.config || {}) as any
  const horariosDefault: Record<string, { abre: string; fecha: string; ativo: boolean }> = {
    seg: { abre: '08:00', fecha: '22:00', ativo: true },
    ter: { abre: '08:00', fecha: '22:00', ativo: true },
    qua: { abre: '08:00', fecha: '22:00', ativo: true },
    qui: { abre: '08:00', fecha: '22:00', ativo: true },
    sex: { abre: '08:00', fecha: '22:00', ativo: true },
    sab: { abre: '08:00', fecha: '23:00', ativo: true },
    dom: { abre: '09:00', fecha: '21:00', ativo: false },
  }

  const [horarios, setHorarios] = useState<Record<string, { abre: string; fecha: string; ativo: boolean }>>(
    config.horarios_dias || horariosDefault
  )
  const [horariosCarregado, setHorariosCarregado] = useState<Record<string, { abre: string; fecha: string; ativo: boolean }> | null>(
    config.horarios_dias || null
  )
  const [lojaAberta, setLojaAberta] = useState(config.loja_aberta !== false)

  const [saving, setSaving] = useState(false)
  const [saveMsg, setSaveMsg] = useState<{ type: 'ok' | 'error'; text: string } | null>(null)

  // Sincronizar estado com o tenant quando ele mudar
  useEffect(() => {
    const novoHorarios = config.horarios_dias || horariosDefault
    setHorarios(novoHorarios)
    setHorariosCarregado(novoHorarios)
    setLojaAberta(config.loja_aberta !== false)
  }, [tenant?.id, config.horarios_dias, config.loja_aberta])

  // Mostrar loading enquanto nao tiver dados do tenant
  if (!tenant) {
    return (
      <div className="glass p-12 text-center">
        <div className="size-8 border-2 border-green-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-gray-500">Carregando configurações...</p>
      </div>
    )
  }

  const toggleDia = (id: string) => {
    setHorarios({ ...horarios, [id]: { ...horarios[id], ativo: !horarios[id].ativo } })
  }

  const updateHorario = (id: string, campo: 'abre' | 'fecha', valor: string) => {
    setHorarios({ ...horarios, [id]: { ...horarios[id], [campo]: valor } })
  }

  const fecharDia = (id: string) => {
    setHorarios({
      ...horarios,
      [id]: { ...horarios[id], ativo: false, abre: '00:00', fecha: '00:00' },
    })
  }

  const reabrirDia = (id: string) => {
    setHorarios({
      ...horarios,
      [id]: { ...horarios[id], ativo: true, abre: '08:00', fecha: '22:00' },
    })
  }

  const replicarParaTodos = (idOrigem: string) => {
    const origem = horarios[idOrigem]
    if (!origem || !origem.ativo) {
      toastError('Esse dia esta fechado. Abra o dia antes de replicar o horario.')
      return
    }
    const confirmar = confirm(
      `Replicar o horário ${origem.abre} às ${origem.fecha} para todos os outros dias abertos?\n\nOs dias fechados não serão alterados.`
    )
    if (!confirmar) return
    const novo: typeof horarios = { ...horarios }
    DIAS_SEMANA.forEach((d) => {
      if (d.id !== idOrigem && novo[d.id].ativo) {
        novo[d.id] = { ...novo[d.id], abre: origem.abre, fecha: origem.fecha }
      }
    })
    setHorarios(novo)
  }

  const salvarHorarios = async () => {
    setSaving(true)
    setSaveMsg(null)
    try {
      const { data: user } = await supabase.auth.getUser()
      if (!user.user) throw new Error('Sessão expirada. Faça login novamente.')
      const tid = await activeTenantId()
      if (!tid) throw new Error('Loja ativa não encontrada.')

      const configAtual = (tenant?.config || {}) as any
      const novoConfig = {
        ...configAtual,
        horarios_dias: horarios,
        // Datas especiais foram descontinuadas: limpa qualquer exceção antiga ao salvar.
        excecoes_horario: [],
        loja_aberta: lojaAberta,
      }

      const { error } = await supabase
        .from('tenants')
        .update({ config: novoConfig })
        .eq('id', tid)

      if (error) throw error

      // Log de auditoria
      await fetch('/api/auditoria', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        tenant_id: tid,
        user_id: user.user.id,
        acao: 'atualizar',
        tabela: 'tenants',
        registro_id: tid,
        dados_anteriores: configAtual,
        dados_novos: novoConfig,
      }) })

      setSaveMsg({ type: 'ok', text: 'Horários salvos com sucesso!' })
      // ATUALIZAR estado carregado com os novos valores salvos
      setHorariosCarregado(horarios)
      // recarrega tenant pra refletir
      await loadTenantFromParent?.()
    } catch (e: any) {
      setSaveMsg({ type: 'error', text: e.message || 'Erro ao salvar' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="glass p-6">
        <div className="eyebrow mb-1">Por dia da semana</div>
        <h2 className="text-lg font-semibold mb-5">Horários regulares</h2>
        <div className="space-y-2">
          {DIAS_SEMANA.map((d) => {
            const h = horarios[d.id]
            return (
              <div key={d.id} className="glass-soft p-4 flex items-center gap-3 flex-wrap">
                <button
                  onClick={() => toggleDia(d.id)}
                  className="size-9 rounded-xl flex items-center justify-center transition flex-shrink-0"
                  style={{
                    background: h.ativo ? 'var(--green)' : 'rgba(0,0,0,.06)',
                    color: h.ativo ? 'white' : 'var(--ink-muted)',
                  }}
                  title={h.ativo ? 'Desativar este dia' : 'Ativar este dia'}
                >
                  {h.ativo ? <CheckCircle2 size={16} /> : <Ban size={16} />}
                </button>
                <div className="w-24 font-semibold flex-shrink-0" style={{ color: h.ativo ? 'var(--ink)' : 'var(--ink-faint)' }}>
                  {d.nome}
                </div>
                <div className="flex gap-2 items-center flex-1 min-w-[220px]">
                  <input
                    type="time"
                    value={h.abre}
                    onChange={(e) => updateHorario(d.id, 'abre', e.target.value)}
                    disabled={!h.ativo}
                    style={{ width: 'auto', maxWidth: 130, opacity: h.ativo ? 1 : 0.4 }}
                  />
                  <span className="hint">às</span>
                  <input
                    type="time"
                    value={h.fecha}
                    onChange={(e) => updateHorario(d.id, 'fecha', e.target.value)}
                    disabled={!h.ativo}
                    style={{ width: 'auto', maxWidth: 130, opacity: h.ativo ? 1 : 0.4 }}
                  />
                </div>
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  {h.ativo ? (
                    <>
                      <button
                        onClick={() => replicarParaTodos(d.id)}
                        className="btn-ghost text-xs"
                        title="Replicar este horário para todos os dias abertos"
                        style={{ padding: '0.4rem 0.7rem', fontSize: '0.75rem' }}
                      >
                        <Copy size={12} />
                        Replicar p/ todos
                      </button>
                      <button
                        onClick={() => fecharDia(d.id)}
                        className="btn-ghost text-xs"
                        title="Marcar este dia como fechado (folga)"
                        style={{ padding: '0.4rem 0.7rem', fontSize: '0.75rem', color: '#B91C1C' }}
                      >
                        <Ban size={12} />
                        Fechar dia
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => reabrirDia(d.id)}
                      className="btn-ghost text-xs"
                      title="Reabrir este dia"
                      style={{ padding: '0.4rem 0.7rem', fontSize: '0.75rem' }}
                    >
                      <CheckCircle2 size={12} />
                      Reabrir
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        {saveMsg && (
          <div
            className="text-sm text-center p-3 rounded-2xl"
            style={{
              background: saveMsg.type === 'ok' ? 'rgba(22,163,74,.10)' : 'rgba(220,38,38,.10)',
              color: saveMsg.type === 'ok' ? '#15803D' : '#B91C1C',
            }}
          >
            {saveMsg.text}
          </div>
        )}
        <button onClick={salvarHorarios} disabled={saving} className="btn-primary w-full justify-center">
          <Save size={14} />
          {saving ? 'Salvando...' : 'Salvar horários'}
        </button>
      </div>
    </div>
  )
}

function MesasTab({ tenant }: { tenant: any }) {
  const supabase = createClient()
  const [mesas, setMesas] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [salvando, setSalvando] = useState(false)
  const [editando, setEditando] = useState<string | null>(null)
  const [msg, setMsg] = useState('')

  const [form, setForm] = useState({ numero: '', nome: '', capacidade: '4' })
  const [qrMesa, setQrMesa] = useState<MesaQr | null>(null)
  // A comanda aberta é ligada à mesa pelo número: não deixa excluir/renumerar mesa ocupada.
  const comandaAberta = async (numero: number) => {
    const tid = await activeTenantId()
    if (!tid) return false
    const { data } = await supabase.from('sessoes_mesa').select('id').eq('tenant_id', tid).eq('mesa_numero', String(numero)).eq('status', 'aberta').limit(1)
    return Boolean(data?.length)
  }
  const carregar = async () => {
    const tid = await activeTenantId()
    if (!tid) return
    setLoading(true)
    const { data } = await supabase
      .from('mesas')
      .select('*')
      .eq('tenant_id', tid)
      .order('numero')
    setMesas(data || [])
    setLoading(false)
  }

  useEffect(() => { carregar() }, [])

  const salvarMesa = async () => {
    if (!form.numero || Number(form.numero) < 1) {
      setMsg('Número da mesa é obrigatório')
      return
    }
    const tid = await activeTenantId()
    if (!tid) return
    setSalvando(true)
    setMsg('')

    const payload = {
      tenant_id: tid,
      numero: Number(form.numero),
      nome: form.nome.trim() || null,
      capacidade: Number(form.capacidade) || 4,
    }

    if (editando) {
      const atual = mesas.find(m => m.id === editando)
      if (atual && Number(atual.numero) !== payload.numero && await comandaAberta(Number(atual.numero))) {
        setMsg('⚠️ Feche a comanda aberta desta mesa antes de mudar o número')
        setSalvando(false)
        return
      }
      const { error } = await supabase
        .from('mesas')
        .update({ numero: payload.numero, nome: payload.nome, capacidade: payload.capacidade })
        .eq('id', editando)
      if (error) setMsg(error.code === '23505' ? '⚠️ Já existe uma mesa com esse número' : 'Erro: ' + error.message)
      else { setMsg('✅ Mesa atualizada'); limparForm(); carregar() }
    } else {
      const { error } = await supabase.from('mesas').insert({ ...payload, ativa: true })
      if (error) {
        if (error.code === '23505') setMsg('⚠️ Já existe uma mesa com esse número')
        else setMsg('Erro: ' + error.message)
      } else { setMsg('✅ Mesa cadastrada'); limparForm(); carregar() }
    }
    setSalvando(false)
  }

  const limparForm = () => {
    setForm({ numero: '', nome: '', capacidade: '4' })
    setEditando(null)
  }

  const editar = (m: any) => {
    setEditando(m.id)
    setForm({ numero: String(m.numero), nome: m.nome || '', capacidade: String(m.capacidade || 4) })
    setMsg('')
  }

  const toggleAtiva = async (m: any) => {
    await supabase.from('mesas').update({ ativa: !m.ativa }).eq('id', m.id)
    carregar()
  }

  const excluir = async (m: any) => {
    if (await comandaAberta(Number(m.numero))) { setMsg(`⚠️ A Mesa ${m.numero} tem comanda aberta. Feche a conta antes de excluir.`); return }
    if (!confirm(`Excluir a Mesa ${m.numero}? Pedidos antigos manterão o histórico.`)) return
    const { error } = await supabase.from('mesas').delete().eq('id', m.id)
    if (error) setMsg('Erro ao excluir: ' + error.message)
    else carregar()
  }

  return (
    <div className="space-y-5">
      {/* Cadastro e gerenciamento sempre disponíveis para todas as lojas. */}
          <div className="glass p-6">
            <h2 className="text-lg font-semibold mb-4">{editando ? '✏️ Editar mesa' : '➕ Nova mesa'}</h2>
            <div className="grid md:grid-cols-4 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-xs text-gray-500">Número *</span>
                <input
                  type="number"
                  min="1"
                  value={form.numero}
                  onChange={e => setForm({ ...form, numero: e.target.value })}
                  className="form-input"
                  placeholder="1"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-gray-500">Nome (opcional)</span>
                <input
                  value={form.nome}
                  onChange={e => setForm({ ...form, nome: e.target.value })}
                  className="form-input"
                  placeholder="Ex: Varanda"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-gray-500">Capacidade</span>
                <input
                  type="number"
                  min="1"
                  value={form.capacidade}
                  onChange={e => setForm({ ...form, capacidade: e.target.value })}
                  className="form-input"
                  placeholder="4"
                />
              </label>
              <div className="flex items-end gap-2">
                <button
                  className="btn-primary justify-center flex-1"
                  onClick={salvarMesa}
                  disabled={salvando}
                >
                  <Save size={14} />
                  {editando ? 'Atualizar' : 'Cadastrar'}
                </button>
                {editando && (
                  <button onClick={limparForm} className="btn-ghost">
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Lista de mesas */}
          <div className="glass p-6">
            <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
              <h2 className="text-lg font-semibold">Mesas cadastradas</h2>
              {tenant?.slug && mesas.some(m => m.ativa && m.qr_token) && (
                <button type="button" className="btn-ghost text-xs" onClick={() => imprimirQrMesas(tenant.slug, tenant.nome || '', mesas.filter(m => m.ativa && m.qr_token))}>
                  <Printer size={14} /> Imprimir QR de todas
                </button>
              )}
            </div>
            {loading ? (
              <p className="hint">Carregando…</p>
            ) : mesas.length === 0 ? (
              <p className="hint">Nenhuma mesa cadastrada ainda.</p>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {mesas.map((m) => (
                  <div
                    key={m.id}
                    className={`p-4 rounded-xl border ${m.ativa ? 'bg-orange-50 border-orange-200' : 'bg-gray-50 border-gray-200 opacity-60'}`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="size-12 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 flex items-center justify-center text-white font-bold text-lg shadow">
                        {m.numero}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold">{m.nome || `Mesa ${m.numero}`}</div>
                        <div className="text-xs text-gray-500">👥 Capacidade {m.capacidade || 4}</div>
                      </div>
                    </div>
                    <div className="flex gap-2 mt-3">
                      <button onClick={() => editar(m)} className="btn-ghost text-xs flex-1 justify-center">
                        <Edit2 size={12} /> Editar
                      </button>
                      {tenant?.slug && m.qr_token && (
                        <button onClick={() => setQrMesa(m)} className="btn-ghost text-xs flex-1 justify-center" title="Ver, baixar ou imprimir o QR Code desta mesa">
                          <QrCode size={12} /> QR Code
                        </button>
                      )}
                      <button onClick={() => toggleAtiva(m)} className="btn-ghost text-xs flex-1 justify-center">
                        {m.ativa ? '⏸️ Desativar' : '▶️ Ativar'}
                      </button>
                      <button onClick={() => excluir(m)} className="btn-ghost text-xs text-red-600">
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
      {msg && <p className="text-sm text-center text-gray-700">{msg}</p>}
      {qrMesa && tenant?.slug && <MesaQrModal mesa={qrMesa} slug={tenant.slug} lojaNome={tenant.nome || ''} onClose={() => setQrMesa(null)} />}
    </div>
  )
}

function EntregasTab() {
  const empty = { id: '', bairro: '', taxa: 0, prazo_min: '', ativo: true }
  const [data,setData]=useState<any>({bairros:[],config:{valor_km:2,minimo:5,max_km:20,arredondamento:'ceil'},origem:{}})
  const [form,setForm]=useState<any>(empty); const [metodo,setMetodo]=useState<'bairro'|'km'>('bairro'); const [query,setQuery]=useState(''); const [suggestions,setSuggestions]=useState<any[]>([]); const [mapOk,setMapOk]=useState<boolean|null>(null); const [preview,setPreview]=useState<any>(null); const [msg,setMsg]=useState('')
  const load=async()=>{const r=await fetch('/api/configuracoes/entregas',{cache:'no-store'});const b=await r.json();if(r.ok){setData({...b,config:{valor_km:2,minimo:5,max_km:12,arredondamento:"none",...b.config}});setMetodo(b.config?.metodo||'bairro');setQuery(b.origem?.endereco||'')}}
  useEffect(()=>{load();fetch('/api/mapbox',{cache:'no-store'}).then(r=>r.json()).then(b=>setMapOk(Boolean(b.configured))).catch(()=>setMapOk(false))},[])
  useEffect(()=>{if(metodo!=="km"||query===data.origem?.endereco||query.length<3)return setSuggestions([]);const timer=setTimeout(async()=>{const r=await fetch('/api/mapbox',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'search',query})});const b=await r.json();setSuggestions(b.suggestions||[])},350);return()=>clearTimeout(timer)},[query,metodo,data.origem?.endereco])
  const saveBairro=async()=>{const r=await fetch('/api/configuracoes/entregas',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(form)});const b=await r.json();setMsg(r.ok?'Bairro salvo.':b.error);if(r.ok){setForm(empty);load()}}
  const remove=async(id:string)=>{if(!confirm('Excluir este bairro?'))return;await fetch(`/api/configuracoes/entregas?id=${id}`,{method:'DELETE'});load()}
  const selectPlace=(place:any)=>{setData((d:any)=>({...d,origem:{endereco:place.label,latitude:place.latitude,longitude:place.longitude}}));setQuery(place.label);setSuggestions([])}
  const saveKm=async()=>{if(metodo==='km'&&mapOk!==true)return setMsg('Entrega por km indisponível agora. Use o método por bairro.');if(metodo==='km'&&(data.origem?.latitude==null||!query.trim()))return setMsg('Informe a origem e marque a loja no mapa.');const config={...data.config,metodo};const r=await fetch('/api/configuracoes/entregas',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'km',metodo,config,origem:{...data.origem,endereco:query}})});setMsg(r.ok?'Configuração salva.':(await r.json()).error)}
  const calcPreview=async()=>{if(!preview?.longitude||!data.origem?.longitude)return;const r=await fetch('/api/mapbox',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'route',origem:data.origem,destino:preview})});const b=await r.json();if(r.ok){const raw=Math.max(Number(data.config.minimo)||0,b.km*Number(data.config.valor_km||0));if(data.config.faixas&&b.km>data.config.max_km){setMsg('Fora da área de entrega');return}const taxa=data.config.faixas?data.config.faixas.find((f:any)=>b.km<=f.ate)?.taxa:data.config.arredondamento==='ceil'?Math.ceil(raw):data.config.arredondamento==='round'?Math.round(raw):raw;setPreview({...preview,...b,taxa})}else setMsg(b.error)}
  return <div className="space-y-5">
    <div className="glass p-6"><h2 className="text-lg font-semibold mb-4">Método da taxa</h2><div className="grid grid-cols-2 gap-3">{(['bairro','km'] as const).map(v=><button key={v} disabled={v==='km'&&mapOk===false} onClick={()=>{if(v==='km'&&mapOk!==true){setMsg('Entrega por km indisponível. Mantenha o frete por bairro.');return}setMetodo(v)}} className="p-4 rounded-xl border disabled:opacity-50 disabled:cursor-not-allowed" style={{borderColor:metodo===v?'var(--green)':'var(--line)'}}>{v==='bairro'?'Por bairro':'Por quilômetro'}</button>)}</div>{metodo==='bairro'&&<button className="btn-primary mt-3" onClick={saveKm}>Usar frete por bairro</button>}</div>
    {metodo==='bairro'?<><div className="glass p-6"><h2 className="text-lg font-semibold mb-4">{form.id?'Editar':'Novo'} bairro</h2><div className="grid md:grid-cols-5 gap-3"><input placeholder="Bairro" value={form.bairro} onChange={e=>setForm({...form,bairro:e.target.value})} className="form-input"/><NumericInput step=".01" placeholder="Taxa" value={form.taxa} onValueChange={v=>setForm({...form,taxa:v??0})} className="form-input"/><input type="number" placeholder="Prazo (min)" value={form.prazo_min} onChange={e=>setForm({...form,prazo_min:e.target.value})} className="form-input"/><label className="flex items-center gap-2"><input type="checkbox" checked={form.ativo} onChange={e=>setForm({...form,ativo:e.target.checked})}/>Ativo</label><button className="btn-primary justify-center" onClick={saveBairro}><Save size={14}/>Salvar</button></div></div><div className="glass p-6 space-y-2">{data.bairros.map((b:any)=><div key={b.id} className="glass-soft p-3 flex items-center gap-3"><MapPin size={15}/><b className="flex-1">{b.bairro}</b><span>{formatCurrency(Number(b.taxa))}{b.prazo_min?` · ${b.prazo_min} min`:''}</span><span className={b.ativo?'text-green-700':'text-gray-400'}>{b.ativo?'Ativo':'Inativo'}</span><button onClick={()=>setForm({...b,prazo_min:b.prazo_min||''})}>Editar</button><button className="text-red-600" onClick={()=>remove(b.id)}>Excluir</button></div>)}</div></>:<div className="glass p-6 space-y-4"><h2 className="text-lg font-semibold">Taxa por distância real</h2><div className="relative"><label>Origem da loja</label><input value={query} onChange={e=>{setQuery(e.target.value);setData((d:any)=>({...d,origem:{...d.origem,latitude:null,longitude:null}}))}} placeholder="Busque o endereço de origem" className="form-input"/><div className="absolute z-20 bg-white shadow rounded-xl w-full">{suggestions.map(s=><button className="block w-full text-left p-2" key={s.id} onClick={()=>selectPlace(s)}>{s.label}</button>)}</div></div>{mapOk===false&&<div className="p-3 bg-amber-50 text-amber-800 rounded-xl">Mapa indisponível: consulte o suporte. Bairro continua funcionando.</div>}<CoordinateMap onMove={()=>setData((d:any)=>({...d,origem:{...d.origem,latitude:null,longitude:null}}))} value={data.origem} onChange={(p:any)=>setData((d:any)=>({...d,origem:{...d.origem,...p}}))}/>{Array.isArray(data.config.faixas)?<div className="p-4 rounded-xl bg-green-50 text-center text-green-950"><b>Frete por distância percorrida</b>{data.config.faixas.map((f:any)=><p key={f.ate}>Até {f.ate} km • R$ {Number(f.taxa).toFixed(2).replace('.',',')}</p>)}<p className="mt-2">{data.config.areas?.join(' / ')}</p></div>:<div className="grid md:grid-cols-4 gap-3"><FieldNum label="R$/km" value={data.config.valor_km} onChange={(v:number)=>setData((d:any)=>({...d,config:{...d.config,valor_km:v}}))}/><FieldNum label="Taxa mínima" value={data.config.minimo} onChange={(v:number)=>setData((d:any)=>({...d,config:{...d.config,minimo:v}}))}/><FieldNum label="Distância máxima (km)" value={data.config.max_km} onChange={(v:number)=>setData((d:any)=>({...d,config:{...d.config,max_km:v}}))}/><label>Arredondamento<select value={data.config.arredondamento} onChange={e=>setData((d:any)=>({...d,config:{...d.config,arredondamento:e.target.value}}))} className="form-input"><option value="ceil">Para cima</option><option value="round">Mais próximo</option><option value="none">Centavos</option></select></label></div>}<button className="btn-primary" onClick={saveKm}>Salvar taxa por km</button><div className="border-t pt-4"><h3 className="font-semibold">Prévia de rota</h3><input className="form-input mt-2" placeholder="Longitude destino" onChange={e=>setPreview({...preview,longitude:Number(e.target.value)})}/><input className="form-input mt-2" placeholder="Latitude destino" onChange={e=>setPreview({...preview,latitude:Number(e.target.value)})}/><button className="btn-ghost mt-2" onClick={calcPreview}>Calcular rota</button>{preview?.km&&<p className="mt-2"><b>{preview.km.toFixed(2)} km</b> · {preview.minutos} min · taxa {formatCurrency(preview.taxa)}</p>}</div></div>}{msg&&<p className="text-sm text-center">{msg}</p>}
    <TempoPicoSection />
  </div>
}

function FieldNum({label,value,onChange}:{label:string,value:any,onChange:(v:number)=>void}){return <label>{label}<NumericInput step=".01" value={value??''} onValueChange={v=>onChange(v??0)}/></label>}

function TempoPicoSection() {
  const { success: toastSuccess, error: toastError } = useToast()
  const [loading, setLoading] = useState(true)
  const [tempoExtraGlobal, setTempoExtraGlobal] = useState(0)
  const [recorrentes, setRecorrentes] = useState<Array<{ id: string; dia_semana: string; tempo_extra_minutos: number }>>([])
  const [especificas, setEspecificas] = useState<Array<{ id: string; data: string; tempo_extra_minutos: number; motivo: string | null }>>([])
  const [novaData, setNovaData] = useState('')
  const [novoMotivo, setNovoMotivo] = useState('')
  const [novaDataExtra, setNovaDataExtra] = useState(30)
  const [salvando, setSalvando] = useState(false)

  const DIAS = [
    { id: 'seg', nome: 'Seg' },
    { id: 'ter', nome: 'Ter' },
    { id: 'qua', nome: 'Qua' },
    { id: 'qui', nome: 'Qui' },
    { id: 'sex', nome: 'Sex' },
    { id: 'sab', nome: 'Sáb' },
    { id: 'dom', nome: 'Dom' },
  ] as const

  async function load() {
    setLoading(true)
    const r = await fetch('/api/configuracoes/tempo-pico', { cache: 'no-store' })
    const b = await r.json()
    if (r.ok) {
      setTempoExtraGlobal(b.tempo_extra_global ?? 0)
      setRecorrentes(b.dias_pico_recorrentes || [])
      setEspecificas(b.datas_especificas || [])
    } else {
      toastError('Erro ao carregar', b.error)
    }
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  async function salvarGlobal() {
    setSalvando(true)
    const r = await fetch('/api/configuracoes/tempo-pico', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tipo: 'global', tempo_preparo_extra_minutos: tempoExtraGlobal }),
    })
    const b = await r.json()
    setSalvando(false)
    if (!r.ok) return toastError('Erro ao salvar', b.error)
    toastSuccess('Tempo extra global salvo')
  }

  async function toggleRecorrente(diaId: string, ativo: boolean) {
    if (ativo) {
      const item = recorrentes.find((x) => x.dia_semana === diaId)
      if (!item) return
      const r = await fetch(`/api/configuracoes/tempo-pico?id=${item.id}`, { method: 'DELETE' })
      if (r.ok) { toastSuccess(`${DIAS.find((d) => d.id === diaId)?.nome} removido dos picos`); load() }
    } else {
      const r = await fetch('/api/configuracoes/tempo-pico', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipo: 'recorrente', dia_semana: diaId, tempo_extra_minutos: tempoExtraGlobal || 30 }),
      })
      const b = await r.json()
      if (!r.ok) return toastError('Erro', b.error)
      toastSuccess(`${DIAS.find((d) => d.id === diaId)?.nome} marcado como pico`)
      load()
    }
  }

  async function atualizarExtraRecorrente(id: string, n: number) {
    const item = recorrentes.find((x) => x.id === id)
    if (!item) return
    const r = await fetch('/api/configuracoes/tempo-pico', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tipo: 'recorrente', dia_semana: item.dia_semana, tempo_extra_minutos: n }),
    })
    if (r.ok) load()
    else toastError('Erro ao atualizar', (await r.json()).error)
  }

  async function adicionarDataEspecifica() {
    if (!novaData) return toastError('Selecione uma data')
    const r = await fetch('/api/configuracoes/tempo-pico', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tipo: 'especifica',
        data: novaData,
        tempo_extra_minutos: novaDataExtra,
        motivo: novoMotivo || null,
      }),
    })
    const b = await r.json()
    if (!r.ok) return toastError('Erro ao adicionar', b.error)
    toastSuccess('Data de pico adicionada')
    setNovaData('')
    setNovoMotivo('')
    setNovaDataExtra(30)
    load()
  }

  async function removerDataEspecifica(id: string) {
    if (!confirm('Remover esta data de pico?')) return
    const r = await fetch(`/api/configuracoes/tempo-pico?id=${id}`, { method: 'DELETE' })
    if (r.ok) { toastSuccess('Removido'); load() }
    else toastError('Erro ao remover', (await r.json()).error)
  }

  if (loading) {
    return (
      <div className="glass p-6">
        <h2 className="text-lg font-semibold mb-4">Tempo de preparo em dias de pico</h2>
        <p className="hint">Carregando…</p>
      </div>
    )
  }

  return (
    <div className="glass p-6 space-y-4">
      <div>
        <div className="eyebrow mb-1">Configuração</div>
        <h2 className="text-lg font-semibold">Tempo de preparo em dias de pico</h2>
        <p className="hint text-sm mt-1">
          Adiciona minutos extras ao tempo estimado exibido no cardápio público nos dias configurados.
        </p>
      </div>

      <div className="glass-soft p-4 space-y-3">
        <label className="block">
          <span className="text-sm font-medium" style={{ color: '#172033' }}>
            Tempo extra global (minutos)
          </span>
          <p className="hint text-xs mb-2">
            Aplicado em dias recorrentes e datas específicas (pode ser sobrescrito por data).
          </p>
          <div className="flex gap-2">
            <NumericInput
              min={0}
              max={240}
              className="form-input flex-1"
              value={tempoExtraGlobal}
              onValueChange={v => setTempoExtraGlobal(Math.max(0, Math.min(240, v ?? 0)))}
            />
            <button onClick={salvarGlobal} disabled={salvando} className="btn-primary">
              <Save size={14} /> Salvar
            </button>
          </div>
        </label>
      </div>

      <div>
        <h3 className="text-sm font-semibold mb-2" style={{ color: '#172033' }}>
          Dias da semana com pico recorrente
        </h3>
        <div className="flex flex-wrap gap-2">
          {DIAS.map((d) => {
            const ativo = recorrentes.some((r) => r.dia_semana === d.id)
            const item = recorrentes.find((r) => r.dia_semana === d.id)
            return (
              <div key={d.id} className={`px-3 py-2 rounded-xl border flex items-center gap-2 ${ativo ? 'border-amber-400 bg-amber-50' : 'border-gray-200 bg-white'}`}>
                <button
                  type="button"
                  onClick={() => toggleRecorrente(d.id, ativo)}
                  className="text-sm font-medium"
                  style={{ color: ativo ? '#92400E' : '#172033' }}
                >
                  {d.nome}
                </button>
                {ativo && item && (
                  <NumericInput
                    min={0}
                    max={240}
                    className="w-16 text-xs form-input"
                    value={item.tempo_extra_minutos}
                    onValueChange={v => atualizarExtraRecorrente(item.id, Math.max(0, Math.min(240, v ?? 0)))}
                  />
                )}
              </div>
            )
          })}
        </div>
      </div>

      <div>
        <h3 className="text-sm font-semibold mb-2" style={{ color: '#172033' }}>
          Datas específicas (feriados, eventos)
        </h3>
        <div className="glass-soft p-3 space-y-2 mb-3">
          <div className="grid md:grid-cols-4 gap-2">
            <input
              type="date"
              className="form-input"
              value={novaData}
              onChange={(e) => setNovaData(e.target.value)}
            />
            <NumericInput
              min={0}
              max={240}
              placeholder="+ min"
              className="form-input"
              value={novaDataExtra}
              onValueChange={v => setNovaDataExtra(Math.max(0, Math.min(240, v ?? 0)))}
            />
            <input
              type="text"
              placeholder="Motivo (ex: Natal)"
              className="form-input md:col-span-1"
              value={novoMotivo}
              onChange={(e) => setNovoMotivo(e.target.value)}
            />
            <button onClick={adicionarDataEspecifica} className="btn-primary justify-center">
              <Plus size={14} /> Adicionar
            </button>
          </div>
        </div>
        <div className="space-y-2">
          {especificas.length === 0 ? (
            <p className="hint text-sm">Nenhuma data específica cadastrada.</p>
          ) : (
            especificas.map((d) => (
              <div key={d.id} className="glass-soft p-3 flex items-center gap-3">
                <Calendar size={14} style={{ color: '#697386' }} />
                <b className="flex-1">
                  {formatBrasilia(d.data,'date')}
                  {d.motivo ? <span className="hint text-xs ml-2">· {d.motivo}</span> : null}
                </b>
                <span className="text-sm font-medium" style={{ color: '#B55C00' }}>+{d.tempo_extra_minutos} min</span>
                <button onClick={() => removerDataEspecifica(d.id)} className="text-red-600 hover:bg-red-50 rounded p-1">
                  <Trash2 size={14} />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
function PagamentosTab({ tenant }: { tenant: any }) {
  const supabase = createClient()
  const config = (tenant?.config || {}) as any

  // Defaults
  const defaultFormas = {
    dinheiro: true,
    pix: true,
    cartao_credito: false,
    cartao_debito: false,
  }

  const [pagamentos, setPagamentos] = useState(config.formas_pagamento_aceitas || defaultFormas)
  const [pagamentosCarregado, setPagamentosCarregado] = useState<Record<string, boolean> | null>(
    config.formas_pagamento_aceitas || null
  )
  const [trocoMax, setTrocoMax] = useState(config.troco_maximo || 100)
  const [saving, setSaving] = useState(false)
  const [saveMsg, setSaveMsg] = useState<{ type: 'ok' | 'error'; text: string } | null>(null)
  const [hasChanges, setHasChanges] = useState(false)

  // Sincroniza estado quando tenant/config muda
  useEffect(() => {
    const configAtual = (tenant?.config || {}) as any
    const novasFormas = configAtual.formas_pagamento_aceitas || defaultFormas
    setPagamentos(novasFormas)
    setPagamentosCarregado(novasFormas)
    setTrocoMax(configAtual.troco_maximo || 100)
    setHasChanges(false)
  }, [tenant?.id, JSON.stringify(config.formas_pagamento_aceitas)])

  // Mostrar loading enquanto nao tiver tenant
  if (!tenant) {
    return (
      <div className="glass p-12 text-center">
        <div className="size-8 border-2 border-green-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-gray-500">Carregando configurações...</p>
      </div>
    )
  }

  // Detecta mudanças
  const handleToggle = (id: string) => {
    const novo = { ...pagamentos, [id]: !pagamentos[id] }
    setPagamentos(novo)
    setHasChanges(true)
  }

  const formas = [
    { id: 'dinheiro', nome: 'Dinheiro', desc: 'Pagamento em espécie na entrega', emoji: '💵' },
    { id: 'pix', nome: 'PIX', desc: 'Transferência instantânea', emoji: '🔑' },
    { id: 'cartao_credito', nome: 'Cartão de Crédito', desc: 'Máquina na entrega', emoji: '💳' },
    { id: 'cartao_debito', nome: 'Cartão de Débito', desc: 'Máquina na entrega', emoji: '💳' },
  ]

  const salvar = async () => {
    setSaving(true)
    setSaveMsg(null)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error('Sessão expirada')
      const tid = await activeTenantId()
      if (!tid) throw new Error('Loja ativa não encontrada.')

      const configAtual = (tenant?.config || {}) as any
      const novoConfig = {
        ...configAtual,
        formas_pagamento_aceitas: pagamentos,
        troco_maximo: trocoMax,
      }

      const { error } = await supabase
        .from('tenants')
        .update({ config: novoConfig })
        .eq('id', tid)
      if (error) throw error

      // Auditoria
      await fetch('/api/auditoria', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        tenant_id: tid,
        user_id: user.id,
        acao: 'atualizar',
        tabela: 'tenants',
        registro_id: tid,
        dados_anteriores: { formas_pagamento_aceitas: configAtual.formas_pagamento_aceitas, troco_maximo: configAtual.troco_maximo },
        dados_novos: { formas_pagamento_aceitas: pagamentos, troco_maximo: trocoMax },
      }) })

      setSaveMsg({ type: 'ok', text: 'Formas de pagamento salvas com sucesso!' })
      setHasChanges(false)
      // ATUALIZAR estado carregado com os valores salvos
      setPagamentosCarregado(pagamentos)
    } catch (e: any) {
      setSaveMsg({ type: 'error', text: e.message || 'Erro ao salvar' })
    } finally {
      setSaving(false)
      setTimeout(() => setSaveMsg(null), 5000)
    }
  }

  return (
    <div className="space-y-5">
      <div className="glass p-6">
        <div className="flex items-center justify-between mb-5">
          <div>
            <div className="eyebrow mb-1">Aceitar</div>
            <h2 className="text-lg font-semibold">Formas de pagamento</h2>
          </div>
          {/* Indicador de status */}
          <div className="flex items-center gap-2">
            {saving ? (
              <span className="text-sm text-gray-500">Salvando...</span>
            ) : hasChanges ? (
              <span className="text-sm text-amber-600 font-medium">⚠️ Alterações não salvas</span>
            ) : (
              <span className="text-sm text-green-600 font-medium">✓ Salvo</span>
            )}
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {formas.map((f) => {
            const ativo = pagamentos[f.id]
            return (
              <button
                key={f.id}
                onClick={() => handleToggle(f.id)}
                className="text-left p-4 rounded-2xl flex items-center gap-3 transition border-2"
                style={
                  ativo
                    ? { background: 'rgba(22,163,74,.08)', border: '2px solid rgba(22,163,74,.4)' }
                    : { background: 'rgba(255,255,255,.5)', border: '1px solid var(--line)' }
                }
              >
                <div className="size-10 rounded-xl flex items-center justify-center text-2xl" style={{
                  background: ativo ? 'rgba(22,163,74,.14)' : 'rgba(0,0,0,.04)',
                }}>
                  {f.emoji}
                </div>
                <div className="flex-1">
                  <div className="text-sm font-semibold">{f.nome}</div>
                  <div className="hint text-xs">{f.desc}</div>
                </div>
                <div className="size-5 rounded-md flex items-center justify-center" style={{
                  background: ativo ? 'var(--green)' : 'rgba(0,0,0,.06)',
                  color: 'white',
                }}>
                  {ativo ? '✓' : ''}
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {pagamentos.dinheiro && (
        <div className="glass p-6">
          <div className="eyebrow mb-1">Troco</div>
          <h2 className="text-lg font-semibold mb-3">Troco máximo disponível</h2>
          <p className="hint mb-4">Valor máximo que sua loja consegue dar de troco</p>
          <div className="flex gap-2 items-center">
            <span className="hint">R$</span>
            <NumericInput
              value={trocoMax}
              onValueChange={v => setTrocoMax(v ?? 0)}
              style={{ width: 150 }}
              step="0.01"
            />
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2">
        {saveMsg && (
          <div
            className="text-sm text-center p-3 rounded-2xl"
            style={{
              background: saveMsg.type === 'ok' ? 'rgba(22,163,74,.10)' : 'rgba(220,38,38,.10)',
              color: saveMsg.type === 'ok' ? '#15803D' : '#B91C1C',
            }}
          >
            {saveMsg.text}
          </div>
        )}
        <button
          onClick={salvar}
          disabled={saving}
          className={`w-full justify-center flex items-center gap-2 px-6 py-3 rounded-xl font-semibold transition-all ${
            hasChanges
              ? 'bg-green-600 text-white hover:bg-green-700 shadow-lg'
              : 'bg-gray-100 text-gray-500 cursor-not-allowed'
          }`}
        >
          <Save size={14} />
          {saving ? 'Salvando...' : hasChanges ? '💾 Salvar alterações' : '✓ Salvo'}
        </button>
      </div>
    </div>
  )
}

function PerfilEditavel({tenant,onSaved,onReload}:{tenant:any;onSaved:()=>Promise<void>;onReload?:()=>Promise<void>}) {
  const { error: toastError, success: toastSuccess } = useToast()
  const [form,setForm]=useState<any>(null);
  const [status,setStatus]=useState<any>(null);
  const [saving,setSaving]=useState(false);
  const [uploading,setUploading]=useState(false)
  const [loaded, setLoaded] = useState(false)

  // Inicializa form quando tenant carrega
  useEffect(()=>{
    if(tenant){
      setForm({
        nome: tenant.nome || '',
        cpf: tenant.cpf || '',
        cnpj: tenant.cnpj || '',
        telefone: tenant.telefone || '',
        endereco: tenant.endereco || '',
        numero: tenant.numero || '',
        cidade: tenant.cidade || '',
        estado: tenant.estado || '',
        bairro: tenant.bairro || '',
        complemento: tenant.complemento || '',
        cep: tenant.cep || '',
        email: tenant.email || '',
        slug: tenant.slug || '',
        logo_url: tenant.logo_url || '',
        cor_principal: tenant.cor_principal || '',
        tipo_estabelecimento: tenant.tipo_estabelecimento || '',
      })
      setLoaded(true)
    }
  },[tenant])

  useEffect(()=>{if(!form || !form.slug)return;const timer=setTimeout(async()=>{const r=await fetch(`/api/perfil-loja?slug=${encodeURIComponent(form.slug)}`);setStatus(await r.json())},350);return()=>clearTimeout(timer)},[form?.slug])
  const change=(key:string,value:any)=>setForm((f:any)=>({...f,[key]:value}))
  const upload=async(file:File)=>{setUploading(true);const fd=new FormData();fd.append('file',file);const r=await fetch('/api/upload-logo',{method:'POST',body:fd});const b=await r.json();setUploading(false);if(r.ok){change('logo_url',b.url);toastSuccess('Logo enviado')}else toastError(b.error)}
  const save=async()=>{setSaving(true);const r=await fetch('/api/perfil-loja',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(form)});const b=await r.json();setSaving(false);if(!r.ok){toastError(b.error);return}change('slug',b.slug);await onSaved();toastSuccess('Perfil atualizado')}
  const fields=[
    ['nome','Nome do negócio'],
    ['cpf','CPF do responsável'],
    ['cnpj','CNPJ'],
    ['telefone','WhatsApp'],
    ['email','E-mail'],
    ['endereco','Endereço'],
    ['numero','Número'],
    ['bairro','Bairro'],
    ['complemento','Complemento'],
    ['cep','CEP'],
    ['cidade','Cidade'],
    ['estado','UF'],
  ]
  if (!form) {
    return (
      <div className="space-y-5">
        <div className="glass p-6 text-center">
          <p className="hint mb-3">Carregando dados do seu cadastro...</p>
          {onReload && (
            <button onClick={onReload} className="btn-primary">
              🔄 Recarregar dados
            </button>
          )}
        </div>
      </div>
    )
  }

  return <div className="space-y-5">
    {!loaded && onReload && (
      <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-3 flex items-center justify-between">
        <p className="text-sm text-yellow-800">⚠️ Dados não carregados</p>
        <button onClick={onReload} className="text-sm px-3 py-1 bg-yellow-600 text-white rounded-lg">
          🔄 Recarregar
        </button>
      </div>
    )}
    <div className="glass p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold">Logo da loja</h2>
        {onReload && (
          <button onClick={onReload} className="text-xs text-blue-600 hover:underline">
            🔄 Recarregar dados
          </button>
        )}
      </div>
      <div className="flex items-center gap-4">
        {form.logo_url?
          <img src={form.logo_url} className="size-24 rounded-2xl object-contain bg-white" alt="Logo"/>:
          <div className="size-24 rounded-2xl bg-gray-100 grid place-items-center"><ImageIcon/></div>
        }
        <label className="btn-ghost cursor-pointer">
          <Upload size={15}/>
          {uploading?'Enviando...':'Alterar logo'}
          <input hidden type="file" accept="image/jpeg,image/png,image/webp,image/svg+xml" onChange={e=>{const f=e.target.files?.[0];if(f)upload(f)}}/>
        </label>
      </div>
    </div>
    <div className="glass p-6">
      <h2 className="text-lg font-semibold mb-4">Dados do estabelecimento</h2>
      <div className="grid md:grid-cols-2 gap-4">
        {fields.map(([key,label])=>(
          <div key={key}>
            <label className="block text-sm font-medium mb-1">{label}</label>
            <input
              className="form-input w-full"
              value={form[key]||''}
              onChange={e=>change(key,e.target.value)}
              placeholder={label}
            />
          </div>
        ))}
      </div>
      <div className="mt-4">
        <label className="block text-sm font-medium mb-1">Slug público</label>
        <div className="flex gap-2 items-center">
          <span className="py-3 text-sm text-gray-500">wedelivery.site/cardapio/</span>
          <input
            className="form-input flex-1"
            value={form.slug||''}
            onChange={e=>change('slug',e.target.value.toLowerCase().replace(/[^a-z0-9-]/g,'-'))}
            placeholder="nome-da-loja"
          />
        </div>
        {status&&(
          <p className={`text-xs mt-1 ${status.available?'text-green-700':'text-red-600'}`}>
            {status.available?'✓ Disponível':`✗ Indisponível${status.suggestions?.length?`. Sugestões: ${status.suggestions.join(', ')}`:''}`}
          </p>
        )}
      </div>
      <button className="btn-primary mt-5" disabled={saving||status?.available===false} onClick={save}>
        <Save size={15}/>
        {saving?'Salvando...':'Salvar perfil'}
      </button>
    </div>
  </div>
}
