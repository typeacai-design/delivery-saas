SET LOCAL lock_timeout = '3s';
-- P0: internal RPCs must only be reachable from trusted server code.
REVOKE EXECUTE ON FUNCTION public.buscar_ou_unificar_cliente(uuid, text, text)
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.debug_buscar(uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;

-- Preserve the write path for owners and managers.
ALTER POLICY movimentacoes_tenant_usuarios ON public.movimentacoes_financeiras
  TO authenticated
  USING (public.has_active_tenant_role(tenant_id, ARRAY['owner', 'manager']))
  WITH CHECK (public.has_active_tenant_role(tenant_id, ARRAY['owner', 'manager']));

-- Explicitly put temporary relations after the application schema.
ALTER FUNCTION public.debug_buscar(uuid, text) SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.update_updated_at() SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.gerar_codigo_pedido(uuid) SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.gerar_codigo_pedido_trigger() SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.verificar_horarios_loja() SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.fn_pedido_pago_gerar_fluxo_caixa() SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.calcular_tempo_preparo(integer, uuid, timestamp with time zone) SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.unificar_cliente_antes_insert() SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.atualizar_valor_sessao_mesa() SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.verificar_loja_aberta(uuid) SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.buscar_ou_unificar_cliente(uuid, text, text) SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.criar_pedido_atomico(uuid, text, text, jsonb, jsonb, jsonb, boolean, text) SET search_path = pg_catalog, public, extensions, pg_temp;
DO $check$
BEGIN
  IF has_function_privilege('anon', 'public.buscar_ou_unificar_cliente(uuid,text,text)', 'EXECUTE')
      OR has_function_privilege('authenticated', 'public.buscar_ou_unificar_cliente(uuid,text,text)', 'EXECUTE')
      OR NOT has_function_privilege('service_role', 'public.buscar_ou_unificar_cliente(uuid,text,text)', 'EXECUTE')
      OR has_function_privilege('anon', 'public.debug_buscar(uuid,text)', 'EXECUTE')
      OR has_function_privilege('authenticated', 'public.debug_buscar(uuid,text)', 'EXECUTE')
      OR has_function_privilege('service_role', 'public.debug_buscar(uuid,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Unexpected RPC execution privileges';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public'
      AND tablename = 'movimentacoes_financeiras' AND policyname = 'movimentacoes_tenant_usuarios'
      AND roles = ARRAY['authenticated']::name[] AND qual LIKE '%has_active_tenant_role%'
      AND with_check LIKE '%has_active_tenant_role%'
  ) THEN
    RAISE EXCEPTION 'Unexpected financial policy';
  END IF;
END
$check$;
