'use client'

import { useEffect, useState } from 'react'
import { Bell, Trash2 } from 'lucide-react'
import { adminFetch } from '@/lib/admin-fetch'

type Aviso = { id: string; tenant_id: string | null; tipo: string; titulo: string; mensagem: string; link_url: string | null; created_at: string }
const TIPOS = [
  { v: 'aviso', l: 'Aviso' }, { v: 'novidade', l: 'Novidade' }, { v: 'promocao', l: 'Promoção' }, { v: 'correcao', l: 'Correção' },
]

export default function NotificacoesAdminPage() {
  const [lista, setLista] = useState<Aviso[]>([])
  const [lojas, setLojas] = useState<{ id: string; nome: string }[]>([])
  const [destino, setDestino] = useState('')
  const [erroLojas, setErroLojas] = useState(false)
  const [tipo, setTipo] = useState('aviso')
  const [titulo, setTitulo] = useState('')
  const [mensagem, setMensagem] = useState('')
  const [link, setLink] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [feedback, setFeedback] = useState<{ ok: boolean; texto: string } | null>(null)

  const carregar = async () => {
    try {
      const r = await adminFetch('/api/admin/notificacoes')
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Erro ao carregar')
      setLista(d.notificacoes || [])
    } catch (e) { setFeedback({ ok: false, texto: e instanceof Error ? e.message : 'Erro' }) }
  }
  useEffect(() => {
    const t = setTimeout(carregar, 0)
    adminFetch('/api/admin/tenants')
      .then(async r => {
        if (!r.ok) throw new Error()
        const d = await r.json()
        setLojas(d.tenants ?? [])
      })
      .catch(() => setErroLojas(true))
    return () => clearTimeout(t)
  }, [])

  const publicar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!titulo.trim() || !mensagem.trim()) return
    const publico = destino ? lojas.find(loja => loja.id === destino)?.nome : 'todos os lojistas'
    if (!publico || !window.confirm(`Publicar este aviso para ${publico}?`)) return
    setEnviando(true); setFeedback(null)
    try {
      const r = await adminFetch('/api/admin/notificacoes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tipo, titulo, mensagem, link_url: link || null, tenant_id: destino || null }) })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || 'Erro ao publicar')
      setTitulo(''); setMensagem(''); setLink(''); setFeedback({ ok: true, texto: `Aviso publicado para ${publico}.` }); carregar()
    } catch (e) { setFeedback({ ok: false, texto: e instanceof Error ? e.message : 'Erro' }) }
    setEnviando(false)
  }

  const apagar = async (id: string) => {
    if (!window.confirm('Apagar este aviso? Ele some do sino de todos.')) return
    try {
      const r = await adminFetch('/api/admin/notificacoes?id=' + encodeURIComponent(id), { method: 'DELETE' })
      if (!r.ok) throw new Error()
      await carregar()
    } catch {
      setFeedback({ ok: false, texto: 'Não foi possível apagar o aviso.' })
    }
  }

  return (
    <div style={{ maxWidth: 720, margin: '0 auto', padding: 16 }}>
      <h1 style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 22, fontWeight: 700, marginBottom: 16 }}><Bell size={22} /> Avisos para lojistas</h1>
      <form onSubmit={publicar} style={{ display: 'grid', gap: 10, marginBottom: 24 }}>
        <select value={destino} onChange={e => setDestino(e.target.value)} aria-label="Destinatários">
          <option value="">Todas as lojas</option>
          {lojas.map(loja => <option key={loja.id} value={loja.id}>{loja.nome}</option>)}
        </select>
        {erroLojas && <p role="status">Não foi possível carregar as lojas para avisos individuais.</p>}
        <select value={tipo} onChange={e => setTipo(e.target.value)} aria-label="Tipo">
          {TIPOS.map(t => <option key={t.v} value={t.v}>{t.l}</option>)}
        </select>
        <input value={titulo} onChange={e => setTitulo(e.target.value)} maxLength={120} placeholder="Título (ex.: Corrigimos um problema nos pedidos)" aria-label="Título" required />
        <textarea value={mensagem} onChange={e => setMensagem(e.target.value)} maxLength={2000} rows={5} placeholder="Mensagem para os lojistas" aria-label="Mensagem" required />
        <input value={link} onChange={e => setLink(e.target.value)} maxLength={500} placeholder="Link (opcional, começa com https://)" aria-label="Link" />
        <button type="submit" disabled={enviando} className="btn-primary">{enviando ? 'Publicando…' : 'Publicar aviso'}</button>
        {feedback && <p role="status" style={{ color: feedback.ok ? '#15803d' : '#b91c1c', fontSize: 14 }}>{feedback.texto}</p>}
      </form>
      <h2 style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>Já publicados</h2>
      {lista.length === 0 ? <p style={{ opacity: .7, fontSize: 14 }}>Nenhum aviso ainda.</p> : lista.map(a => (
        <div key={a.id} style={{ display: 'flex', gap: 12, justifyContent: 'space-between', padding: 12, border: '1px solid rgba(0,0,0,.1)', borderRadius: 12, marginBottom: 8 }}>
          <div>
            <div style={{ fontSize: 12, opacity: .65 }}>{a.tipo} · {new Date(a.created_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}{a.tenant_id ? ' · ' + (lojas.find(loja => loja.id === a.tenant_id)?.nome ?? 'uma loja') : ' · todas as lojas'}</div>
            <div style={{ fontWeight: 600 }}>{a.titulo}</div>
            <div style={{ fontSize: 14, whiteSpace: 'pre-wrap' }}>{a.mensagem}</div>
          </div>
          <button type="button" onClick={() => apagar(a.id)} aria-label="Apagar aviso"><Trash2 size={18} /></button>
        </div>
      ))}
    </div>
  )
}
