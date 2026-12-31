import { createClient } from '@supabase/supabase-js'
import { enviarEmail } from '@/lib/email/resend'

// O banco gera um identificador aleatório por aprovação. O solicitante
// não escolhe o destinatário, a loja ou o conteúdo.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  if (typeof body?.job !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(body.job)) {
    return new Response(null, { status: 400 })
  }
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: job, error } = await admin.from('avisos_aprovacao')
    .select('id,tenant_id,criado_em,tenants!inner(nome,status)')
    .eq('id', body.job).is('enviado_em', null).maybeSingle()
  if (error) return new Response(null, { status: 503 })
  const loja = Array.isArray(job?.tenants) ? job.tenants[0] : job?.tenants
  if (!job || loja?.status !== 'active' || Date.now() - Date.parse(job.criado_em) > 23 * 3600000) {
    return new Response(null, { status: 204 })
  }
  const { data, error: authError } = await admin.auth.admin.getUserById(job.tenant_id)
  const to = data?.user?.email?.trim()
  if (authError || !to || !/^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(to)) return new Response(null, { status: 503 })
  const nome = String(loja.nome).replace(/\s+/g, ' ').trim().slice(0, 150)
  const safe = nome.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  const login = 'https://wedelivery.site/login'
  const result = await enviarEmail({
    to,
    subject: 'Seu cadastro no WeDelivery foi aprovado!',
    idempotencyKey: 'aprovacao-' + job.id,
    text: `Olá, equipe da ${nome}! Seu cadastro foi aprovado e o painel já está liberado. Entre com a conta usada no cadastro para configurar a loja e montar seu cardápio digital. Acesse ${login} . Boas vendas! Equipe WeDelivery`,
    html: `<div style="background:#f1f6f3;padding:24px 12px"><div style="max-width:500px;margin:auto;background:white;padding:28px;border-radius:16px;font:16px/1.55 Arial,sans-serif;color:#16372c">
      <strong style="color:#087943;font-size:20px">WeDelivery</strong>
      <h1 style="font-size:24px">Seu cadastro foi aprovado!</h1>
      <p>Olá, equipe da <strong>${safe}</strong>!</p>
      <p>O painel da sua loja já está liberado. Entre com a mesma conta que usou no cadastro para configurar a loja e montar seu cardápio digital.</p>
      <p style="margin:28px 0"><a href="${login}" style="display:inline-block;background:#087943;color:white;padding:13px 22px;border-radius:9px;text-decoration:none;font-weight:bold">Acessar meu painel</a></p>
      <p>Boas vendas!<br>Equipe WeDelivery</p></div></div>`,
  })
  if (!result.success || !result.data?.id) return new Response(null, { status: 502 })
  const saved = await admin.from('avisos_aprovacao').update({
    enviado_em: new Date().toISOString(), provedor_id: result.data.id,
  }).eq('id', job.id).is('enviado_em', null)
  return new Response(null, { status: saved.error ? 503 : 204 })
}
