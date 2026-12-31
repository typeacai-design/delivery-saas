import { buscar, rota } from '@/lib/frete-ors'
import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { authenticatedTenant } from '@/lib/tenant-auth'
import { rateLimited } from '@/lib/customer-identity'

const out=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}})
type MapboxFeature = { id?: unknown; place_name?: unknown; center?: unknown[] }
type MapboxSearchResponse = { features?: MapboxFeature[] }
const finiteCoord=(value:unknown,min:number,max:number)=>{const n=Number(value);return Number.isFinite(n)&&n>=min&&n<=max?n:null}

export async function GET(){
  const {tenantId,forbidden}=await authenticatedTenant(['owner','manager']);if(!tenantId)return out({error:forbidden?'Sem permissão':'Não autenticado'},forbidden?403:401)
  return out({configured:Boolean(process.env.ORS_API_KEY)})
}

export async function POST(request: Request) {
  const { tenantId, forbidden } = await authenticatedTenant(['owner','manager'])
  if(!tenantId)return out({error:forbidden?'Sem permissão':'Não autenticado'},forbidden?403:401)
  const admin=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false}})
  if(await rateLimited(admin,request,`map-admin-${tenantId}`,40))return out({error:'Limite excedido'},429)
  const body=await request.json().catch(()=>null)
  try {
    if(body?.action==='search')return out({configured:true,suggestions:await buscar(String(body.query||''))})
    if(body?.action==='route')return out(await rota(body.origem,body.destino))
  }catch{return out({configured:true,error:'Consulta indisponível. Confira o ponto no mapa.'},422)}
  return out({error:'Operação inválida'},400)
}