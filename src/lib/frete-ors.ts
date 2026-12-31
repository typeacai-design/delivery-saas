import { createHmac, timingSafeEqual } from 'node:crypto'

export function ponto(p: any) {
  if (![p?.latitude,p?.longitude].every(v => (typeof v === 'number' || typeof v === 'string' && v.trim()) && Number.isFinite(Number(v)))) return null
  const latitude = Number(p.latitude), longitude = Number(p.longitude)
  if (Math.abs(latitude)>85 || Math.abs(longitude)>180 || (!latitude && !longitude)) return null
  return {latitude,longitude}
}

async function api(path:string,body?:object) {
  const key=process.env.ORS_API_KEY
  if (!key) throw new Error('Serviço de rotas indisponível')
  const res=await fetch('https://api.heigit.org/'+path,{
    headers:{Authorization:key,'Content-Type':'application/json'},
    method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,
    signal:AbortSignal.timeout(10000),cache:'no-store'
  })
  if(!res.ok) {
    console.warn('HeiGIT',body?'rota':'endereço',res.status)
    throw new Error('Consulta indisponível')
  }
  return res.json()
}

export async function buscar(text:string) {
  const params=new URLSearchParams({text:text.slice(0,220),'boundary.country':'BRA',size:'5'})
  const data=await api('pelias/v1/search?'+params)
  return (data.features||[]).flatMap((f:any)=>{
    const [longitude,latitude]=f.geometry?.coordinates||[]
    const p=ponto({latitude,longitude})
    return p?[{...p,id:String(f.properties.gid),label:String(f.properties.label)}]:[]
  })
}

export async function rota(a:any,b:any) {
  const origem=ponto(a), destino=ponto(b)
  if(!origem||!destino) throw new Error('Ponto inválido')
  const data=await api('openrouteservice/v2/directions/driving-car',{
    coordinates:[origem,destino].map(p=>[p.longitude,p.latitude]),instructions:false,geometry:false,radiuses:[350,350]
  })
  const s=data.routes?.[0]?.summary
  if(!Number.isFinite(s?.distance)||s.distance<0||!Number.isFinite(s.duration))throw new Error('Sem rota')
  return {km:s.distance/1000,minutos:Math.ceil(s.duration/60)}
}

export function preco(cfg:any,km:number) {
  const max=Number(cfg?.max_km), minimo=Number(cfg?.minimo), valor=Number(cfg?.valor_km)
  if(![max,minimo,valor,km].every(v=>Number.isFinite(v)&&v>=0)||max<=0||km>max)return null
  if(Array.isArray(cfg.faixas)){
    const faixa=cfg.faixas.find((item:{ate:number})=>Number.isFinite(item.ate)&&km<=item.ate)
    return faixa&&Number.isFinite(faixa.taxa)&&faixa.taxa>=0?Number(faixa.taxa):null
  }
  const raw=Math.max(minimo,km*valor)
  return cfg.arredondamento==='ceil'?Math.ceil(raw):cfg.arredondamento==='round'?Math.max(minimo,Math.round(raw)):Math.round(raw*100)/100
}

// A cotação vincula origem, destino, tarifa e loja sem repetir a consulta ao fechar o pedido.
export function assinatura(t:any,p:any,km:number,ate:number) {
  const dados=[t.id,ponto(t),ponto(p),t.config.entrega_km,km,ate]
  return createHmac('sha256',process.env.SUPABASE_SERVICE_ROLE_KEY!).update('frete-v1:'+JSON.stringify(dados)).digest('hex')
}
export function validar(t:any,p:any,q:any) {
  if(!Number.isFinite(q?.km)||!Number.isFinite(q?.ate)||q.ate<Date.now()||typeof q?.sinal!=='string'||!/^[0-9a-f]{64}$/.test(q.sinal))return null
  const expected=assinatura(t,p,q.km,q.ate)
  return timingSafeEqual(Buffer.from(expected),Buffer.from(q.sinal))?preco(t.config.entrega_km,q.km):null
}
