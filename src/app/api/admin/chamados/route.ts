import { chamados } from '@/lib/chamados-api'

export const GET = (request: Request) => chamados(request, true)
export const PATCH = (request: Request) => chamados(request, true)
