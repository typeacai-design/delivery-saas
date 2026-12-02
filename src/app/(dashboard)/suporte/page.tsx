'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ChevronDown, Plus } from 'lucide-react'
import { areasSuporte, imagensSuporte, limiteAnexosSuporte } from '@/lib/suporte'
import { formatBrasilia } from '@/lib/brasilia'

type Ticket = {
  id: string
  assunto: string
  descricao: string
  area: string | null
  afetado: 'cliente' | 'lojista' | null
  status: 'aberto' | 'em_andamento' | 'resolvido' | 'fechado' | 'cancelado'
  resposta_admin: string | null
  anexos: string[]
  created_at: string
}

const aberto = (ticket: Ticket) => ['aberto', 'em_andamento'].includes(ticket.status)
const statusLabel = { aberto: 'Aberto', em_andamento: 'Em andamento', resolvido: 'Resolvido', fechado: 'Encerrado', cancelado: 'Cancelado' }

export default function SuportePage() {
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [tab, setTab] = useState<'abertos' | 'resolvidos'>('abertos')
  const [showForm, setShowForm] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [alvo, setAlvo] = useState('')
  const [expandido, setExpandido] = useState('')
  const carregar = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch('/api/tickets', { cache: 'no-store', signal })
      if (!res.ok) throw new Error()
      const data = await res.json()
      if (signal?.aborted) return
      const alvoUrl = new URLSearchParams(window.location.search).get('chamado')
      const lista: Ticket[] = data.tickets
      setTickets(lista)
      if (alvoUrl) setAlvo(alvoUrl)
    } catch {
      if (!signal?.aborted) setErro('Não foi possível carregar os chamados.')
    } finally {
      if (!signal?.aborted) setCarregando(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void carregar(controller.signal)
    return () => controller.abort()
  }, [carregar])

  useEffect(() => {
    const ticket = tickets.find(item => item.id === alvo)
    if (!ticket) return
    setTab(aberto(ticket) ? 'abertos' : 'resolvidos')
    setExpandido(ticket.id)
  }, [alvo, tickets])

  async function enviar(init: RequestInit) {
    setOcupado(true)
    setErro('')
    try {
      const res = await fetch('/api/tickets', init)
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        throw new Error(data?.error || 'Não foi possível salvar o chamado.')
      }
      if (init.method === 'POST') {
        setShowForm(false)
        setTab('abertos')
      }
      await carregar()
    } catch (error) {
      setErro(error instanceof Error ? error.message : 'Não foi possível salvar o chamado.')
    } finally {
      setOcupado(false)
    }
  }

  function abrir(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const files = form.getAll('imagens').filter((item): item is File => item instanceof File && item.size > 0)
    if (files.length > 3 || files.some(file => !imagensSuporte.includes(file.type)) ||
        files.reduce((size, file) => size + file.size, 0) > limiteAnexosSuporte) {
      setErro('Envie até 3 imagens PNG, JPEG ou WebP, com até 3 MB no total.')
      return
    }
    void enviar({ method: 'POST', body: form })
  }

  function alterar(ticket: Ticket, status: 'cancelado' | 'fechado') {
    void enviar({
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: ticket.id, status }),
    })
  }

  const visiveis = tickets.filter(ticket => aberto(ticket) === (tab === 'abertos'))

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Chamados de suporte</h1>
        <button type="button" onClick={() => setShowForm(value => !value)} className="btn-primary" aria-expanded={showForm}>
          <Plus size={16} aria-hidden="true" /> Novo chamado
        </button>
      </div>

      {erro && <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-800">{erro}</p>}
      {showForm && (
        <form onSubmit={abrir} className="glass-soft space-y-4 rounded-2xl p-4 sm:p-6">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1">Onde aconteceu?
              <select name="area" required defaultValue=""><option value="" disabled>Selecione a área</option>
                {areasSuporte.map(area => <option key={area}>{area}</option>)}
              </select>
            </label>
            <label className="grid gap-1">Quem foi afetado?
              <select name="afetado" required defaultValue="">
                <option value="" disabled>Selecione quem foi afetado</option>
                <option value="lojista">Lojista ou equipe</option><option value="cliente">Cliente final</option>
              </select>
            </label>
            <label className="grid gap-1">Tipo de chamado
              <select name="categoria" defaultValue="duvida">
                <option value="duvida">Dúvida</option><option value="bug">Problema ou bug</option>
                <option value="billing">Cobrança</option><option value="sugestao">Sugestão de melhoria</option>
              </select>
            </label>
            <label className="grid gap-1">Prioridade
              <select name="prioridade" defaultValue="normal">
                <option value="baixa">Baixa</option><option value="normal">Normal</option>
                <option value="alta">Alta</option><option value="urgente">Urgente</option>
              </select>
            </label>
          </div>
          <label className="grid gap-1">Título
            <input name="assunto" required maxLength={150} />
          </label>
          <label className="grid gap-1">Descrição
            <textarea name="descricao" required rows={4} maxLength={5000} placeholder="Conte o que aconteceu e quais passos levaram ao problema." />
          </label>
          <label className="grid gap-1 text-sm">Imagens (opcional, até 3 MB no total)
            <input name="imagens" type="file" accept={imagensSuporte.join(',')} multiple />
          </label>
          <button type="submit" disabled={ocupado} className="btn-primary">{ocupado ? 'Salvando…' : 'Enviar chamado'}</button>
        </form>
      )}

      <div className="flex gap-2" role="group" aria-label="Situação dos chamados">
        <button type="button" aria-pressed={tab === 'abertos'} className={tab === 'abertos' ? 'btn-primary' : 'glass rounded-xl px-3'} onClick={() => setTab('abertos')}>Abertos</button>
        <button type="button" aria-pressed={tab === 'resolvidos'} className={tab === 'resolvidos' ? 'btn-primary' : 'glass rounded-xl px-3'} onClick={() => setTab('resolvidos')}>Resolvidos</button>
      </div>

      {carregando && <p role="status">Carregando chamados…</p>}
      {!carregando && !erro && !visiveis.length && <p className="glass-soft rounded-2xl p-5">Nenhum chamado nesta aba.</p>}
      <ul className="space-y-2">
        {visiveis.map(ticket => (
          <li key={ticket.id} className="glass-soft rounded-2xl">
            <h2>
              <button type="button" aria-expanded={expandido === ticket.id} aria-controls={`chamado-${ticket.id}`} onClick={() => setExpandido(atual => atual === ticket.id ? '' : ticket.id)}
                className="flex w-full items-center justify-between gap-2 rounded-2xl p-4 text-left font-semibold">
                {ticket.assunto}<ChevronDown size={16} aria-hidden="true" className={expandido === ticket.id ? 'shrink-0 rotate-180' : 'shrink-0'} />
              </button>
            </h2>
            <div id={`chamado-${ticket.id}`} hidden={expandido !== ticket.id} className="space-y-3 px-4 pb-4 text-sm">
              <p className="whitespace-pre-wrap break-words">{ticket.descricao}</p>
              <p className="hint">{[statusLabel[ticket.status], ticket.area, ticket.afetado === 'cliente' ? 'Cliente final' : ticket.afetado && 'Lojista ou equipe', formatBrasilia(ticket.created_at, 'datetime')].filter(Boolean).join(' · ')}</p>
              {ticket.resposta_admin && <div className="rounded-xl bg-blue-50 p-3 text-blue-900"><strong>Resposta do suporte</strong><p className="whitespace-pre-wrap break-words">{ticket.resposta_admin}</p></div>}
              {ticket.anexos.map((url, i) => <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="mr-3 inline-block underline">Imagem {i + 1}</a>)}
              {aberto(ticket) && <div className="flex flex-wrap gap-2">
                <button type="button" disabled={ocupado} className="glass rounded-xl px-3 py-2 text-red-800" onClick={() => alterar(ticket, 'cancelado')}>Cancelar chamado</button>
                <button type="button" disabled={ocupado} className="glass rounded-xl px-3 py-2" onClick={() => alterar(ticket, 'fechado')}>Encerrar chamado</button>
              </div>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
