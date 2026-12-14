'use client'

import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { Bell, Volume2, VolumeX } from 'lucide-react'
import { useMerchantMobile } from '@/lib/use-merchant-mobile'
import { createClient } from '@/lib/supabase/client'
import { useOrderAlarm } from '@/lib/use-order-alarm'
import { OrderAlertTracker, type AlertOrder } from '@/lib/order-alert-tracker'

const OrderSoundContext = createContext({ somAtivado: true, alternarSom: () => {} })
export const useOrderSound = () => useContext(OrderSoundContext)

export default function GlobalSomPedidos({ children, tenantId }: { tenantId: string; children: React.ReactNode }) {
  const router = useRouter()
  const [pendingCount, setPendingCount] = useState(0)
  const [somAtivado, setSomAtivado] = useState(true)
  const mobile = useMerchantMobile()
  const enabled = mobile || somAtivado
  const onOrders = usePathname() === '/pedidos'
  const { ready, activate, once } = useOrderAlarm(enabled && pendingCount > 0)
  const enabledRef = useRef(enabled)
  useEffect(() => { enabledRef.current = enabled }, [enabled])
  useEffect(() => {
    if (!tenantId) return
    const tracker = new OrderAlertTracker(), supabase = createClient()
    const controller = new AbortController()
    let disposed = false, polling = false
    const refresh = () => { if (!disposed) setPendingCount(tracker.pending.size) }
    const snapshot = async () => {
      if (polling || disposed) return
      polling = true
      const revision = tracker.revision
      try {
        const orders: AlertOrder[] = []
        for (let start = 0; !disposed; start += 100) {
          const { data, error } = await supabase.from('pedidos').select('id,status')
            .eq('tenant_id',tenantId).eq('status','novo').is('deleted_at',null)
            .order('id').range(start,start+99).abortSignal(controller.signal)
          if (error || !data || disposed) return
          orders.push(...data)
          if (data.length < 100) break
        }
        if (!disposed && tracker.snapshot(orders,revision)) refresh()
      } catch { /* Preserve pending alerts during network interruptions. */ }
      finally { polling = false }
    }
    const channel = supabase.channel('merchant-order-alerts-'+tenantId)
      .on('postgres_changes',{event:'*',schema:'public',table:'pedidos',filter:'tenant_id=eq.'+tenantId},payload => {
        if (disposed) return
        if (payload.eventType==='DELETE') tracker.remove(payload.old.id)
        else {
          const order = payload.new as AlertOrder
          if (payload.eventType==='INSERT' && order.status==='preparando' && !order.deleted_at && enabledRef.current) once.current()
          tracker.receive(order)
        }
        refresh()
      }).subscribe(status => { if (status==='SUBSCRIBED') void snapshot() })
    const updated = (event: Event) => {
      const order = (event as CustomEvent<AlertOrder & {tenant_id?:string}>).detail
      if (order?.id && (!order.tenant_id || order.tenant_id===tenantId)) { tracker.receive(order); refresh() }
    }
    const visible = () => { if (!document.hidden) void snapshot() }
    document.addEventListener('visibilitychange',visible)
    window.addEventListener('online',snapshot)
    window.addEventListener('wd:order-updated',updated)
    const worker = window.navigator?.serviceWorker
    const onPush = (event: MessageEvent) => {
      if (event.data?.tipo === 'wd-pedido-lojista') void snapshot()
    }
    worker?.addEventListener('message',onPush)
    const timer = window.setInterval(snapshot,5000)
    void snapshot()
    return () => {
      disposed=true; controller.abort(); clearInterval(timer)
      worker?.removeEventListener('message',onPush)
      void supabase.removeChannel(channel)
      document.removeEventListener('visibilitychange',visible)
      window.removeEventListener('online',snapshot)
      window.removeEventListener('wd:order-updated',updated)
    }
  }, [tenantId, once])
  const alternarSom = () => setSomAtivado(value => !value)
  return <OrderSoundContext.Provider value={{ somAtivado, alternarSom }}>{children}
    <button type="button" onClick={alternarSom} className={`hidden md:flex wd-desktop-sound-toggle fixed bottom-20 right-6 z-50 size-12 rounded-full shadow-2xl items-center justify-center transition-all hover:scale-110 ${somAtivado ? 'bg-green-500 text-white' : 'bg-gray-400 text-white'}`} title={somAtivado ? 'Som ativado - clique para silenciar' : 'Som silenciado - clique para ativar'}>{somAtivado ? <Volume2 size={20} /> : <VolumeX size={20} />}</button>
    {enabled && !ready && <button type="button" className="fixed z-40 left-1/2 -translate-x-1/2 bottom-28 rounded-full bg-slate-900 px-4 py-3 text-sm text-white shadow-lg whitespace-nowrap" onClick={() => activate.current()}>Ativar som dos pedidos</button>}
    {pendingCount > 0 && !onOrders && <button type="button" className="wd-new-order-notification" onClick={() => router.push('/pedidos')}>
    <Bell size={22} aria-hidden="true" /><span><strong>{pendingCount === 1 ? 'Novo pedido!' : `${pendingCount} novos pedidos!`}</strong><small>Toque para atender</small></span>
  </button>}</OrderSoundContext.Provider>
}
