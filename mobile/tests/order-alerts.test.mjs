import test from 'node:test'
import assert from 'node:assert/strict'
import {OrderAlertTracker} from '../src/order-alert-tracker.ts'
test('orders in novo ring on entry, reload, return to novo and after a missed event', () => {
  const t = new OrderAlertTracker()
  const a = { id: 'a', status: 'novo', data_criacao: '2020-01-01' }
  const b = { id: 'b', status: 'novo' }
  t.snapshot([a, b, { id:'deleted',status:'novo',deleted_at:'today' }])
  t.receive(a)
  assert.deepEqual([...t.pending], ['a','b'])
  const revision = t.revision
  t.receive({ ...a, status:'preparando' })
  assert.equal(t.snapshot([a,b], revision), false)
  assert.deepEqual([...t.pending], ['b'])
  t.receive({ ...b, status:'cancelado' })
  assert.equal(t.pending.size, 0)
  t.receive(a)
  assert.equal(t.pending.size, 1)
  t.snapshot([])
  assert.equal(t.pending.size, 0)
  t.snapshot([a])
  assert.equal(t.pending.size, 1)
  t.remove('a')
  assert.equal(t.pending.size, 0)
})
