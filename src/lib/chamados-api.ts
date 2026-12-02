import 'server-only'
import { createClient } from '@supabase/supabase-js'
import { getAdminSession } from '@/lib/admin-auth'
import { authenticatedTenant, MANAGEMENT_ROLES } from '@/lib/tenant-auth'
import { afetados, areas, categorias, limiteBytesImagens, limiteImagens, statusAdmin } from './chamados'

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i

const resposta = (body: unknown, status = 200) => Response.json(body, {
  status,
  headers: { 'Cache-Control': 'no-store' },
})

function imagensValidas(imagens: unknown): imagens is string[] {
  if (!Array.isArray(imagens) || imagens.length > limiteImagens) return false

  let total = 0
  for (const imagem of imagens) {
    if (typeof imagem !== 'string' || imagem.length > limiteBytesImagens * 4 / 3 + 50) return false
    const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(imagem)
    if (!match) return false
    const bytes = Buffer.from(match[2], 'base64')
    total += bytes.length
    const png = bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
    const jpeg = bytes.subarray(0, 3).toString('hex') === 'ffd8ff'
    const webp = bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
    if (!(match[1] === 'png' ? png : match[1] === 'jpeg' ? jpeg : webp)) return false
  }
  return total <= limiteBytesImagens
}

export async function chamados(request: Request, admin: boolean) {
  try {
    const auth = admin ? null : await authenticatedTenant(MANAGEMENT_ROLES)
    if (admin ? !(await getAdminSession()) : !auth?.user) {
      return resposta({ error: 'Entre novamente para acessar o suporte.' }, 401)
    }
    if (!admin && !auth?.tenantId) return resposta({ error: 'Sem acesso ao suporte desta loja.' }, 403)

    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    if (request.method === 'GET') {
      const id = new URL(request.url).searchParams.get('id')
      if (id && !uuid.test(id)) return resposta({ error: 'Chamado inválido.' }, 400)
      const campos = 'id,assunto,categoria,status,created_at'
      const loja = admin ? ',tenants(nome)' : ''
      const detalhe = id ? ',descricao,afetado,imagens,conversa,resposta_admin' : ''
      let query = db.from('tickets').select(campos + loja + detalhe)
      if (auth) query = query.eq('tenant_id', auth.tenantId)
      if (id) {
        const { data, error } = await query.eq('id', id).maybeSingle()
        if (error) throw error
        return data ? resposta({ chamado: data }) : resposta({ error: 'Chamado não encontrado.' }, 404)
      }
      const tickets = []
      const tamanhoPagina = 200
      for (let inicio = 0; ; inicio += tamanhoPagina) {
        const { data, error } = await query.order('updated_at', { ascending: false }).order('id')
          .range(inicio, inicio + tamanhoPagina - 1)
        if (error) throw error
        tickets.push(...data)
        if (data.length < tamanhoPagina) break
      }
      return resposta({ tickets })
    }

    if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
      return resposta({ error: 'Envie os dados em JSON.' }, 415)
    }
    const body = await request.json().catch(() => null)
    if (!body || typeof body !== 'object') return resposta({ error: 'Dados inválidos.' }, 400)

    if (request.method === 'POST' && auth?.user) {
      const { area, aba, afetado, descricao, categoria = 'duvida', imagens = [] } = body
      const secoes = typeof area === 'string' && Object.hasOwn(areas, area) ? areas[area as keyof typeof areas] : null
      const assunto = secoes?.includes(aba) ? `${area} → ${aba}` : null
      const relato = typeof descricao === 'string' ? descricao.trim() : ''
      if (!assunto || !relato || relato.length > 4000 || (typeof categoria !== 'string' || !Object.hasOwn(categorias, categoria))
        || (categoria === 'bug' && !afetados.includes(afetado))) {
        return resposta({ error: 'Preencha a área, a aba e a descrição do chamado.' }, 400)
      }
      if (!imagensValidas(imagens)) return resposta({ error: 'Anexe até 3 imagens JPG, PNG ou WebP, com até 2 MB no total.' }, 400)

      const { data, error } = await db.from('tickets').insert({
        tenant_id: auth.tenantId, user_id: auth.user.id, assunto, descricao: relato, categoria,
        area, aba, afetado: categoria === 'bug' ? afetado : null, imagens,
      }).select('id').single()
      if (error) throw error
      return resposta(data, 201)
    }

    const { id, status = null } = body
    const mensagem = typeof body.mensagem === 'string' ? body.mensagem.trim() : ''
    if (typeof id !== 'string' || !uuid.test(id) || mensagem.length > 4000 || (!status && !mensagem)
      || (status !== null && (admin ? !Object.hasOwn(statusAdmin, status) : !['fechado', 'cancelado'].includes(status)))) {
      return resposta({ error: 'Informe uma resposta ou um status válido.' }, 400)
    }
    const { data, error } = await db.rpc('atualizar_chamado', {
      p_id: id, p_tenant: auth?.tenantId ?? null, p_admin: admin, p_status: status, p_mensagem: mensagem || null,
    })
    if (error) throw error
    return data ? resposta({ ok: true }) : resposta({ error: 'Este chamado não pode ser alterado.' }, 409)
  } catch (error) {
    console.error('Erro no suporte', error)
    return resposta({ error: 'Não foi possível acessar o suporte. Tente novamente.' }, 500)
  }
}
