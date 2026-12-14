'use client'

import MerchantPush from '@/components/merchant-push'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Bell, Check, ChevronDown, Info, OctagonAlert, TriangleAlert, X } from 'lucide-react'
import Link from 'next/link'

type Aviso = { id: string; tipo: string; titulo: string; mensagem: string; link_url: string | null; created_at: string; lida: boolean }
const TIPOS = {
  aviso: { Icon: TriangleAlert, cor: 'text-amber-500', rotulo: 'Aviso' },
  novidade: { Icon: Info, cor: 'bg-blue-600 text-white', rotulo: 'Novidade' },
  promocao: { Icon: Check, cor: 'bg-emerald-600 text-white', rotulo: 'Promoção' },
  correcao: { Icon: OctagonAlert, cor: 'bg-red-600 text-white', rotulo: 'Correção' },
}

export default function NotificationBell() {
  const [avisos, setAvisos] = useState<Aviso[]>([])
  const naoLidas = avisos.filter(a => !a.lida).length
  const [ocultos, setOcultos] = useState<string[]>([])
  const visiveis = avisos.filter(a => !ocultos.includes(a.id))
  const [erro, setErro] = useState('')
  const [marcando, setMarcando] = useState(false)
  const leitura = useRef(0)
  const [aberto, setAberto] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  const carregar = useCallback(async () => {
    const atual = ++leitura.current
    try {
      const r = await fetch('/api/notificacoes', { cache: 'no-store', credentials: 'include' })
      if (!r.ok) throw new Error()
      const d = await r.json()
      const lista: Aviso[] = d.notificacoes || []
      if (atual === leitura.current) {
        setAvisos(lista)
        setErro('')
      }
    } catch {
      if (atual === leitura.current) setErro('Não foi possível carregar os avisos.')
    }
  }, [])

  useEffect(() => {
    const t0 = setTimeout(carregar, 0)
    const t = setInterval(carregar, 5 * 60 * 1000)
    return () => { clearTimeout(t0); clearInterval(t) }
  }, [carregar])

  useEffect(() => {
    if (!aberto) return
    const fora = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false) }
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false) }
    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('mousedown', fora)
      document.removeEventListener('keydown', escape)
    }
  }, [aberto])

  const marcarLidas = async (id?: string) => {
    setMarcando(true)
    setErro('')
    try {
      const r = await fetch('/api/notificacoes', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(id ? { ids: [id] } : { todas: true }) })
      if (!r.ok) throw new Error()
      if (id) setOcultos(atuais => [...atuais, id])
      await carregar()
    } catch {
      setErro('Não foi possível marcar os avisos como lidos.')
    } finally {
      setMarcando(false)
    }
  }
  const abrirSino = () => {
    if (!aberto) {
      setOcultos([])
      void carregar()
    }
    setAberto(!aberto)
  }

  return (
    <div ref={ref} className="ml-auto relative">
      <button type="button" className="btn-icon-round relative" aria-label={naoLidas ? `Avisos, ${naoLidas} não lidos` : 'Avisos'} aria-expanded={aberto} onClick={abrirSino}>
        <Bell size={16} />
        {naoLidas > 0 && (
          <span aria-hidden="true" style={{ position: 'absolute', top: -4, right: -4, minWidth: 18, height: 18, padding: '0 5px', borderRadius: 9, background: '#e11d48', color: '#fff', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {naoLidas > 9 ? '9+' : naoLidas}
          </span>
        )}
      </button>
      {aberto && (
        <div role="dialog" aria-label="Avisos" className="absolute right-0 top-full z-[60] mt-2 max-h-[65dvh] w-[min(380px,calc(100vw-40px))] overflow-y-auto rounded-2xl border border-slate-200 bg-slate-100 p-3 text-slate-900 shadow-xl">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
            <strong className="text-sm">Avisos</strong>
            {naoLidas > 0 && (
              <button type="button" disabled={marcando} onClick={() => marcarLidas()} className="rounded text-xs text-slate-600 underline underline-offset-2 disabled:opacity-50">
                Marcar todos como lidos
              </button>
            )}
          </div>
          <MerchantPush />
          {erro && <p role="status" className="mb-2 px-1 text-xs text-red-700">{erro}</p>}
          {visiveis.length === 0 && !erro && <p className="p-2 text-sm text-slate-600">Nenhum aviso por enquanto.</p>}
          <ul className="space-y-3">
            {visiveis.map(aviso => {
              const { Icon, cor, rotulo } = TIPOS[aviso.tipo as keyof typeof TIPOS] ?? TIPOS.aviso
              return (
                <li key={aviso.id} className="flex items-start gap-3 rounded-2xl border border-slate-200/80 bg-white px-3 py-2.5 shadow-sm">
                  <span aria-label={rotulo} role="img" className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full ${cor}`}>
                    <Icon size={aviso.tipo === 'aviso' ? 22 : 15} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <details className="group">
                      <summary className="flex cursor-pointer list-none [&::-webkit-details-marker]:hidden items-baseline gap-2 break-words text-sm font-semibold leading-5">
                        <span className="min-w-0">{aviso.titulo}</span>
                        {!aviso.lida && <span className="size-1.5 shrink-0 rounded-full bg-blue-600" aria-label="Não lido" role="img" />}
                        <ChevronDown size={14} aria-hidden="true" className="ml-auto shrink-0 self-center group-open:rotate-180" />
                      </summary>
                      <p className="mt-2 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-600">{aviso.mensagem}</p>
                      {aviso.link_url?.startsWith('/suporte?chamado=') ? (
                        <Link href={aviso.link_url} onClick={() => setAberto(false)} className="mt-1 inline-block text-xs font-medium text-blue-700 underline underline-offset-2">Abrir chamado</Link>
                      ) : aviso.link_url && <a href={aviso.link_url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-xs font-medium text-blue-700 underline underline-offset-2">Saiba mais</a>}
                    </details>
                  </div>
                  <button type="button" disabled={marcando} aria-label={`Dispensar aviso: ${aviso.titulo}`} onClick={() => marcarLidas(aviso.id)} className="-mr-1 flex size-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50">
                    <X size={15} aria-hidden="true" />
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
