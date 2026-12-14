'use client'
import { useEffect, useState } from 'react'

const path = '/api/push/lojista'
const scope = '/pedidos'
const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
async function subscription() {
  if (!('serviceWorker' in navigator)) return
  const registration = await navigator.serviceWorker.getRegistration(scope)
  if (registration?.scope === new URL(scope,location.origin).href) return registration.pushManager.getSubscription()
}
export async function disableMerchantPush() {
  const sub = await subscription()
  if (!sub) return
  await Promise.all([sub.unsubscribe(),fetch(path,{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({endpoint:sub.endpoint}),keepalive:true})])
}
async function save(sub:PushSubscription) {
  const res = await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(sub.toJSON())})
  if (!res.ok) throw Error()
}
export default function MerchantPush(){
  const [state,set] = useState('loading')
  useEffect(()=>{
    let alive = true
    async function check(){
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1)
      if (ios && !matchMedia('(display-mode: standalone)').matches && !(navigator as Navigator & {standalone?:boolean}).standalone) return 'install'
      if (!publicKey || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported'
      if (Notification.permission==='denied') return 'denied'
      const sub=await subscription()
      if (!sub) return 'off'
      if (!alive) return 'off'
      await save(sub)
      return 'on'
    }
    check().then(v=>{if(alive)set(v)}).catch(()=>{if(alive)set('error')})
    return ()=>{alive=false}
  },[])
  async function toggle(){
    set('loading')
    try{
      if(state==='on'){await disableMerchantPush();set('off');return}
      if(Notification.permission!=='granted' && await Notification.requestPermission()!=='granted'){
        set(Notification.permission==='denied'?'denied':'off');return
      }
      const reg=await navigator.serviceWorker.register('/sw-lojista.js',{scope})
      if(!reg.active){
        const worker=reg.installing || reg.waiting
        if(!worker)throw Error()
        await new Promise<void>((resolve,reject)=>{
          const timeout=setTimeout(reject,12000)
          const check=()=>{if(worker.state==='activated'){clearTimeout(timeout);resolve()}}
          worker.addEventListener('statechange',check)
          check()
        })
      }
      const key=Uint8Array.from(atob(publicKey!.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))
      const sub=await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key})
      await save(sub)
      set('on')
    }catch{set('error')}
  }
  const instructions:Record<string,string>={
    install:'No Safari, toque em Compartilhar → Adicionar à Tela de Início. Abra o ícone WeDelivery e ative as notificações pelo sino.',
    denied:'Permita notificações nas configurações do navegador e do aparelho.',
    unsupported:'Notificações indisponíveis neste navegador.',
    loading:'Verificando notificações…'
  }
  return <div className="mb-3 rounded-xl bg-white p-3 text-sm">
    <strong>Novos pedidos neste aparelho</strong>
    {instructions[state]?<p className="mt-1">{instructions[state]}</p>:<>
      {state==='error'&&<p role="alert">Não foi possível confirmar a inscrição.</p>}
      <button type="button" className="mt-2 w-full rounded-xl bg-emerald-700 px-3 py-3 font-semibold text-white" onClick={toggle}>
        {state==='on'?'Desativar notificações':'Ativar notificações'}
      </button>
    </>}
  </div>
}
