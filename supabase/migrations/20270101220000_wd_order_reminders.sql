-- The worker calls the same query again before delivery. Queue only the date,
-- avoiding truncation of long lists by wd_enqueue's 2500-character limit.
create or replace function public.wd_pending_orders(p_day date, p_shop uuid default null)
returns table(shop_id uuid, summary text)
language sql stable security invoker set search_path = '' as $$
  select p.tenant_id,
    to_char(p_day,'DD/MM/YYYY') || ' • ' || count(*) ||
    case when count(*)=1 then ' pedido pendente' else ' pedidos pendentes' end || E'\n' ||
    string_agg('#' || coalesce(nullif(p.codigo::text,''),left(p.id::text,8))
      || ' • ' || to_char(p.data_criacao at time zone 'America/Sao_Paulo','HH24:MI')
      || ' • ' || case p.status when 'preparando' then 'Preparando'
                    when 'pronto' then 'Pronto' when 'saiu' then 'Saiu' end,
      E'\n' order by p.data_criacao,p.id)
  from public.pedidos p join public.tenants t on t.id=p.tenant_id
  where (p_shop is null or p.tenant_id=p_shop)
    and t.status='active' and t.bloqueado is not true
    and p.deleted_at is null and p.tipo_pedido is distinct from 'consolidado'
    and p.status in ('preparando','pronto','saiu')
    and p.data_criacao >= (p_day::timestamp at time zone 'America/Sao_Paulo')
    and p.data_criacao < ((p_day+1)::timestamp at time zone 'America/Sao_Paulo')
    and (p.agendamento_para is null or p.agendamento_para < ((p_day+1)::timestamp at time zone 'America/Sao_Paulo'))
  group by p.tenant_id
$$;
revoke all on function public.wd_pending_orders(date,uuid) from public,anon,authenticated;
grant execute on function public.wd_pending_orders(date,uuid) to service_role;

-- pg_cron uses GMT. wd_enqueue has a unique constraint on kind + dedup.
select cron.schedule('wd_orders_next_day','0 11 * * *',$job$
  with yesterday as (select (now() at time zone 'America/Sao_Paulo')::date-1 as day)
  select public.wd_enqueue('ordersYesterday',o.shop_id,to_char(y.day,'YYYY-MM-DD'),
     o.shop_id::text || ':' || to_char(y.day,'YYYY-MM-DD'))
  from yesterday y cross join lateral public.wd_pending_orders(y.day) o
  where not exists (select 1 from public.wd_mail_models where kind='ordersYesterday' and not enabled)
$job$);
