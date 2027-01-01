'use client'
import { Pencil, X } from 'lucide-react'
import { useEffect, useState, useRef } from 'react'
import { models, reminderSample, renderMail, type Setting } from '@/lib/wd-mail'
type Data = {
  settings: (Setting & { kind: string })[]
  history: {
    id: string
    created: string
    kind: string
    recipient: string
    state: string
    issue: string
    tries: number
    direct: boolean
    provider: string
  }[]
  shops: { id: string; nome: string; decision: string }[]
  usage: { day: number; month: number; daily: number; monthly: number }
}
const states: Record<string, string> = {
  queued: 'Na fila',
  sending: 'Enviando',
  processing: 'Processando',
  sent: 'Aceito pelo provedor',
  delivered: 'Entregue',
  delayed: 'Aguardando confirmação',
  unknown: 'Entrega não confirmada',
  failed: 'Falha',
  bounced: 'Devolvido',
  suppressed: 'Suprimido',
  complained: 'Reclamação',
  obsolete: 'Desatualizado',
  quota: 'Limite atingido',
  invalid: 'Endereço inválido',
  disabled: 'Desativado',
}
export default function Central() {
  const [data, set] = useState<Data>(),
    [kind, choose] = useState('received'),
    [form, edit] = useState<Setting>(models.received),
    [msg, show] = useState('Carregando…'),
    [busy, lock] = useState(false),
    [offset, page] = useState(0)
  const gesture = useRef<{ x: number; dragged: boolean } | null>(null)
  const modal = useRef<HTMLDialogElement>(null)
  const [query, search] = useState('')
  const config = (k: string) =>
    data?.settings.find((v) => v.kind === k) || models[k]
  const visible = Object.keys(models).filter((k) =>
    [models[k].group, models[k].subject, config(k).subject]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  )
  function toggle(k: string) {
    const current = config(k)
    if (
      k === 'otp' &&
      current.enabled &&
      !confirm(
        'Desativar este fluxo impede a recuperação por código. Continuar?',
      )
    )
      return
    void post('save', { ...current, kind: k, enabled: !current.enabled })
  }
  function select(k: string, d = data) {
    choose(k)
    edit(d?.settings.find((v) => v.kind === k) || models[k])
  }
  async function refresh(o = 0, reset = false) {
    const r = await fetch('/api/admin/emails?offset=' + o, {
      cache: 'no-store',
    })
    if (!r.ok) throw Error('Erro ao consultar histórico.')
    const d: Data = await r.json()
    set(d)
    page(o)
    if (reset) select(kind, d)
  }
  useEffect(() => {
    refresh(0, true)
      .then(() => show(''))
      .catch(() => show('Central indisponível. Atualize a página.'))
  }, [])
  async function post(action: string, extra: Record<string, unknown> = {}) {
    lock(true)
    show('Processando…')
    try {
      const r = await fetch('/api/admin/emails', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, kind, action, ...extra }),
      })
      const b = await r.json()
      if (!r.ok) throw Error(b.error)
      await refresh(offset)
      if (action === 'save') modal.current?.close()
      show(
        action === 'test'
          ? 'Teste enviado ao ADM.'
          : action === 'retry' || action === 'decide'
            ? 'Aviso colocado na fila.'
            : 'Alterações salvas.',
      )
    } catch (e) {
      show(e instanceof Error ? e.message : 'Erro de conexão.')
    } finally {
      lock(false)
    }
  }
  const sample =
    kind === 'ordersYesterday'
      ? reminderSample
      : kind === 'correct'
        ? 'Confira o telefone de contato da loja.'
        : kind === 'rejected'
          ? 'Exemplo de motivo informado pela administração.'
          : kind === 'otp'
            ? '482 716'
            : models[kind].icon === 'R$'
              ? 'R$ 50,00 • Vencimento em 10/01'
              : models[kind].icon === '?'
                ? 'Dúvida sobre o cardápio'
                : kind === 'week' || kind === 'month'
                  ? '42 pedidos • R$ 1.254,00'
                  : ''
  return (
    <div className="wdcentral">
      <style>{`
 .wdcentral{max-width:1060px;margin:auto;padding:30px 14px 120px;text-align:center;color:#153f31;font:15px/1.55 system-ui;overflow-wrap:anywhere}
 .wdcentral section{border:1px solid #d9eae0;background:white;border-radius:22px;padding:18px;margin:16px auto}
 .wdcentral h1{font-size:28px;font-weight:800}.wdcentral h2{font-size:19px;font-weight:700;margin:8px}
 .wdcentral :is(input:not([type=checkbox]),textarea,select){display:block;box-sizing:border-box;width:100%;padding:11px;border-radius:11px;border:1px solid #bddaca;background:#f7fcfa;color:#153f31;text-align:center;margin:6px auto 14px;font:inherit}
 .wdcentral button,.wdcentral a{display:inline-block;padding:10px 14px;border-radius:12px;color:white;background:#087a43;margin:5px;cursor:pointer;font-weight:bold}
 .wdcentral button:disabled{opacity:.45}.wdcentral article{border-top:1px solid #d9eae0;padding:14px}
 .wdcentral aside{position:sticky;top:8px;z-index:3;background:#06452e;color:white;border-radius:16px;padding:12px}
 @media(min-width:780px){.wdcentral .duo{display:grid;grid-template-columns:1fr 1fr;align-items:center;gap:14px}}
 .wdcentral .flow{display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:center;gap:14px;text-align:left;padding:14px 6px}
 .flow small,.flow strong{display:block}.flow small{color:#506b5d;margin-top:3px}
 .wdcentral .switch,.wdcentral .edit{margin:0;display:flex;align-items:center;justify-content:center;min-width:44px;min-height:44px;background:#edf8f0;color:#15673a;padding:8px}
 .wdcentral .switch{background:none;gap:9px;padding:0;font-size:13px}
 .switch i{width:46px;height:26px;background:#89988e;border-radius:20px;padding:3px}
 .switch i:after{content:'';display:block;width:20px;height:20px;border-radius:50%;background:white;transition:transform .16s}
 .switch[aria-checked=true] i{background:#118442}.switch[aria-checked=true] i:after{transform:translateX(20px)}
 .wdcentral dialog{margin:auto;width:min(960px,96vw);max-height:90dvh;border:0;border-radius:22px;background:white;color:#123b26;padding:0;overscroll-behavior:contain}
 .wdcentral dialog::backdrop{background:#102d1c99;backdrop-filter:blur(4px)}
 .wdcentral dialog header{display:flex;align-items:center;justify-content:space-between;position:sticky;top:0;background:white;z-index:4;padding:8px 18px;border-bottom:1px solid #deeae1}
 .wdcentral dialog section{margin:0;border:0}
 .wdcentral dialog textarea{text-align:left}
 .wdcentral dialog label{display:block;text-align:left;font-weight:600}
 .wdcentral .flow:hover{background:#f8fcf9}
 @media(max-width:640px){.wdcentral{padding:10px 0 80px}.wdcentral section{padding:12px}.wdcentral .flow{gap:7px;font-size:14px}.wdcentral .switch{flex-direction:column;gap:3px;font-size:11px}.wdcentral iframe{margin-top:12px}}
 `}</style>
      <h1>Fluxos de e-mail</h1>
      {msg && <aside role="status">{msg}</aside>}
      {data && (
        <>
          <p>
            {Object.keys(models).filter((k) => config(k).enabled).length} ativos
            de {Object.keys(models).length} fluxos
          </p>
          <input
            aria-label="Buscar fluxo"
            type="search"
            placeholder="Buscar por fluxo ou assunto"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {!visible.length && <p>Nenhum fluxo encontrado.</p>}
          {Array.from(new Set(visible.map((k) => models[k].group))).map(
            (group) => (
              <section key={group}>
                <h2>{group}</h2>
                {visible
                  .filter((k) => models[k].group === group)
                  .map((k) => {
                    const m = config(k),
                      title =
                        k === 'ordersYesterday'
                          ? 'Pedidos pendentes de ontem'
                          : models[k].subject
                    return (
                      <article key={k} className="flow">
                        <div>
                          <strong>{title}</strong>
                          {k === 'ordersYesterday' && (
                            <small>
                              8h de Brasília · Preparando, Pronto e Saiu · Um
                              resumo por loja
                            </small>
                          )}
                          {title !== m.subject && <small>{m.subject}</small>}
                          {models[k].optional && (
                            <small>Conforme preferências da loja</small>
                          )}
                        </div>
                        <button
                          className="switch"
                          role="switch"
                          aria-checked={m.enabled}
                          aria-label={title}
                          disabled={busy}
                          style={{ touchAction: 'pan-y', userSelect: 'none' }}
                          onPointerDown={(e) => {
                            if (e.button !== 0) return
                            gesture.current = { x: e.clientX, dragged: false }
                            e.currentTarget.setPointerCapture(e.pointerId)
                          }}
                          onPointerCancel={() => {
                            gesture.current = null
                          }}
                          onPointerUp={(e) => {
                            const g = gesture.current
                            if (!g) return
                            const dx = e.clientX - g.x
                            g.dragged = Math.abs(dx) > 10
                            if (g.dragged && dx > 0 !== m.enabled) toggle(k)
                          }}
                          onClick={(e) => {
                            if (!e.detail || !gesture.current?.dragged)
                              toggle(k)
                            gesture.current = null
                          }}
                        >
                          <span>{m.enabled ? 'Ativo' : 'Inativo'}</span>
                          <i />
                        </button>
                        <button
                          className="edit"
                          aria-label={'Editar ' + title}
                          title="Editar e-mail"
                          disabled={busy}
                          onClick={() => {
                            select(k)
                            show('')
                            modal.current?.showModal()
                            modal.current?.scrollTo(0, 0)
                          }}
                        >
                          <Pencil size={18} />
                        </button>
                      </article>
                    )
                  })}
              </section>
            ),
          )}
          <dialog
            ref={modal}
            aria-labelledby="edit-title"
            onCancel={(e) => {
              if (busy) e.preventDefault()
            }}
          >
            <header>
              <h2 id="edit-title">Editar e-mail</h2>
              <button
                className="edit"
                aria-label="Fechar"
                disabled={busy}
                onClick={() => modal.current?.close()}
              >
                <X size={20} />
              </button>
            </header>
            {msg && <p role="status">{msg}</p>}
            <section className="duo">
              <div>
                <h2>{models[kind].subject}</h2>
                {kind === 'otp' && (
                  <p>Desativar impede a recuperação por código.</p>
                )}
                <label style={{ display: 'block' }}>
                  Assunto e título
                  <input
                    maxLength={140}
                    value={form.subject}
                    onChange={(e) => edit({ ...form, subject: e.target.value })}
                  />
                </label>
                <label>
                  Corpo do e-mail
                  <textarea
                    rows={8}
                    maxLength={2500}
                    value={form.body}
                    onChange={(e) => edit({ ...form, body: e.target.value })}
                  />
                </label>
                {!!models[kind].hours && (
                  <label>
                    {kind === 'soon' ? 'Antecedência' : 'Intervalo'} em horas
                    <input
                      type="number"
                      min={1}
                      max={8760}
                      value={form.hours}
                      onChange={(e) =>
                        edit({ ...form, hours: Number(e.target.value) })
                      }
                    />
                  </label>
                )}
                <button disabled={busy} onClick={() => post('save')}>
                  Salvar modelo
                </button>
                <button disabled={busy} onClick={() => post('test')}>
                  Testar versão salva no ADM
                </button>
                <p>Os dados do evento são inseridos automaticamente.</p>
              </div>
              <iframe
                sandbox=""
                title="Prévia do e-mail"
                style={{
                  width: '100%',
                  height: 690,
                  border: 0,
                  borderRadius: 16,
                }}
                srcDoc={
                  renderMail(
                    kind,
                    form,
                    'Loja Exemplo',
                    sample,
                    '',
                    models[kind].optional ? '#' : '',
                  ).html
                }
              />
            </section>
          </dialog>
          {!!data.shops.length && (
            <section>
              <h2>Cadastros em análise</h2>
              {data.shops.map((s) => (
                <article key={s.id}>
                  <strong>{s.nome}</strong>
                  <p>
                    {s.decision === 'rejected'
                      ? 'Recusado • acesso não liberado'
                      : s.decision === 'correct'
                        ? 'Aguardando correção'
                        : 'Aguardando análise'}
                  </p>
                  {s.decision !== 'rejected' && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault()
                        const f = new FormData(e.currentTarget)
                        if (
                          confirm(
                            'Confirmar a decisão e enviar o motivo ao lojista?',
                          )
                        )
                          post('decide', {
                            kind: f.get('decision'),
                            id: s.id,
                            detail: f.get('reason'),
                          })
                      }}
                    >
                      <select name="decision">
                        <option value="correct">Solicitar correção</option>
                        <option value="rejected">Recusar cadastro</option>
                      </select>
                      <textarea
                        name="reason"
                        maxLength={700}
                        required
                        placeholder="Motivo e instruções para o lojista"
                      />
                      <button disabled={busy}>Registrar e enviar</button>
                    </form>
                  )}
                </article>
              ))}
            </section>
          )}
          <section>
            <h2>Uso estimado da central • UTC</h2>
            <p>
              Hoje {data.usage.day} / {data.usage.daily} • Mês{' '}
              {data.usage.month} / {data.usage.monthly}
            </p>
            <details>
              <summary>Limites locais para e-mails opcionais</summary>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const f = new FormData(e.currentTarget)
                  post('quota', {
                    daily: Number(f.get('day')),
                    monthly: Number(f.get('month')),
                  })
                }}
              >
                Por dia
                <input
                  name="day"
                  type="number"
                  min="1"
                  defaultValue={data.usage.daily}
                />
                Por mês
                <input
                  name="month"
                  type="number"
                  min="1"
                  defaultValue={data.usage.monthly}
                />
                <button>Salvar limites</button>
              </form>
            </details>
          </section>
          <section>
            <h2>Histórico de envios</h2>
            <button onClick={() => refresh(offset)}>Atualizar</button>
            {!data.history.length && (
              <p>Nenhum envio registrado nesta página.</p>
            )}
            {data.history.map((h) => (
              <article key={h.id}>
                <strong>{models[h.kind]?.subject}</strong>
                <p>
                  {h.recipient} • {new Date(h.created).toLocaleString('pt-BR')}
                </p>
                <p>
                  {states[h.state] || h.state} • {h.tries} tentativa(s) •{' '}
                  {h.id.slice(0, 8)}
                </p>
                {h.issue && <small>{h.issue}</small>}
                {!h.direct &&
                  !h.provider &&
                  ['failed', 'quota'].includes(h.state) &&
                  h.recipient && (
                    <button
                      disabled={busy}
                      onClick={() => post('retry', { id: h.id })}
                    >
                      Tentar novamente
                    </button>
                  )}
              </article>
            ))}
            <button disabled={!offset} onClick={() => refresh(offset - 40)}>
              Anterior
            </button>
            <button
              disabled={data.history.length < 40}
              onClick={() => refresh(offset + 40)}
            >
              Próxima
            </button>
          </section>
        </>
      )}
    </div>
  )
}
