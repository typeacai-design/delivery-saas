SET LOCAL lock_timeout = '3s';
-- A phone number is contact information. Reuse an identity only when its
-- existing token matches in the same store. Keep the RPC signature for deployed clients.
CREATE OR REPLACE FUNCTION public.buscar_ou_unificar_cliente(
  p_tenant_id uuid,
  p_telefone text,
  p_novo_token_hash text DEFAULT NULL::text
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $function$
  SELECT c.id
  FROM public.clientes AS c
  WHERE c.tenant_id = p_tenant_id
    AND c.acesso_token_hash = NULLIF(p_novo_token_hash, '')
    AND c.ativo
  FOR UPDATE
$function$;
