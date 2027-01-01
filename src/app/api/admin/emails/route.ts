import { billingClient } from '@/lib/assinaturas-server'
import { getAdminSession, adminUnauthorizedResponse } from '@/lib/admin-auth'
import { models, reminderSample } from '@/lib/wd-mail'
import { counts, immediate } from '@/lib/wd-send'
const bad = (error: string) => Response.json({ error }, { status: 400 })
export async function GET(req: Request) {
  if (!(await getAdminSession())) return adminUnauthorizedResponse()
  const db = billingClient(),
    offset = Math.max(
      0,
      Number(new URL(req.url).searchParams.get('offset')) || 0,
    )
  const [settings, history, shops, prefs, usage] = await Promise.all([
    db.from('wd_mail_models').select('*'),
    db
      .from('wd_mail_queue')
      .select(
        'id,created,kind,state,recipient,issue,tries,direct,label,provider',
      )
      .neq('state', 'baseline')
      .order('created', { ascending: false })
      .range(offset, offset + 39),
    db.from('tenants').select('id,nome').eq('status', 'pending_approval'),
    db
      .from('wd_mail_prefs')
      .select('shop,decision')
      .not('decision', 'is', null),
    counts(),
  ])
  if (settings.error || history.error || shops.error || prefs.error)
    return bad('Erro ao consultar a central.')
  return Response.json(
    {
      settings: settings.data,
      history: history.data,
      shops: shops.data.map((t) => ({
        ...t,
        decision: prefs.data?.find((p) => p.shop === t.id)?.decision,
      })),
      usage,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
export async function POST(req: Request) {
  if (!(await getAdminSession())) return adminUnauthorizedResponse()
  if (!req.headers.get('content-type')?.startsWith('application/json'))
    return bad('Formato inválido')
  const db = billingClient(),
    {
      action,
      kind,
      id,
      subject,
      body,
      hours,
      enabled,
      detail,
      daily,
      monthly,
    } = await req.json()
  const ok = Response.json({ ok: true })
  if (action === 'quota') {
    if (
      ![daily, monthly].every(
        (v) => Number.isInteger(v) && v >= 1 && v <= 10000000,
      )
    )
      return bad('Limites inválidos')
    const { error } = await db
      .from('wd_mail_config')
      .update({ daily, monthly })
      .eq('id', 1)
    return error ? bad('Erro ao salvar') : ok
  }
  if (action === 'retry') {
    const { data } = await db
      .from('wd_mail_queue')
      .update({
        state: 'queued',
        tries: 0,
        due: new Date().toISOString(),
        issue: null,
      })
      .eq('id', id)
      .eq('direct', false)
      .in('state', ['quota', 'failed'])
      .is('provider', null)
      .not('recipient', 'is', null)
      .select('id')
    return data?.length ? ok : bad('Não foi possível reenviar com segurança.')
  }
  if (!Object.hasOwn(models, kind)) return bad('Modelo inválido')
  if (action === 'save') {
    if (
      typeof subject !== 'string' ||
      !subject.trim() ||
      subject.length > 140 ||
      /[\r\n]/.test(subject) ||
      typeof body !== 'string' ||
      !body.trim() ||
      body.length > 2500 ||
      typeof enabled !== 'boolean' ||
      !Number.isInteger(hours) ||
      hours < 0 ||
      hours > 8760 ||
      (models[kind].hours && hours === 0)
    )
      return bad('Revise assunto, texto e prazo.')
    const { error } = await db
      .from('wd_mail_models')
      .upsert({ kind, subject, body, hours, enabled })
    return error ? bad('Erro ao salvar') : ok
  }
  if (action === 'test') {
    const { data } = await db
      .from('saas_config')
      .select('valor')
      .eq('chave', 'admin')
      .single()
    const to = data?.valor?.emailAdmin
    if (!to) return bad('Configure o e-mail de administrador.')
    const result = await immediate(
      kind,
      to,
      kind === 'ordersYesterday'
        ? reminderSample
        : kind === 'otp'
          ? '000000'
          : 'Exemplo de prévia • dados fictícios',
      '',
      true,
    )
    return result.success ? ok : bad('Teste não enviado. Consulte o histórico.')
  }
  if (
    action === 'decide' &&
    ['correct', 'rejected'].includes(kind) &&
    typeof detail === 'string' &&
    detail.trim() &&
    detail.length <= 700
  ) {
    const { data, error } = await db.rpc('wd_decide', {
      t: id,
      k: kind,
      msg: detail.trim(),
    })
    return error || !data
      ? bad('Verifique o cadastro e se o aviso está ativo.')
      : ok
  }
  return bad('Ação inválida')
}
