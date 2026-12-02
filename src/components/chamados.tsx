'use client'

import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { ImagePlus, Plus } from 'lucide-react'
import { formatBrasilia } from '@/lib/brasilia'
import {
  afetados, areas, categorias, finalizado, limiteBytesImagens, limiteImagens,
  statusAdmin, statusChamado, type Chamado,
} from '@/lib/chamados'

async function requisicao(url: string, signal?: AbortSignal, method = 'GET', body?: unknown) {
  const response = await fetch(url, {
    signal, method, cache: 'no-store',
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  })
  const dados = await response.json()
  if (!response.ok) throw new Error(dados.error || 'Não foi possível concluir a ação.')
  return dados
}

function lerImagem(arquivo: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Não foi possível ler uma das imagens.'))
    reader.readAsDataURL(arquivo)
  })
}

function Formulario({ cancelar, salvar, ocupado }: {
  cancelar: () => void
  salvar: (body: unknown) => Promise<void>
  ocupado: boolean
}) {
  const [categoria, setCategoria] = useState('bug')
  const [area, setArea] = useState<keyof typeof areas | ''>('')
  const [aba, setAba] = useState('')
  const [erro, setErro] = useState('')
  const [nomesImagens, setNomesImagens] = useState<string[]>([])
  const campoImagens = useRef<HTMLInputElement>(null)
  const ajudaImagens = useId()

  async function enviar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const dados = new FormData(event.currentTarget)
    const arquivos = dados.getAll('imagens').filter((arquivo): arquivo is File => arquivo instanceof File && arquivo.size > 0)
    if (arquivos.length > limiteImagens || arquivos.reduce((total, arquivo) => total + arquivo.size, 0) > limiteBytesImagens
      || arquivos.some(arquivo => !['image/jpeg', 'image/png', 'image/webp'].includes(arquivo.type))) {
      setErro('Selecione até 3 imagens JPG, PNG ou WebP, com até 2 MB no total.')
      return
    }
    setErro('')
    try {
      const imagens = await Promise.all(arquivos.map(lerImagem))
      await salvar({ categoria, area, aba, afetado: dados.get('afetado'), descricao: dados.get('descricao'), imagens })
    } catch (error) {
      setErro((error as Error).message)
    }
  }

  return (
    <form onSubmit={enviar} className="glass-soft rounded-2xl p-4 sm:p-6">
      <fieldset disabled={ocupado} className="grid min-w-0 gap-4">
        <h2 className="text-lg font-semibold">Novo chamado</h2>
        <label className="grid gap-1">Tipo de chamado
          <select value={categoria} onChange={event => setCategoria(event.target.value)}>
            <option value="bug">Problema</option>
            <option value="sugestao">Melhoria</option>
            <option value="duvida">Ajuda</option>
          </select>
        </label>
        <label className="grid gap-1">Onde você precisa de ajuda?
          <select required value={area} onChange={event => { setArea(event.target.value as typeof area); setAba('') }}>
            <option value="">Selecione a área</option>
            {Object.keys(areas).map(nome => <option key={nome}>{nome}</option>)}
          </select>
        </label>
        {area && (
          <label className="grid gap-1">Em qual aba ou etapa?
            <select required value={aba} onChange={event => setAba(event.target.value)}>
              <option value="">Selecione a aba ou etapa</option>
              {areas[area].map(nome => <option key={nome}>{nome}</option>)}
            </select>
          </label>
        )}
        {categoria === 'bug' && (
          <label className="grid gap-1">Quem está com o problema?
            <select required name="afetado" defaultValue="">
              <option value="">Selecione quem foi afetado</option>
              {afetados.map(pessoa => <option key={pessoa}>{pessoa}</option>)}
            </select>
          </label>
        )}
        <label className="grid gap-1">
          {categoria === 'bug' ? 'O que aconteceu?' : categoria === 'sugestao' ? 'O que você gostaria de melhorar?' : 'Em que podemos ajudar?'}
          <textarea name="descricao" required maxLength={4000} rows={5}
            placeholder={categoria === 'bug' ? 'Conte o que tentou fazer, o que aconteceu e o que esperava que acontecesse.' : 'Descreva com detalhes o que você precisa.'} />
        </label>
        <div className="grid min-w-0 gap-3 rounded-2xl border-2 border-dashed border-emerald-500 bg-emerald-50 p-4 text-emerald-950">
          <div>
            <p className="font-semibold">Anexos <span className="text-sm font-normal">(opcional)</span></p>
            <p id={ajudaImagens} className="mt-1 text-sm text-emerald-900">Até 3 imagens JPG, PNG ou WebP, com 2 MB no total.</p>
          </div>
          <input ref={campoImagens} hidden name="imagens" type="file" accept="image/jpeg,image/png,image/webp" multiple
            onChange={event => setNomesImagens(Array.from(event.currentTarget.files ?? [], arquivo => arquivo.name))} />
          <button type="button" aria-describedby={ajudaImagens} onClick={() => campoImagens.current?.click()}
            className="btn-primary min-h-11 w-full justify-center sm:w-fit">
            <ImagePlus size={19} aria-hidden="true" />
            {nomesImagens.length ? 'Trocar imagens' : 'Anexar imagens'}
          </button>
          <div aria-live="polite" className="empty:hidden">
            {nomesImagens.length > 0 && (
              <ul className="list-disc space-y-1 pl-5 text-sm break-all">
                {nomesImagens.map((nome, indice) => <li key={indice}>{nome}</li>)}
              </ul>
            )}
          </div>
        </div>
        {erro && <p role="alert" className="text-sm text-red-700">{erro}</p>}
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" type="submit">{ocupado ? 'Enviando…' : 'Enviar chamado'}</button>
          <button className="btn-secondary" type="button" onClick={cancelar}>Voltar</button>
        </div>
      </fieldset>
    </form>
  )
}

