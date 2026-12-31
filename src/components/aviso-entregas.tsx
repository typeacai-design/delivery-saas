'use client'

import {useEffect,useRef,useState} from 'react'
import {useRouter} from 'next/navigation'

function acesso(usuario:string){
  const key='wd:entregas-v1:'+usuario
  const id=crypto.randomUUID()
  try{
    const nav=performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming|undefined
    const anterior=sessionStorage.getItem(key)
    if(anterior && (nav?.type==='reload'||nav?.type==='back_forward') && !document.documentElement.hasAttribute('data-wd-entregas')) {
      document.documentElement.setAttribute('data-wd-entregas','1')
      return anterior
    }
    document.documentElement.setAttribute('data-wd-entregas','1')
    sessionStorage.setItem(key,id)
  }catch{ /* Continua com o limite da conta no servidor. */ }
  return id
}

export default function AvisoEntregas({usuario}:{usuario:string}){
  const router=useRouter()
  const [mostrar,setMostrar]=useState(false)
  const pedido=useRef<Promise<boolean>|null>(null)
  const caixa=useRef<HTMLDialogElement>(null)
  function fechar(){setMostrar(false)}
  useEffect(()=>{
    let ativo=true
    function iniciar(){
      if(document.visibilityState!=='visible')return
      document.removeEventListener('visibilitychange',iniciar)
      pedido.current??=fetch('/api/avisos/entregas',{
        method:'POST',headers:{'Content-Type':'application/json','x-wd-aviso':'entregas'},
        body:JSON.stringify({usuario,acesso:acesso(usuario)})
      }).then(async r=>r.ok && (await r.json()).mostrar===true).catch(()=>false)
      pedido.current.then(ok=>{if(ativo&&ok)setMostrar(true)})
    }
    document.addEventListener('visibilitychange',iniciar)
    iniciar()
    return ()=>{ativo=false;document.removeEventListener('visibilitychange',iniciar)}
  },[usuario])
  useEffect(()=>{
    const d=caixa.current
    if(!mostrar||!d)return
    d.showModal()
    const overflow=document.body.style.overflow
    document.body.style.overflow='hidden'
    return ()=>{d.close();document.body.style.overflow=overflow}
  },[mostrar])
  if(!mostrar)return null
  return <dialog ref={caixa} id="wd-entregas-aviso" aria-labelledby="wd-entregas-titulo" onCancel={fechar}>
    <style>{`
    #wd-entregas-aviso{margin:auto;position:fixed;inset:0;padding:0;border:0;width:min(440px,calc(100vw - 28px));max-width:none;max-height:92vh;max-height:92dvh;overflow:auto;overscroll-behavior:contain;border-radius:24px;background:white;color:#162922;font:15px/1.46 system-ui,sans-serif;box-shadow:0 24px 85px #001c1840}
    #wd-entregas-aviso::backdrop{background:#081c17a8;backdrop-filter:blur(3px)}
    #wd-entregas-aviso button{cursor:pointer;font:inherit;font-weight:650;border:0;color:#087541;background:transparent;border-radius:13px;padding:12px}
    #wd-entregas-aviso button:focus-visible{outline:3px solid #ffaa39}
    #wd-entregas-aviso p{margin:0;color:#50635b}
    #wd-entregas-aviso h1{font-size:clamp(23px,5.7vw,28px);font-weight:750;line-height:1.13;letter-spacing:-1px;margin:7px 0 10px}
    #wd-entregas-aviso .hero{height:clamp(100px,18dvh,156px);background:#dbf5df;position:relative;overflow:hidden}
    #wd-entregas-aviso .hero svg{width:100%;height:100%;display:block}
    #wd-entregas-aviso .x{position:absolute;top:12px;right:12px;background:white;color:#233930;border:1px solid #dceae1;font:24px/1 Arial;padding:0;width:36px;height:36px;border-radius:50%}
    #wd-entregas-aviso .copy{padding:22px 24px 12px}
    #wd-entregas-aviso .tag{font-size:11px;text-transform:uppercase;letter-spacing:1.4px;font-weight:800;color:#087541}
    #wd-entregas-aviso .row{display:flex;flex-direction:column;gap:6px;align-items:center;margin:17px 0 0}
    #wd-entregas-aviso .row b{display:block;font-size:15px;margin-bottom:2px}
    #wd-entregas-aviso .row p{font-size:14px}
    #wd-entregas-aviso .row svg{flex:none;width:36px;height:36px;padding:7px;background:#e7f8ed;border-radius:11px;color:#078445;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
    #wd-entregas-aviso .go{display:block;width:100%;background:#068344;color:white;min-height:46px;margin-top:21px}
    #wd-entregas-aviso .go:hover{background:#066b3a}
    #wd-entregas-aviso .later{width:100%;margin-top:3px}
    #wd-entregas-aviso .copy,#wd-entregas-aviso .copy :is(h1,p,b,.row,.tag,button){text-align:center;text-wrap:balance}
    #wd-entregas-aviso .copy>p strong{display:block}
    #wd-entregas-aviso .row>div{width:100%}
    #wd-entregas-aviso .row svg{width:32px;height:32px;padding:6px}
    @media(max-width:410px),(max-height:720px){#wd-entregas-aviso .copy{padding:16px 18px 8px}#wd-entregas-aviso .row{margin-top:13px}#wd-entregas-aviso .go{margin-top:15px}#wd-entregas-aviso .copy>p{font-size:14px}#wd-entregas-aviso .hero{height:112px}#wd-entregas-aviso .row p{font-size:13.5px}}
    `}</style>
    <div className="hero">
<svg viewBox="0 0 440 156" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<rect width="440" height="156" fill="#e0f4e6"/><path fill="#b8e9c8" d="M0 0h97L0 93zm440 90-68 66h68zM135 55l59-58h52l-68 69z"/><path d="M-20 160L152 -10M28 170L221 -20M84 180L276 -12M166 191L381 -22M236 195L472 -41M318 197L471 44M-25 52L329 188M32 -21L467 147M200 -28L463 74" stroke="#fff" strokeWidth="10" fill="none"/><path d="M-30 123L87 164M278 -10L470 63" stroke="#acdfe3" strokeWidth="23"/>
<path d="M133 110L191 132Q198 134 205 127L263 69Q269 63 275 66L310 80" fill="none" stroke="white" strokeWidth="11"/><path d="M133 110L191 132Q198 134 205 127L263 69Q269 63 275 66L310 80" stroke="#04894a" strokeWidth="5" strokeLinecap="round" strokeDasharray="6 9" fill="none"/>
<ellipse cx="310" cy="81" rx="20" ry="6" fill="#166d4933"/><path d="M310 81C301 69 283 55 283 38a27 27 0 1154 0c0 17-18 31-27 43Z" fill="#00864a" stroke="white" strokeWidth="3"/><circle cx="310" cy="38" r="10" fill="white"/>
<g transform="translate(99 39)"><rect x="2" y="21" width="71" height="55" rx="6" fill="#fff" stroke="#16513e" strokeWidth="3"/><path d="M13 75V43h19v32M41 43h21v18H41Z" fill="#a3e4c4" stroke="#16513e" strokeWidth="3"/><path d="M-4 23L6 1h62l11 22v4q-8 15-17 2-8 12-17 0-8 12-16 0-8 12-16 0-9 13-17-2Z" fill="#07985a" stroke="#16513e" strokeWidth="3" strokeLinejoin="round"/><path d="M14 25l6-22h11l-2 22q-7 15-15 0M45 25L43 3h11l6 22q-7 15-15 0" fill="#fff"/></g></svg>
<button className="x" aria-label="Fechar aviso" type="button" onClick={fechar}>×</button></div>
<div className="copy"><div className="tag">Novidade no WeDelivery</div>
<h1 id="wd-entregas-titulo">Agora você pode cobrar o frete por km</h1>
<p>O cálculo usa a distância pelas ruas, da loja até o ponto de entrega. Prefere cobrar por bairro? <strong>Seus valores continuam iguais.</strong></p>
<div className="row"><svg viewBox="0 0 24 24"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg><div><b>Localização obrigatória nas entregas</b><p>Nos dois tipos de frete, o cliente informa rua, número e bairro e confirma o ponto no mapa. Só o complemento é opcional.</p></div></div>
<div className="row"><svg viewBox="0 0 24 24"><path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2ZM9 3v16M15 5v16"/></svg><div><b>Rota direto no pedido</b><p>Abra o ponto marcado pelo cliente no Google Maps ou no Waze.</p></div></div>
<button className="go" type="button" onClick={()=>{fechar();router.push('/configuracoes?tab=entregas')}}>Configurar entregas &nbsp; →</button><button className="later" type="button" onClick={fechar}>Entendi</button></div>
  </dialog>
}
