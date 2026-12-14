export type AlertOrder = { id: string; status: string; deleted_at?: string | null; data_criacao?: string }

export class OrderAlertTracker {
  readonly pending = new Set<string>()
  revision = 0

  receive(order: AlertOrder) {
    if (!order.id || !order.status) return
    if (!order.deleted_at && order.status === 'novo') this.pending.add(order.id)
    else this.pending.delete(order.id)
    this.revision++
  }

  remove(id: string) {
    this.pending.delete(id)
    this.revision++
  }

  // Only a complete, successful read can replace the set. A live event wins over an older read.
  snapshot(orders: AlertOrder[], revision = this.revision) {
    if (revision !== this.revision) return false
    this.pending.clear()
    for (const order of orders) this.receive(order)
    this.revision++
    return true
  }
}
