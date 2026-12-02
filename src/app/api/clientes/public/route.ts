import { brasiliaDay } from '@/lib/brasilia'
import { formatarNomeProprio } from '@/lib/nome-proprio'
import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { bearerToken, hashAccessToken, isValidCpf, normalizeCpf, rateLimited, tokenMatches } from '@/lib/customer-identity'

function adminClient() { return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } }) }
const respond = (body: object, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
type CustomerProfileRow = { nome: unknown; telefone: unknown; endereco: unknown; data_nascimento: unknown; cpf: unknown }
const profile = (data: CustomerProfileRow) => ({ nome: data.nome, telefone: data.telefone, endereco: data.endereco, data_nascimento: data.data_nascimento, cpf: data.cpf })
function validIsoDate(value: unknown) {
  if (value === null || value === undefined || value === '') return true
  const text = String(value)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false
  const date = new Date(text + 'T00:00:00Z')
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text && text <= brasiliaDay()
}

export async function POST(request: Request) {
  try {
    const admin = adminClient()
    if (await rateLimited(admin, request, 'customer-profile-write', 15)) return respond({ error: 'Não foi possível processar a solicitação' }, 429)
    const { tenant_slug, nome, telefone, data_nascimento, endereco, cpf, access_token } = await request.json()
    if (!tenant_slug || !telefone || !nome || !access_token || String(access_token).length < 32) return respond({ error: 'Não foi possível processar a solicitação' }, 400)
    if (!isValidCpf(cpf)) return respond({ error: 'CPF inválido' }, 400)
    if (!validIsoDate(data_nascimento)) return respond({ error: 'Data de nascimento inválida' }, 400)
    const { data: tenant } = await admin.from('tenants').select('id').eq('slug', tenant_slug).single()
    if (!tenant) return respond({ error: 'Não foi possível processar a solicitação' }, 404)

    const numero = String(telefone).replace(/\D/g, '')
    if (numero.length < 10 || numero.length > 15) return respond({ error: 'Telefone inválido' }, 400)
    const values = {
      nome: formatarNomeProprio(nome).slice(0, 160),
      telefone: numero,
      endereco: endereco ? String(endereco).slice(0, 500) : null,
      data_nascimento: data_nascimento ? String(data_nascimento) : null,
      cpf: cpf ? normalizeCpf(cpf) : null,
    }
    const { error } = await admin.rpc('salvar_cliente_cardapio', {
      p_tenant_id: tenant.id,
      p_token_hash: hashAccessToken(String(access_token)),
      p_cliente: values,
    })
    if (error) throw error
    return respond(profile(values))
  } catch { console.error('customer_profile_write_failed'); return respond({ error: 'Não foi possível processar a solicitação' }, 500) }
}

export async function GET(request: Request) {
  try {
    const admin = adminClient()
    if (await rateLimited(admin, request, 'customer-profile-read')) return respond({ error: 'Não foi possível consultar o perfil' }, 429)
    const slug = new URL(request.url).searchParams.get('tenant_slug'); const token = bearerToken(request)
    if (!slug || token.length < 32) return respond({ error: 'Não foi possível consultar o perfil' }, 400)
    const { data: tenant } = await admin.from('tenants').select('id,config').eq('slug', slug).single()
    if (!tenant) return respond({ error: 'Não foi possível consultar o perfil' }, 404)
    const { data: matches } = await admin.from('clientes').select('id,nome,telefone,endereco,data_nascimento,cpf,acesso_token_hash,saldo_cashback').eq('tenant_id', tenant.id).eq('acesso_token_hash', hashAccessToken(token)).limit(2)
    const data = matches?.length === 1 ? matches[0] : null
    if (!data?.acesso_token_hash || !tokenMatches(token, data.acesso_token_hash)) return respond({ error: 'Não foi possível consultar o perfil' }, 404)
    const cfg=(tenant.config||{}) as any
    const {data: creditos}=await admin.from('cashback_creditos').select('valor_restante,expira_em,criado_em,valor_original').eq('tenant_id',tenant.id).eq('cliente_id',data.id).order('criado_em',{ascending:false}).limit(100)
    const {data:utilizacoes}=await admin.from('cashback_utilizacoes').select('valor,criado_em').eq('tenant_id',tenant.id).eq('cliente_id',data.id).order('criado_em',{ascending:false}).limit(50)
    const now=Date.now()
    const saldoDisponivel=(creditos||[]).filter(c=>!c.expira_em||new Date(c.expira_em).getTime()>now).reduce((s,c)=>s+Number(c.valor_restante||0),0)
    return respond({...profile(data),cashback:{ativo:cfg.cashback_ativo===true,saldo:Math.round(saldoDisponivel*100)/100,creditos:(creditos||[]).map(c=>({valor:Number(c.valor_original),restante:Number(c.valor_restante),expira_em:c.expira_em,criado_em:c.criado_em})),utilizacoes:(utilizacoes||[]).map(u=>({valor:Number(u.valor),criado_em:u.criado_em}))}})
  } catch { return respond({ error: 'Não foi possível consultar o perfil' }, 500) }
}
