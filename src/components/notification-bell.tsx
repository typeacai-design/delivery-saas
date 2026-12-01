'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Bell } from 'lucide-react'

type Aviso = { id: string; tipo: string; titulo: string; mensagem: string; link_url: string | null; created_at: string; lida: boolean }
const ROTULO: Record<string, string> = { aviso: 'Aviso', novidade: 'Novidade', promocao: 'Promoção', correcao: 'Correção' }

export default function NotificationBell() {
  const [avisos, setAvisos] = useState<Aviso[]>([])
  const [naoLidas, setNaoLidas] = useState(0)
  const [aberto, setAberto] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  const carregar = useCallback(async () => {
    try {
      const r = await fetch('/api/notificacoes', { cache: 'no-store', credentials: 'include' })
      if (!r.ok) return
      const d = await r.json()
      setAvisos(d.notificacoes || [])
      setNaoLidas(d.nao_lidas || 0)
    } catch { /* sino nunca deve quebrar o painel */ }
  }, [])

  useEffect(() => {
    const t0 = setTimeout(carregar, 0)
    const t = setInterval(carregar, 5 * 60 * 1000)
    return () => { clearTimeout(t0); clearInterval(t) }
  }, [carregar])

  useEffect(() => {
    if (!aberto) return
    const fora = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false) }
    document.addEventListener('mousedown', fora)
    return () => document.removeEventListener('mousedown', fora)
  }, [aberto])

  const marcarTodas = async () => {
    setAvisos(a => a.map(x => ({ ...x, lida: true }))); setNaoLidas(0)
    try { await fetch('/api/notificacoes', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ todas: true }) }) } catch {}
  }
  const abrirSino = () => { setAberto(v => !v); if (!aberto) carregar() }

  return (
    <div ref={ref} className="ml-auto relative">
      <button className="btn-icon-round relative" aria-label={naoLidas ? `Avisos, ${naoLidas} não lidos` : 'Avisos'} aria-expanded={aberto} onClick={abrirSino}>
        <Bell size={16} />
        {naoLidas > 0 && (
          <span aria-hidden="true" style={{ position: 'absolute', top: -4, right: -4, minWidth: 18, height: 18, padding: '0 5px', borderRadius: 9, background: '#e11d48', color: '#fff', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {naoLidas > 9 ? '9+' : naoLidas}
          </span>
        )}
      </button>
      {aberto && (
        <div role="dialog" aria-label="Avisos" style={{ position: 'absolute', right: 0, top: 'calc(100% + 8px)', width: 'min(360px, calc(100vw - 24px))', maxHeight: '70vh', overflowY: 'auto', background: 'var(--surface, #fff)', color: 'var(--ink, #111)', border: '1px solid rgba(0,0,0,.1)', borderRadius: 14, boxShadow: '0 12px 32px rgba(0,0,0,.18)', zIndex: 60 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 14px', borderBottom: '1px solid rgba(0,0,0,.08)' }}>
            <strong style={{ fontSize: 14 }}>Avisos</strong>
            {naoLidas > 0 && <button onClick={marcarTodas} style={{ fontSize: 12, textDecoration: 'underline' }}>Marcar todos como lidos</button>}
          </div>
          {avisos.length === 0 ? (
            <p style={{ padding: 16, fontSize: 13, opacity: .7 }}>Nenhum aviso por enquanto.</p>
          ) : avisos.map(a => (
            <div key={a.id} style={{ padding: '12px 14px', borderBottom: '1px solid rgba(0,0,0,.06)', background: a.lida ? 'transparent' : 'rgba(225,29,72,.06)' }}>
              <div style={{ fontSize: 11, opacity: .65, marginBottom: 2 }}>{ROTULO[a.tipo] || 'Aviso'} · {new Date(a.created_at).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</div>
              <div style={{ fontSize: 14, fontWeight: 600 }}>{a.titulo}</div>
              <div style={{ fontSize: 13, marginTop: 4, whiteSpace: 'pre-wrap' }}>{a.mensagem}</div>
              {a.link_url && <a href={a.link_url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13, textDecoration: 'underline', display: 'inline-block', marginTop: 6 }}>Saiba mais</a>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
