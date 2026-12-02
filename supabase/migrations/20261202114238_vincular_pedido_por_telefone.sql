SET LOCAL lock_timeout = '3s';

-- A phone can link an order to a CRM record. Only the existing browser
-- credential grants permission to update that record's profile.
CREATE FUNCTION public.salvar_cliente_cardapio(
  p_tenant_id uuid, p_token_hash text, p_cliente jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $function$
DECLARE
  v_telefone text := regexp_replace(coalesce(p_cliente->>'telefone', ''), '[^0-9]', '', 'g');
  v_cliente public.clientes%ROWTYPE;
BEGIN
  IF nullif(p_token_hash, '') IS NULL THEN
    RAISE EXCEPTION 'identidade_cliente_ausente';
  END IF;

  -- Profile saving and order creation share the same lock. The second
  -- request sees a committed registration before deciding whether to insert.
  PERFORM pg_advisory_xact_lock(hashtextextended('cliente-cardapio:' || p_tenant_id::text, 0));

  IF v_telefone <> '' THEN
    SELECT c.* INTO v_cliente
    FROM public.clientes c
    WHERE c.tenant_id = p_tenant_id AND c.ativo
      AND regexp_replace(c.telefone, '[^0-9]', '', 'g') = v_telefone
    ORDER BY (c.acesso_token_hash = p_token_hash) DESC NULLS LAST, c.created_at, c.id
    LIMIT 1 FOR UPDATE;
  END IF;

  IF v_cliente.id IS NULL THEN
    SELECT c.* INTO v_cliente
    FROM public.clientes c
    WHERE c.tenant_id = p_tenant_id AND c.acesso_token_hash = p_token_hash
    FOR UPDATE;
  END IF;

  IF v_cliente.id IS NOT NULL THEN
    IF v_cliente.ativo AND v_cliente.acesso_token_hash = p_token_hash THEN
      UPDATE public.clientes SET
        nome = coalesce(nullif(p_cliente->>'nome', ''), nome),
        telefone = coalesce(nullif(v_telefone, ''), telefone),
        endereco = coalesce(nullif(p_cliente->>'endereco', ''), endereco),
        data_nascimento = coalesce(nullif(p_cliente->>'data_nascimento', '')::date, data_nascimento),
        cpf = coalesce(nullif(p_cliente->>'cpf', ''), cpf)
      WHERE id = v_cliente.id AND tenant_id = p_tenant_id;
    END IF;
    RETURN v_cliente.id;
  END IF;

  IF v_telefone = '' THEN RETURN NULL; END IF;
  INSERT INTO public.clientes (
    tenant_id, nome, telefone, endereco, data_nascimento, cpf, acesso_token_hash, total_pedidos
  ) VALUES (
    p_tenant_id, p_cliente->>'nome', v_telefone, nullif(p_cliente->>'endereco', ''),
    nullif(p_cliente->>'data_nascimento', '')::date, nullif(p_cliente->>'cpf', ''), p_token_hash, 0
  ) RETURNING id INTO v_cliente.id;
  RETURN v_cliente.id;
END
$function$;

REVOKE EXECUTE ON FUNCTION public.salvar_cliente_cardapio(uuid, text, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.salvar_cliente_cardapio(uuid, text, jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.criar_pedido_atomico(p_tenant_id uuid, p_token_hash text, p_idempotency_hash text, p_cliente jsonb, p_pedido jsonb, p_itens jsonb, p_ignorar_estoque boolean DEFAULT false, p_convite_codigo text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions', 'pg_temp'
 SET "TimeZone" TO 'America/Sao_Paulo'
AS $function$
DECLARE
  v_pedido pedidos%ROWTYPE;
  v_cliente_id UUID;
  v_cupom cupons%ROWTYPE;
  r RECORD;
  v_cashback_solicitado numeric(12,2) := 0;
  v_cashback_restante numeric(12,2) := 0;
  v_cashback_parcela numeric(12,2) := 0;
  v_cashback_credito record;
  v_cashback_usos jsonb := '[]'::jsonb;
BEGIN
  -- 1) Idempotencia: se ja existe pedido com mesmo hash, retorna ele
  SELECT * INTO v_pedido FROM pedidos
  WHERE tenant_id=p_tenant_id AND idempotency_key_hash=p_idempotency_hash
  LIMIT 1;
  IF FOUND THEN
    RETURN jsonb_build_object(
      'id',v_pedido.id,'codigo',v_pedido.codigo,'status',v_pedido.status,
      'valor_subtotal',v_pedido.valor_subtotal,'taxa_entrega',v_pedido.taxa_entrega,
      'valor_desconto',v_pedido.valor_desconto,'valor_total',v_pedido.valor_total,
      'tipo_entrega',v_pedido.tipo_entrega,'forma_pagamento',v_pedido.forma_pagamento,'troco_para',v_pedido.troco_para
    );
  END IF;

  -- 2) Resolve the CRM record without granting access to its profile.
  v_cliente_id := public.salvar_cliente_cardapio(p_tenant_id, p_token_hash, p_cliente);
  IF v_cliente_id IS NOT NULL THEN
    UPDATE public.clientes SET
      total_pedidos = COALESCE(total_pedidos, 0) + 1,
      ultimo_pedido_em = now()
    WHERE id = v_cliente_id AND tenant_id = p_tenant_id;
  END IF;

  -- 3) Validar e consumir cupom
  IF NULLIF(p_pedido->>'cupom_aplicado','') IS NOT NULL THEN
    SELECT * INTO v_cupom FROM cupons
    WHERE tenant_id=p_tenant_id AND codigo=p_pedido->>'cupom_aplicado' AND ativo=true
    FOR UPDATE;
    IF NOT FOUND
       OR (v_cupom.validade IS NOT NULL AND v_cupom.validade < current_date)
       OR (v_cupom.max_usos IS NOT NULL AND COALESCE(v_cupom.usos_atuais,0) >= v_cupom.max_usos) THEN
      RAISE EXCEPTION 'cupom_indisponivel';
    END IF;
    UPDATE cupons SET usos_atuais=COALESCE(usos_atuais,0)+1 WHERE id=v_cupom.id;
  END IF;


  -- Consumo transacional: bloqueia a conta do cliente, expira créditos antigos
  -- e impede uso simultâneo do mesmo saldo em dois pedidos.
  v_cashback_solicitado:=coalesce((p_pedido->>'cashback_usado')::numeric,0);
  if v_cashback_solicitado<0 or v_cashback_solicitado>coalesce((p_pedido->>'valor_desconto')::numeric,0)
    or v_cashback_solicitado>coalesce((p_pedido->>'valor_subtotal')::numeric,0)+coalesce((p_pedido->>'taxa_entrega')::numeric,0)
    or v_cashback_solicitado<>round(v_cashback_solicitado,2)
    then raise exception 'cashback_invalido'; end if;
  if v_cashback_solicitado>0 then
    PERFORM 1 FROM public.clientes
    WHERE id = v_cliente_id AND tenant_id = p_tenant_id
      AND acesso_token_hash = p_token_hash AND ativo
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'cashback_sem_identidade'; END IF;
    if not exists(select 1 from tenants where id=p_tenant_id and (config->>'cashback_ativo')::boolean=true)
      then raise exception 'cashback_desativado'; end if;
    v_cashback_restante:=v_cashback_solicitado;
    for v_cashback_credito in
      select id,valor_restante from cashback_creditos
      where tenant_id=p_tenant_id and cliente_id=v_cliente_id and valor_restante>0
        and (expira_em is null or expira_em>now())
      order by expira_em asc nulls last,criado_em asc,id asc for update
    loop
      exit when v_cashback_restante<=0;
      v_cashback_parcela:=least(v_cashback_restante,v_cashback_credito.valor_restante);
      update cashback_creditos set valor_restante=valor_restante-v_cashback_parcela where id=v_cashback_credito.id;
      v_cashback_usos:=v_cashback_usos||jsonb_build_array(jsonb_build_object('credito_id',v_cashback_credito.id,'valor',v_cashback_parcela));
      v_cashback_restante:=v_cashback_restante-v_cashback_parcela;
    end loop;
    if v_cashback_restante>0 then raise exception 'cashback_insuficiente'; end if;
    update clientes set saldo_cashback=greatest(0,coalesce(saldo_cashback,0)-v_cashback_solicitado) where id=v_cliente_id and tenant_id=p_tenant_id;
  end if;

  -- 4) Inserir pedido
  INSERT INTO pedidos(
    tenant_id,cliente_id,cliente_nome,cliente_whatsapp,cliente_acesso_token_hash,
    valor_subtotal,taxa_entrega,valor_desconto,valor_total,
    forma_pagamento,troco_para,
    bairro_entrega,taxa_bairro,endereco_entrega,numero_entrega,complemento_entrega,
    tipo_entrega,observacoes,cupom_aplicado,status,idempotency_key_hash
  ) VALUES (
    p_tenant_id, v_cliente_id,
    p_cliente->>'nome', p_cliente->>'telefone', p_token_hash,
    COALESCE((p_pedido->>'valor_subtotal')::numeric, 0),
    COALESCE((p_pedido->>'taxa_entrega')::numeric, 0),
    COALESCE((p_pedido->>'valor_desconto')::numeric, 0),
    COALESCE((p_pedido->>'valor_total')::numeric, 0),
    CASE
      WHEN jsonb_typeof(p_pedido->'formas_pagamento') = 'array'
       AND jsonb_array_length(p_pedido->'formas_pagamento') = 1 THEN
        ARRAY[p_pedido->'formas_pagamento'->0->>'forma']::text[]
      WHEN p_pedido->>'forma_pagamento' IS NOT NULL
       AND p_pedido->>'forma_pagamento' <> '' THEN
        ARRAY[p_pedido->>'forma_pagamento']::text[]
      ELSE ARRAY[]::text[]
    END,
    NULLIF(p_pedido->>'troco_para','')::numeric,
    NULLIF(p_pedido->>'bairro_entrega',''),
    COALESCE((p_pedido->>'taxa_entrega')::numeric, 0),
    NULLIF(p_pedido->>'endereco_entrega',''),
    NULLIF(p_pedido->>'numero_entrega',''),
    NULLIF(p_pedido->>'complemento_entrega',''),
    COALESCE(NULLIF(p_pedido->>'tipo_entrega',''),'delivery'),
    NULLIF(p_pedido->>'observacoes',''),
    NULLIF(p_pedido->>'cupom_aplicado',''),
    'novo',
    p_idempotency_hash
  )
  RETURNING * INTO v_pedido;


  if v_cashback_solicitado>0 then
    insert into cashback_utilizacoes(tenant_id,cliente_id,pedido_id,credito_id,valor)
    select p_tenant_id,v_cliente_id,v_pedido.id,(x->>'credito_id')::uuid,(x->>'valor')::numeric
    from jsonb_array_elements(v_cashback_usos) x;
  end if;

  -- 5) Inserir itens
  INSERT INTO pedido_itens(pedido_id,produto_id,nome,quantidade,valor_unitario,variante_id,variante_nome,complementos,observacao)
  SELECT
    v_pedido.id,
    (i->>'produto_id')::uuid,
    i->>'nome',
    (i->>'quantidade')::int,
    (i->>'valor_unitario')::numeric,
    NULLIF(i->>'variante_id','')::uuid,
    NULLIF(i->>'variante_nome',''),
    COALESCE(i->'complementos','[]'::jsonb),
    NULLIF(i->>'observacao','')
  FROM jsonb_array_elements(p_itens) i;

  -- 6) Baixa de estoque de produtos
  IF NOT p_ignorar_estoque THEN
    FOR r IN
      SELECT p.id, SUM((i->>'quantidade')::int) qtd
      FROM jsonb_array_elements(p_itens) i
      JOIN produtos p ON p.id=(i->>'produto_id')::uuid
      WHERE p.tenant_id=p_tenant_id AND p.controlar_estoque=true
      GROUP BY p.id
    LOOP
      UPDATE produtos
      SET quantidade_estoque=quantidade_estoque-r.qtd
      WHERE id=r.id AND tenant_id=p_tenant_id AND quantidade_estoque>=r.qtd;
      IF NOT FOUND THEN RAISE EXCEPTION 'estoque_produto_insuficiente'; END IF;
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'id',v_pedido.id,'codigo',v_pedido.codigo,'status',v_pedido.status,
    'valor_subtotal',v_pedido.valor_subtotal,'taxa_entrega',v_pedido.taxa_entrega,
    'valor_desconto',v_pedido.valor_desconto,'valor_total',v_pedido.valor_total,
    'tipo_entrega',v_pedido.tipo_entrega,'forma_pagamento',v_pedido.forma_pagamento,'troco_para',v_pedido.troco_para
  );

EXCEPTION WHEN unique_violation THEN
  SELECT * INTO v_pedido FROM pedidos
  WHERE tenant_id=p_tenant_id AND idempotency_key_hash=p_idempotency_hash;
  IF FOUND THEN
    RETURN jsonb_build_object(
      'id',v_pedido.id,'codigo',v_pedido.codigo,'status',v_pedido.status,
      'valor_subtotal',v_pedido.valor_subtotal,'taxa_entrega',v_pedido.taxa_entrega,
      'valor_desconto',v_pedido.valor_desconto,'valor_total',v_pedido.valor_total,
      'tipo_entrega',v_pedido.tipo_entrega,'forma_pagamento',v_pedido.forma_pagamento,'troco_para',v_pedido.troco_para
    );
  ELSE
    RAISE;
  END IF;
END;
$function$;