export default function Chamados({ admin = false, inicial = '' }: { admin?: boolean; inicial?: string }) {
  const endpoint = admin ? '/api/admin/chamados' : '/api/tickets'
  const [lista, setLista] = useState<Chamado[]>([])
  const [aba, setAba] = useState<'abertos' | 'finalizados'>('abertos')
  const [id, setId] = useState(inicial)
  const [detalhe, setDetalhe] = useState<Chamado | null>(null)
  const [novo, setNovo] = useState(false)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [carregando, setCarregando] = useState(true)
  const [versao, setVersao] = useState(0)
  const [loja, setLoja] = useState('')
  const [mensagem, setMensagem] = useState('')

  useEffect(() => {
    const controle = new AbortController()
    requisicao(endpoint, controle.signal).then(dados => setLista(dados.tickets))
      .catch(error => { if (!controle.signal.aborted) setErro(error.message) })
      .finally(() => { if (!controle.signal.aborted) setCarregando(false) })
    return () => controle.abort()
  }, [endpoint, versao])

  useEffect(() => {
    if (!id) return
    const controle = new AbortController()
    requisicao(endpoint + '?id=' + encodeURIComponent(id), controle.signal).then(dados => setDetalhe(dados.chamado))
      .catch(error => { if (!controle.signal.aborted) setErro(error.message) })
    return () => controle.abort()
  }, [endpoint, id, versao])

  function selecionar(proximo: string) {
    setId(proximo)
    setDetalhe(null)
    setErro('')
    setMensagem('')
    setNovo(false)
  }

  async function criar(body: unknown) {
    if (ocupado) return
    setOcupado(true)
    try {
      const dados = await requisicao(endpoint, undefined, 'POST', body)
      selecionar(dados.id)
      setAba('abertos')
      setVersao(atual => atual + 1)
    } finally {
      setOcupado(false)
    }
  }

  async function atualizar(body: { mensagem?: string; status?: string }) {
    if (ocupado) return
    setOcupado(true)
    setErro('')
    try {
      await requisicao(endpoint, undefined, 'PATCH', { id, ...body })
      if (body.mensagem) setMensagem('')
      if (body.status) setAba(finalizado(body.status) ? 'finalizados' : 'abertos')
      setVersao(atual => atual + 1)
    } catch (error) {
      setErro((error as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  useEffect(() => {
    const chamado = lista.find(item => item.id === id)
    if (chamado) setAba(finalizado(chamado.status) ? 'finalizados' : 'abertos')
  }, [id, lista])

  const chamados = lista.filter(chamado => finalizado(chamado.status) === (aba === 'finalizados')
    && (!loja || chamado.tenants?.nome === loja))
  const lojas = [...new Set(lista.flatMap(chamado => chamado.tenants?.nome ? [chamado.tenants.nome] : []))].sort()
  const fechado = detalhe?.status === 'fechado' || detalhe?.status === 'cancelado'

  const painelDetalhe = id && (
    <div className="glass-soft space-y-4 rounded-2xl p-4 sm:p-6">
          {admin && <button type="button" className="btn-secondary" disabled={ocupado} onClick={() => selecionar('')}>Voltar aos chamados</button>}
          {detalhe?.id === id ? (
            <>
              <div>
                {admin && <h2 className="text-lg font-semibold">{detalhe.assunto}</h2>}
                <p className="text-sm">{statusChamado[detalhe.status]} · {categorias[detalhe.categoria]}</p>
                {admin && detalhe.tenants && <p className="text-sm">Loja: {detalhe.tenants.nome}</p>}
                {detalhe.afetado && <p className="text-sm">Afetado: {detalhe.afetado}</p>}
                <p className="mt-1 break-all text-xs">Protocolo {id}</p>
              </div>
              <p className="whitespace-pre-wrap break-words">{detalhe.descricao}</p>
              {!!detalhe.imagens?.length && (
                <div className="flex flex-wrap gap-2">
                  {detalhe.imagens.map((imagem, indice) => (
                    // eslint-disable-next-line @next/next/no-img-element -- imagem privada entregue com os dados do chamado
                    <img className="max-h-96 max-w-full rounded-xl object-contain" key={indice} src={imagem} alt={`Imagem anexada ${indice + 1}`} />
                  ))}
                </div>
              )}
              {detalhe.resposta_admin && (
                <div className="rounded-xl border p-3">
                  <strong>Suporte</strong>
                  <p className="whitespace-pre-wrap break-words">{detalhe.resposta_admin}</p>
                </div>
              )}
              {detalhe.conversa?.map((item, indice) => (
                <div key={indice} className="rounded-xl border p-3">
                  <strong>{item.admin ? 'Suporte' : 'Lojista'}</strong>
                  <span className="ml-2 text-xs">{formatBrasilia(item.data, 'datetime')}</span>
                  <p className="whitespace-pre-wrap break-words">{item.texto}</p>
                </div>
              ))}
              {!fechado && (
                <>
                  <form className="grid gap-2" onSubmit={event => { event.preventDefault(); void atualizar({ mensagem }) }}>
                    <label className="grid gap-1">Resposta
                      <textarea rows={3} maxLength={4000} value={mensagem} onChange={event => setMensagem(event.target.value)} />
                    </label>
                    <button className="btn-primary justify-self-start" disabled={ocupado || !mensagem.trim()}>
                      {!admin && detalhe.status === 'resolvido' ? 'Responder e reabrir' : 'Enviar resposta'}
                    </button>
                  </form>
                  {admin ? (
                    <label className="grid gap-1">Status do chamado
                      <select disabled={ocupado} value={detalhe.status} onChange={event => void atualizar({ status: event.target.value })}>
                        {Object.entries(statusAdmin).map(([valor, rotulo]) => <option key={valor} value={valor}>{rotulo}</option>)}
                      </select>
                    </label>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <button className="btn-secondary" type="button" disabled={ocupado}
                        onClick={() => { if (window.confirm('Encerrar este chamado? A conversa ficará no histórico.')) void atualizar({ status: 'fechado' }) }}>
                        Encerrar chamado
                      </button>
                      {detalhe.status !== 'resolvido' && (
                        <button className="btn-secondary" type="button" disabled={ocupado}
                          onClick={() => { if (window.confirm('Cancelar este chamado? A conversa ficará no histórico.')) void atualizar({ status: 'cancelado' }) }}>
                          Cancelar chamado
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </>
          ) : !erro && <p role="status">Carregando chamado…</p>}
        </div>
  )

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{admin ? 'Chamados' : 'Suporte'}</h1>
        {!admin && !novo && (
          <button className="btn-primary" type="button" disabled={ocupado} onClick={() => { selecionar(''); setNovo(true) }}>
            <Plus size={16} aria-hidden="true" /> Novo chamado
          </button>
        )}
      </div>
      {erro && <p role="alert" className="text-sm text-red-700">{erro}</p>}
      {novo && <Formulario ocupado={ocupado} cancelar={() => setNovo(false)} salvar={criar} />}

      {!novo && id && admin && painelDetalhe}

      {!novo && (!admin || !id) && (
        <>
          <div className="flex flex-wrap gap-2" aria-label="Filtrar chamados">
            <button className={aba === 'abertos' ? 'btn-primary' : 'btn-secondary'} type="button" aria-pressed={aba === 'abertos'} onClick={() => { setAba('abertos'); selecionar('') }}>Abertos</button>
            <button className={aba === 'finalizados' ? 'btn-primary' : 'btn-secondary'} type="button" aria-pressed={aba === 'finalizados'} onClick={() => { setAba('finalizados'); selecionar('') }}>{admin ? 'Finalizados' : 'Resolvidos'}</button>
            {admin && <select aria-label="Loja" value={loja} onChange={event => setLoja(event.target.value)}>
              <option value="">Todas as lojas</option>
              {lojas.map(nome => <option key={nome}>{nome}</option>)}
            </select>}
          </div>
          {carregando ? <p role="status">Carregando chamados…</p> : (
            <div className="grid gap-2">
              {!chamados.length && !erro && <p className="glass-soft rounded-2xl p-4">Nenhum chamado {aba === 'abertos' ? 'aberto' : 'finalizado'}.</p>}
              {chamados.map(chamado => (
                <div key={chamado.id}>
                  <button type="button" onClick={() => selecionar(id === chamado.id ? '' : chamado.id)}
                    aria-expanded={admin ? undefined : id === chamado.id}
                    className="glass-soft grid w-full gap-1 rounded-2xl p-4 text-left hover:bg-white/70">
                    <span className="font-semibold">{chamado.assunto}</span>
                    {admin && <>
                      <span className="text-sm">{chamado.tenants?.nome && chamado.tenants.nome + ' · '}{categorias[chamado.categoria]} · {statusChamado[chamado.status]}</span>
                      <span className="text-xs">{formatBrasilia(chamado.created_at, 'datetime')}</span>
                    </>}
                  </button>
                  {!admin && id === chamado.id && painelDetalhe}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}
