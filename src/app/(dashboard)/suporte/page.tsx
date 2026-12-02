import Chamados from '@/components/chamados'

export default async function SuportePage({ searchParams }: { searchParams: Promise<{ chamado?: string }> }) {
  const { chamado } = await searchParams
  return <Chamados key={chamado || ''} inicial={typeof chamado === 'string' ? chamado : ''} />
}
