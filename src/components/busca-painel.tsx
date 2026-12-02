'use client'

import { useEffect, useId, useRef, useState } from 'react'
import Link from 'next/link'
import { Search } from 'lucide-react'
import { buscarAtalhos, type ResultadoBusca } from '@/lib/busca-painel'

export default function BuscaPainel() {
  const [texto, setTexto] = useState('')
  const [aberta, setAberta] = useState(false)
  const [dados, setDados] = useState<{ termo: string; resultados: ResultadoBusca[]; incompleta: boolean }>()
  const raiz = useRef<HTMLDivElement>(null)
  const idResultados = useId()
  const termo = texto.trim()
  const atual = dados?.termo === termo ? dados : undefined
  const resultados = [...(atual?.resultados ?? []), ...buscarAtalhos(termo)]

  useEffect(() => {
    if (!aberta || !termo) return
    const controle = new AbortController()
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch('/api/busca-painel?q=' + encodeURIComponent(termo), {
          signal: controle.signal, cache: 'no-store',
        })
        if (!res.ok) throw new Error()
        const resposta = await res.json()
        if (!controle.signal.aborted) setDados({ termo, ...resposta })
      } catch {
        if (!controle.signal.aborted) setDados({ termo, resultados: [], incompleta: true })
      }
    }, 250)
    return () => { controle.abort(); window.clearTimeout(timer) }
  }, [aberta, termo])

  const fechar = () => { setAberta(false); setTexto(''); setDados(undefined) }

  return (
    <div ref={raiz} role="search" className="relative w-full min-w-0 max-w-[18rem]"
      onBlur={event => { if (!raiz.current?.contains(event.relatedTarget)) setAberta(false) }}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          raiz.current?.querySelector('input')?.focus()
          setAberta(false)
        }
        if (event.target instanceof HTMLInputElement && event.key === 'ArrowDown') {
          event.preventDefault()
          raiz.current?.querySelector('a')?.focus()
        }
        if (event.target instanceof HTMLInputElement && event.key === 'Enter') {
          event.preventDefault()
          raiz.current?.querySelector('a')?.click()
        }
      }}>
      <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500" />
      <input type="search" aria-label="Buscar no painel" aria-controls={aberta && termo ? idResultados : undefined}
        placeholder="Buscar no painel…" maxLength={80} value={texto} className="h-9"
        style={{ padding: '0 0.75rem 0 2.5rem', fontSize: '0.875rem' }}
        onFocus={() => setAberta(true)}
        onChange={event => { setTexto(event.target.value); setAberta(true); setDados(undefined) }} />
      {aberta && termo && (
        <div id={idResultados} className="absolute left-0 top-full z-50 w-[min(18rem,calc(100vw-3.5rem))] mt-2 max-h-[55dvh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 text-slate-900 shadow-lg">
          {(['Pedidos', 'Clientes', 'Produtos', 'Registros', 'Painel'] as const).map(grupo => {
            const itens = resultados.filter(item => item.grupo === grupo)
            if (!itens.length) return null
            return (
              <section key={grupo} className="p-1">
                <h2 className="px-2 py-1 text-xs font-semibold text-slate-600">{grupo}</h2>
                <ul>
                  {itens.map(item => (
                    <li key={item.id || item.href}>
                      <Link href={item.href} prefetch={false} onClick={fechar}
                        className="block rounded-lg px-2 py-1.5 text-sm hover:bg-slate-100 focus-visible:bg-slate-100">
                        <span className="block break-words font-medium">{item.titulo}</span>
                        {item.detalhe && <span className="block text-xs text-slate-600">{item.detalhe}</span>}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}
          <div role="status" className="px-2 text-xs text-slate-600">
            {!atual ? 'Buscando na loja…' : atual.incompleta ? 'Parte dos dados da loja está indisponível.' : !resultados.length ? 'Nenhum resultado encontrado.' : ''}
          </div>
        </div>
      )}
    </div>
  )
}
