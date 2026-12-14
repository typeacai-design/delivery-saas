self.addEventListener('install', event => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))
self.addEventListener('push', event => {
  let payload = {}
  try { payload = event.data.json() || {} } catch {}
  event.waitUntil(self.registration.showNotification('Novo pedido · WeDelivery', {
    body: payload.corpo || 'Abra o painel para conferir o pedido.',
    icon: '/apple-icon', badge: '/apple-icon', silent: false,
    ...(payload.tag ? {tag: payload.tag, renotify: true} : {}),
    requireInteraction: true, vibrate: [300,120,300]
  }))
})
self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(windows => {
    const url = new URL('/pedidos',self.location.origin).href
    const orders = windows.find(w => w.url === url)
    return orders ? orders.focus() : self.clients.openWindow(url)
  }))
})
