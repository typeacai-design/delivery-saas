import Sales from './sales'
import { createClient } from '@supabase/supabase-js'
import { redirect } from 'next/navigation'
import { getAdminSession } from '@/lib/admin-auth'
import { dataBrasilia, nomeCompetencia } from '@/lib/assinaturas'
import { situacaoDasLojas } from '@/lib/assinaturas-server'
import { formatCurrency } from '@/lib/utils'
import {
  Store,
  AlertTriangle,
  Plus,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react'
import Link from 'next/link'

// Server Component do dashboard admin.
// Usa service_role porque admin não tem usuário no Supabase Auth (auth separado via cookie HttpOnly).
// Service_role ignora RLS e pode ler tudo.
function getAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  )
}

export default async function AdminDashboard() {
  if (!(await getAdminSession())) redirect('/painel-admin/login')
  const supabase = getAdminClient()

  const competencia = dataBrasilia().slice(0, 7) + '-01'
  const [{ data: previsaoCentavos, error: erroPrevisao }, { vencido }] =
    await Promise.all([
      supabase.rpc('previsao_receita_assinaturas', {
        p_competencia: competencia,
      }),
      situacaoDasLojas(),
    ])
  const previsao =
    erroPrevisao || previsaoCentavos == null
      ? 'Indisponível'
      : formatCurrency(Number(previsaoCentavos) / 100)
  const inadimplentes = vencido.size

  return (
    <div className="space-y-6">
      <Sales />
      <section className="wd-platform">
        <h2 className="text-lg font-semibold">Administração da plataforma</h2>
        <div className="wd-admin-stats">
          <Link href="/painel-admin/faturamento">
            <StatCard
              icon={TrendingUp}
              label="Previsão de receita"
              value={previsao}
              note={`Mensalidades de ${nomeCompetencia(competencia)}`}
              color="green"
              isCurrency
            />
          </Link>
          <Link href="/painel-admin/lojistas">
            <StatCard
              icon={Store}
              label="Gerenciar lojas"
              value="Lojistas"
              color="green"
            />
          </Link>
          <Link href="/painel-admin/faturamento">
            <StatCard
              icon={AlertTriangle}
              label="Inadimplentes"
              value={inadimplentes}
              color="red"
            />
          </Link>
        </div>
        <Link href="/painel-admin/lojistas?novo=1" className="btn-primary">
          <Plus size={14} /> Novo lojista
        </Link>
      </section>
    </div>
  )
}

function StatCard({
  icon: Icon,
  label,
  value,
  color,
  isCurrency,
  note,
}: {
  icon: LucideIcon
  label: string
  value: string | number
  color: 'green' | 'white' | 'red'
  isCurrency?: boolean
  note?: string
}) {
  const colorMap = {
    green: 'rgba(22,163,74,.12)',
    white: 'rgba(0,0,0,.06)',
    red: 'rgba(220,38,38,.12)',
  }
  const iconMap = {
    green: '#15803D',
    white: 'var(--ink)',
    red: '#DC2626',
  }
  const textMap = {
    green: 'gradient-text',
    white: '',
    red: 'text-red-500',
  }

  return (
    <div
      className={`wd-admin-stat ${isCurrency ? 'wd-admin-stat--currency' : ''}`}
    >
      <div
        className="wd-admin-stat-icon"
        style={{ background: colorMap[color] }}
      >
        <Icon size={14} style={{ color: iconMap[color] }} />
      </div>
      <p className={`wd-admin-stat-value ${textMap[color]}`}>{value}</p>
      <p className="wd-admin-stat-label">{label}</p>
      {note && <p className="wd-admin-stat-note">{note}</p>}
    </div>
  )
}
