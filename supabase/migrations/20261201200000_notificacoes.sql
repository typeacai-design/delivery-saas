-- Notificacoes do sino do painel do lojista.
-- Aviso com tenant_id NULL vale para todas as lojas (inclusive as novas).
-- Aviso com tenant_id preenchido vale so para aquela loja.
-- Quem publica e o admin (painel-admin), via API com service_role.
-- Lojista so le (RLS) e marca como lido por usuario.

CREATE TABLE IF NOT EXISTS public.notificacoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL DEFAULT 'aviso' CHECK (tipo IN ('aviso', 'novidade', 'promocao', 'correcao')),
  titulo TEXT NOT NULL CHECK (length(btrim(titulo)) BETWEEN 1 AND 120),
  mensagem TEXT NOT NULL CHECK (length(btrim(mensagem)) BETWEEN 1 AND 2000),
  link_url TEXT,
  expira_em TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notificacoes_tenant_created ON public.notificacoes (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notificacoes_created ON public.notificacoes (created_at DESC);

CREATE TABLE IF NOT EXISTS public.notificacoes_lidas (
  notificacao_id UUID NOT NULL REFERENCES public.notificacoes(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  lida_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (notificacao_id, user_id)
);

ALTER TABLE public.notificacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notificacoes_lidas ENABLE ROW LEVEL SECURITY;

-- Leitura: aviso geral (tenant_id NULL) para quem e gestor de alguma loja ativa,
-- ou aviso da propria loja (mesmo padrao do tickets: owner/manager).
DROP POLICY IF EXISTS "Gestores leem notificacoes" ON public.notificacoes;
CREATE POLICY "Gestores leem notificacoes" ON public.notificacoes
  FOR SELECT TO authenticated
  USING (
    (expira_em IS NULL OR expira_em > NOW())
    AND (
      (tenant_id IS NULL AND EXISTS (
        SELECT 1 FROM public.usuarios_loja ul
        JOIN public.tenants t ON t.id = ul.tenant_id AND t.status = 'active'
        WHERE ul.user_id = auth.uid() AND ul.ativo = true AND ul.role IN ('owner', 'manager')
      ))
      OR (tenant_id IS NOT NULL
        AND public.has_active_tenant_role(tenant_id, ARRAY['owner', 'manager'])
        AND EXISTS (SELECT 1 FROM public.tenants t WHERE t.id = notificacoes.tenant_id AND t.status = 'active'))
    )
  );
-- Sem policy de INSERT/UPDATE/DELETE em notificacoes: so service_role (API do admin) escreve.

DROP POLICY IF EXISTS "Usuario le suas leituras" ON public.notificacoes_lidas;
CREATE POLICY "Usuario le suas leituras" ON public.notificacoes_lidas
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Usuario marca como lida" ON public.notificacoes_lidas;
CREATE POLICY "Usuario marca como lida" ON public.notificacoes_lidas
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (SELECT 1 FROM public.notificacoes n WHERE n.id = notificacao_id)
  );

REVOKE ALL ON public.notificacoes, public.notificacoes_lidas FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.notificacoes TO authenticated;
GRANT SELECT, INSERT ON public.notificacoes_lidas TO authenticated;
GRANT ALL ON public.notificacoes, public.notificacoes_lidas TO service_role;

COMMENT ON TABLE public.notificacoes IS 'Avisos do admin para o sino do lojista (tenant_id NULL = todas as lojas)';

CREATE OR REPLACE FUNCTION public.marcar_notificacoes_lidas(p_tenant_id uuid, p_ids uuid[])
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
  INSERT INTO public.notificacoes_lidas (notificacao_id, user_id)
  SELECT n.id, auth.uid()
  FROM public.notificacoes n
  WHERE public.has_active_tenant_role(p_tenant_id, ARRAY['owner', 'manager'])
    AND EXISTS (SELECT 1 FROM public.tenants t WHERE t.id = p_tenant_id AND t.status = 'active')
    AND (n.tenant_id IS NULL OR n.tenant_id = p_tenant_id)
    AND (p_ids IS NULL OR n.id = ANY (p_ids))
  ON CONFLICT (notificacao_id, user_id) DO NOTHING;
$function$;

REVOKE EXECUTE ON FUNCTION public.marcar_notificacoes_lidas(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marcar_notificacoes_lidas(uuid, uuid[]) TO authenticated;
