SET LOCAL lock_timeout = '3s';
-- These functions are invoked by table triggers.
REVOKE EXECUTE ON FUNCTION
  public.equipe_avisar_pedido(),
  public.fn_pedido_pago_gerar_fluxo_caixa(),
  public.pedido_aceite_automatico(),
  public.proteger_catalogo_sabores(),
  public.unificar_cliente_antes_insert(),
  public.validar_configuracao_sabores()
  FROM PUBLIC, anon, authenticated;

-- Public URLs continue to serve menu images. Listing object metadata requires
-- the existing owner/manager policy scoped to the store's folder.
DROP POLICY "Imagens do cardapio sao publicas" ON storage.objects;
DO $check$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.prorettype = 'trigger'::regtype AND p.prosecdef
      AND (has_function_privilege('anon', p.oid, 'EXECUTE')
        OR has_function_privilege('authenticated', p.oid, 'EXECUTE'))
  ) THEN
    RAISE EXCEPTION 'Unexpected trigger-function execution privileges';
  END IF;
  IF (SELECT count(*) FROM storage.buckets
      WHERE public AND id IN ('produtos', 'cardapio-assets', 'complementos', 'logos')) <> 4
     OR NOT EXISTS (
       SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
         AND policyname = 'Membros gerenciam imagens do tenant'
     ) THEN
    RAISE EXCEPTION 'Menu assets or tenant management policy changed';
  END IF;
END
$check$;
