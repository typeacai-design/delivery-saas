import { NextResponse } from 'next/server'
import { MANAGEMENT_ROLES, authenticatedTenant, tenantAuthStatus } from '@/lib/tenant-auth'
import { areasSuporte, bucketSuporte, imagensSuporte, limiteAnexosSuporte } from '@/lib/suporte'

const categorias = ['bug', 'duvida', 'billing', 'sugestao']
const prioridades = ['baixa', 'normal', 'alta', 'urgente']
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

function falha(error: string, status: number) {
  return NextResponse.json({ error }, { status })
}

export async function GET() {
  const auth = await authenticatedTenant(MANAGEMENT_ROLES)
  const status = tenantAuthStatus(auth)
  if (status) return falha('Sem acesso aos chamados.', status)

  const { data, error } = await auth.supabase.from('tickets')
    .select('id, assunto, descricao, area, afetado, status, resposta_admin, anexos, created_at')
    .eq('tenant_id', auth.tenantId).order('created_at', { ascending: false })

  if (error) return falha('Não foi possível carregar os chamados.', 500)
  const paths = data.flatMap(ticket => (ticket.anexos as string[]).filter(path => path.startsWith(auth.tenantId + '/')))
  const signed = paths.length ? await auth.supabase.storage.from(bucketSuporte).createSignedUrls(paths, 3600) : null
  const urls = new Map(signed?.data?.map(file => [file.path, file.signedUrl]))
  return NextResponse.json({ tickets: data.map(ticket => ({
    ...ticket,
    anexos: (ticket.anexos as string[]).flatMap(path => urls.get(path) || []),
  })) })
}

export async function POST(request: Request) {
  const auth = await authenticatedTenant(MANAGEMENT_ROLES)
  const status = tenantAuthStatus(auth)
  if (status || !auth.user) return falha('Sem acesso aos chamados.', status || 401)

  const multipart = request.headers.get('content-type')?.startsWith('multipart/form-data')
  const form = multipart ? await request.formData().catch(() => null) : null
  const input = multipart
    ? (form && Object.fromEntries(form))
    : await request.json().catch(() => null)
  if (!input || typeof input !== 'object') return falha('Dados inválidos.', 400)

  const { categoria = 'duvida', prioridade = 'normal', area, afetado } = input
  const assunto = typeof input.assunto === 'string' ? input.assunto.trim() : ''
  const descricao = typeof input.descricao === 'string' ? input.descricao.trim() : ''
  if (!assunto || assunto.length > 150 || !descricao || descricao.length > 5000 ||
      !categorias.includes(categoria) || !prioridades.includes(prioridade) ||
      ((multipart || area != null) && !areasSuporte.some(item => item === area)) ||
      ((multipart || afetado != null) && !['lojista', 'cliente'].includes(afetado))) {
    return falha('Confira o título, a descrição, a área e quem foi afetado.', 400)
  }

  const files = (form?.getAll('imagens') || []).filter((file): file is File => file instanceof File && file.size > 0)
  if (files.length > 3 || files.some(file => !imagensSuporte.includes(file.type)) ||
      files.reduce((size, file) => size + file.size, 0) > limiteAnexosSuporte) {
    return falha('Envie até 3 imagens PNG, JPEG ou WebP, com até 3 MB no total.', 400)
  }

  const anexos: string[] = []
  const storage = auth.supabase.storage.from(bucketSuporte)
  for (const file of files) {
    const path = `${auth.tenantId}/${crypto.randomUUID()}.${file.type.split('/')[1]}`
    const { error } = await storage.upload(path, file, { contentType: file.type })
    if (error) {
      if (anexos.length) await storage.remove(anexos)
      return falha('Não foi possível anexar as imagens.', 500)
    }
    anexos.push(path)
  }

  const { data, error } = await auth.supabase.from('tickets').insert({
    tenant_id: auth.tenantId, user_id: auth.user.id, assunto, descricao, categoria, prioridade,
    area: area ?? null, afetado: afetado ?? null, anexos,
  }).select('id').single()
  if (error) {
    if (anexos.length) await storage.remove(anexos)
    return falha('Não foi possível abrir o chamado.', 500)
  }
  return NextResponse.json(data)
}

export async function PATCH(request: Request) {
  const auth = await authenticatedTenant(MANAGEMENT_ROLES)
  const status = tenantAuthStatus(auth)
  if (status) return falha('Sem acesso aos chamados.', status)

  const input = await request.json().catch(() => null)
  if (!input || typeof input.id !== 'string' || !uuid.test(input.id) ||
      !['cancelado', 'fechado'].includes(input.status)) return falha('Ação inválida.', 400)

  const { data, error } = await auth.supabase.from('tickets')
    .update({ status: input.status, updated_at: new Date().toISOString() })
    .eq('id', input.id).eq('tenant_id', auth.tenantId)
    .in('status', ['aberto', 'em_andamento']).select('id').maybeSingle()
  if (error) return falha('Não foi possível atualizar o chamado.', 500)
  if (!data) return falha('O chamado não está aberto.', 409)
  return NextResponse.json(data)
}
