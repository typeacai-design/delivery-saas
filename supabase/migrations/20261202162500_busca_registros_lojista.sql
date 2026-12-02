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
    select 'Categoria' tipo, c.id, c.nome titulo, null::text detalhe, c.nome palavras, null::text fone from public.categorias c where c.tenant_id = p_tenant
    union all select 'Complemento', c.id, c.nome, null, concat_ws(' ', c.nome, c.descricao), null from public.complementos c where c.tenant_id = p_tenant
    union all select 'Cupom', c.id, c.codigo, null, c.codigo, null from public.cupons c where c.tenant_id = p_tenant
    union all select 'Insumo', i.id, i.nome, null, i.nome, null from public.insumos i where i.tenant_id = p_tenant
    union all select 'Mesa', m.id, coalesce(m.nome, 'Mesa ' || m.numero), null, concat_ws(' ', m.nome, 'mesa', m.numero), null from public.mesas m where m.tenant_id = p_tenant
    union all select 'Despesa', d.id, d.nome, d.categoria, concat_ws(' ', d.nome, d.categoria), null from public.despesas d where d.tenant_id = p_tenant
    union all select 'Bairro', e.id, e.bairro, null, e.bairro, null from public.enderecos_entrega e where e.tenant_id = p_tenant
    union all select 'Variante', v.id, v.nome, p.nome, concat_ws(' ', v.nome, p.nome), null from public.variantes v
      join public.produtos p on p.id = v.produto_id where p.tenant_id = p_tenant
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
