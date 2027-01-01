import test from 'node:test'
import assert from 'node:assert/strict'
import { models, renderMail, reminderSample } from '../src/lib/wd-mail.ts'
import { civilDayShift } from '../src/lib/brasilia.ts'
import { readFileSync } from 'node:fs'
test('Resumo de pedidos preserva a lista ao personalizar assunto e corpo',()=>{
 const template=models.ordersYesterday
 assert.equal(template.enabled,true)
 const mail=renderMail('ordersYesterday',{subject:'Pendências',body:'Confira sua loja'},'Loja <A>',reminderSample)
 assert.equal(mail.subject,'Pendências')
 assert.ok(mail.html.includes('Loja &lt;A&gt;'))
 assert.ok(mail.text.includes('Confira sua loja'))
 assert.ok(mail.text.includes('#1045 • 18:32 • Preparando'))
 assert.ok(mail.text.includes('#1058 • 21:15 • Pronto'))
 assert.ok(mail.text.includes('https://wedelivery.site/pedidos'))
})
test('Resumo diário usa ontem, horários de Brasília e uma chave por loja e data',()=>{
 assert.equal(civilDayShift('2027-01-01',-1),'2026-12-31')
 const sql=readFileSync(new URL('../supabase/migrations/20270101220000_wd_order_reminders.sql',import.meta.url),'utf8')
 assert.match(sql,/p.status in \('preparando','pronto','saiu'\)/)
 assert.match(sql,/agendamento_para </)
 assert.match(sql,/p.deleted_at is null/)
 assert.match(sql,/group by p.tenant_id/)
 assert.match(sql,/0 11 \* \* \*/)
 assert.match(sql,/o.shop_id::text \|\| ':' \|\| to_char\(y.day/)
})
