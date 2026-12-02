import { chamados } from '@/lib/chamados-api'

export const GET = (request: Request) => chamados(request, false)
export const POST = (request: Request) => chamados(request, false)
export const PATCH = (request: Request) => chamados(request, false)
