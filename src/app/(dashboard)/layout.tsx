import AvisoEntregas from '@/components/aviso-entregas'
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import type { TenantRole } from '@/lib/tenant-auth'
import DashboardShell from './dashboard-shell'
import { INICIO_FUNCAO, ehFuncaoEquipe } from '@/lib/equipe'

/**
 * Server-side guard do AdminLayout (lojista).
 *
 * Roda antes da renderização do shell client. Se o usuário não for lojista,
 * redireciona ANTES de qualquer HTML ser gerado — sem flash de layout errado.
 *
 * - Sem sessão → /login
 * - Sessão sem membership → /login?error=access
 * - Equipe (kitchen/attendant/motoboy) → /acesso/<função>
 * - Tenant pending_approval → /aguardando-aprovacao
 * - Tenant inativo/suspenso → /login?error=inactive
 * - Lojista OK → renderiza o DashboardShell já com tenant e role populados
 *   (client não precisa refazer fetch só pra descobrir que é lojista).
 */
export const metadata = {
  manifest: '/manifest-lojista.webmanifest',
  appleWebApp: { capable: true, title: 'WeDelivery' },
}

export default async function DashboardLayoutServer({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  const cookieStore = await cookies()
  const activeTenantId = cookieStore.get('wd_active_tenant')?.value

  const { data: members } = await supabase
    .from('usuarios_loja')
    .select('tenant_id, role, ativo')
    .eq('user_id', user.id)
    .eq('ativo', true)

  if (!members || members.length === 0) {
    redirect('/login?error=access')
  }

  // Mesma ordenação do tenant-auth: owner primeiro.
  const ordered = [...members].sort((a, b) =>
    (a.role === 'owner' ? 0 : 1) - (b.role === 'owner' ? 0 : 1)
    || a.tenant_id.localeCompare(b.tenant_id)
  )
  const member = (activeTenantId && ordered.find((m) => m.tenant_id === activeTenantId))
    || ordered[0]
  const role = member?.role as TenantRole | undefined

  if (!role) redirect('/login?error=access')

  // Equipe (Cozinha, Garçom, Motoboy) nunca renderiza o painel do lojista: vai para a área própria.
  if (ehFuncaoEquipe(role)) redirect(INICIO_FUNCAO[role])
  if (role !== 'owner' && role !== 'manager') redirect('/login?error=access')

  // Validação do tenant ativo.
  const { data: tenant } = await supabase
    .from('tenants')
    .select('id, nome, status, logo_url')
    .eq('id', member.tenant_id)
    .maybeSingle()

  if (!tenant) redirect('/login?error=inactive')
  if (tenant.status === 'pending_approval') redirect('/aguardando-aprovacao')
  if (tenant.status !== 'active') redirect('/login?error=inactive')

  return (
    <>
    <AvisoEntregas key={user.id} usuario={user.id} />
    <DashboardShell
      tenantFromServer={tenant}
      roleFromServer={role}
    >
      {children}
    </DashboardShell>
    </>
  )
}
