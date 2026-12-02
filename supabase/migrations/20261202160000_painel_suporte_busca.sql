alter table public.tickets
  add column if not exists area text,
  add column if not exists afetado text check (afetado in ('lojista', 'cliente')),
  add column if not exists anexos text[] not null default '{}';

alter table public.tickets drop constraint if exists tickets_status_check;
alter table public.tickets add constraint tickets_status_check
  check (status in ('aberto', 'em_andamento', 'resolvido', 'fechado', 'cancelado'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('suporte-anexos', 'suporte-anexos', false, 3145728, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

create policy "Gestores leem anexos de suporte" on storage.objects for select to authenticated
using (bucket_id = 'suporte-anexos' and exists (
  select 1 from public.usuarios_loja u where u.tenant_id::text = (storage.foldername(name))[1]
    and u.user_id = (select auth.uid()) and u.ativo
    and public.has_active_tenant_role(u.tenant_id, array['owner','manager'])
));

create policy "Gestores enviam anexos de suporte" on storage.objects for insert to authenticated
with check (bucket_id = 'suporte-anexos' and exists (
  select 1 from public.usuarios_loja u where u.tenant_id::text = (storage.foldername(name))[1]
    and u.user_id = (select auth.uid()) and u.ativo
    and public.has_active_tenant_role(u.tenant_id, array['owner','manager'])
));

create policy "Autores removem anexos de suporte nao vinculados" on storage.objects for delete to authenticated
using (bucket_id = 'suporte-anexos' and owner_id = (select auth.uid())::text
  and not exists (select 1 from public.tickets t where name = any(t.anexos)));

create or replace function public.buscar_painel_lojista(p_tenant uuid, p_termo text)
returns table (tipo text, id uuid, titulo text, detalhe text)
language sql stable security invoker set search_path = ''
as $$
  with consulta as (
    select translate(lower(ltrim(trim(p_termo), '#')), 'áàãâäéèêëíìîïóòõôöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') termo,
      nullif(regexp_replace(p_termo, '[^0-9]', '', 'g'), '') digitos
    where length(ltrim(trim(p_termo), '#')) between 1 and 100
      and public.has_active_tenant_role(p_tenant, array['owner','manager'])
  ), dados as (
    select 'Pedido' tipo, p.id, coalesce(p.codigo, left(p.id::text, 8)) titulo,
      p.cliente_nome detalhe, concat_ws(' ', p.codigo, p.id, p.cliente_nome, p.status, p.forma_pagamento, p.bairro_entrega, p.cupom_aplicado) palavras, p.cliente_whatsapp fone
      from public.pedidos p where p.tenant_id = p_tenant and p.deleted_at is null
    union all select 'Cliente', c.id, c.nome, c.telefone, concat_ws(' ', c.nome, c.email), c.telefone
      from public.clientes c where c.tenant_id = p_tenant
    union all select 'Produto', p.id, p.nome, null, concat_ws(' ', p.nome, p.descricao), null
      from public.produtos p where p.tenant_id = p_tenant
    union all select 'Categoria', c.id, c.nome, null, c.nome, null from public.categorias c where c.tenant_id = p_tenant
    union all select 'Complemento', c.id, c.nome, null, concat_ws(' ', c.nome, c.descricao), null from public.complementos c where c.tenant_id = p_tenant
    union all select 'Cupom', c.id, c.codigo, null, c.codigo, null from public.cupons c where c.tenant_id = p_tenant
    union all select 'Insumo', i.id, i.nome, null, i.nome, null from public.insumos i where i.tenant_id = p_tenant
    union all select 'Mesa', m.id, coalesce(m.nome, 'Mesa ' || m.numero), null, concat_ws(' ', m.nome, 'mesa', m.numero), null from public.mesas m where m.tenant_id = p_tenant
    union all select 'Despesa', d.id, d.nome, d.categoria, concat_ws(' ', d.nome, d.categoria), null from public.despesas d where d.tenant_id = p_tenant
    union all select 'Bairro', e.id, e.bairro, null, e.bairro, null from public.enderecos_entrega e where e.tenant_id = p_tenant
    union all select 'Variante', v.id, v.nome, p.nome, concat_ws(' ', v.nome, p.nome), null from public.variantes v
      join public.produtos p on p.id = v.produto_id where p.tenant_id = p_tenant
    union all select 'Chamado', t.id, t.assunto, null, concat_ws(' ', t.assunto, t.descricao), null from public.tickets t where t.tenant_id = p_tenant
  ), resultados as (
    select d.*, row_number() over (partition by d.tipo order by
      (lower(d.titulo) = c.termo) desc, d.titulo, d.id) pos
    from dados d cross join consulta c
    where strpos(translate(lower(d.palavras), 'áàãâäéèêëíìîïóòõôöúùûüç', 'aaaaaeeeeiiiiooooouuuuc'), c.termo) > 0
      or (c.termo ~ '^[-0-9+(). ]+$' and length(c.digitos) >= 3
        and (strpos(regexp_replace(d.fone, '[^0-9]', '', 'g'), c.digitos) > 0
          or (length(c.digitos) in (12,13) and c.digitos like '55%'
            and strpos(regexp_replace(d.fone, '[^0-9]', '', 'g'), substr(c.digitos, 3)) > 0)))
  )
  select r.tipo, r.id, r.titulo, r.detalhe from resultados r where r.pos <= 5 order by r.pos, r.tipo;
$$;

revoke execute on function public.buscar_painel_lojista(uuid,text) from public, anon;
grant execute on function public.buscar_painel_lojista(uuid,text) to authenticated;
