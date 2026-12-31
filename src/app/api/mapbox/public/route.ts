import { buscar, rota, ponto, assinatura, preco } from '@/lib/frete-ors'
import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { rateLimited } from '@/lib/customer-identity'

const db=()=>createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false}})
const out=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}})
export async function POST(request:Request){
  const admin=db(); const body=await request.json().catch(()=>null); if(!body||!['status','search','route'].includes(body.action))return out({error:'Operação inválida'},400)
  const slug=String(body.tenant_slug||'').trim().toLowerCase()
  const scope=['map-public',String(body.action),slug||'status'].join('-')
  if(await rateLimited(admin,request,scope,body.action==='search'?30:20))return out({error:'Limite excedido'},429)
  const {data:t}=await admin.from('tenants').select('id,latitude,longitude,config,cidade,estado').eq('slug',slug).eq('status','active').maybeSingle()
  if(!t)return out({error:'Loja indisponível'},404)
  if(body.action==='status')return out({configured:Boolean(process.env.ORS_API_KEY)})
  try {
    if(body.action==='search'){
      const rua=String(body.query||'').trim().slice(0,150)
      if(rua.length<3)return out({suggestions:[]})
      const norm=(s:string)=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()
      const areas=t.config?.entrega_km?.areas
      const city=Array.isArray(areas)&&areas.includes(body.bairro)?String(body.bairro).split(' • ')[1]||t.cidade:t.cidade
      const cidade=norm(city)
      const lista=await buscar([rua,city,t.estado].filter(Boolean).join(', '))
      const locais=lista.filter((item:any)=>!cidade||norm(item.label).includes(cidade))
      if(locais.length||!cidade)return out({suggestions:locais})
      const centros=await buscar([city,t.estado].filter(Boolean).join(', '))
      return out({suggestions:centros.filter((item:any)=>norm(item.label).includes(cidade)).slice(0,1).map((item:any)=>({...item,label:'Ver região de '+item.label+' e ajustar o pino'}))})
    }
    if(t.config?.entrega_metodo!=='km'||!ponto(t)||!ponto(body))return out({error:'Confira a localização e a modalidade de entrega.'},409)
    const {km,minutos}=await rota(t,body)
    const taxa=preco(t.config.entrega_km,km)
    if(taxa===null)return out({error:'Ponto fora da área de entrega. Confira a localização ou escolha retirada.'},422)
    const ate=Date.now()+30*60000
    return out({km,minutos,taxa,cotacao:{km,ate,sinal:assinatura(t,body,km,ate)}})
  } catch {return out({error:'Não foi possível consultar o trajeto. Marque o acesso pela rua ou tente novamente.'},422)}
}