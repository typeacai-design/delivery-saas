ALTER TABLE public.tickets
  ADD COLUMN area text,
  ADD COLUMN aba text,
  ADD COLUMN afetado text,
  ADD COLUMN imagens jsonb NOT NULL DEFAULT '[]',
  ADD COLUMN conversa jsonb NOT NULL DEFAULT '[]',
  DROP CONSTRAINT tickets_status_check,
  ADD CONSTRAINT tickets_status_check CHECK (status IN (
    'aberto', 'em_andamento', 'aguardando_lojista', 'em_avaliacao',
    'resolvido', 'fechado', 'cancelado'
  ));

REVOKE ALL ON public.tickets FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.tickets TO service_role;

CREATE FUNCTION public.atualizar_chamado(
  p_id uuid, p_tenant uuid, p_admin boolean, p_status text, p_mensagem text
) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  chamado public.tickets%ROWTYPE;
BEGIN
  SELECT * INTO chamado FROM public.tickets
  WHERE id = p_id AND (p_admin OR tenant_id = p_tenant)
  FOR UPDATE;

  IF NOT FOUND OR chamado.status IN ('fechado', 'cancelado') THEN
    RETURN false;
  END IF;

  IF p_admin THEN
    IF p_status IS NOT NULL AND p_status NOT IN (
      'aberto', 'em_andamento', 'aguardando_lojista', 'em_avaliacao', 'resolvido'
    ) THEN
      RETURN false;
    END IF;
  ELSIF p_status IS NOT NULL AND NOT (
    p_status = 'fechado'
    OR (p_status = 'cancelado' AND chamado.status <> 'resolvido')
  ) THEN
    RETURN false;
  END IF;

  UPDATE public.tickets
  SET status = coalesce(p_status, CASE
        WHEN NOT p_admin AND status IN ('aguardando_lojista', 'resolvido') THEN 'em_andamento'
        ELSE status END),
      updated_at = now(),
      conversa = CASE WHEN p_mensagem IS NULL THEN conversa ELSE conversa || jsonb_build_array(
        jsonb_build_object('admin', p_admin, 'texto', p_mensagem, 'data', now())
      ) END
  WHERE id = chamado.id;

  IF p_admin AND (p_mensagem IS NOT NULL OR p_status = 'resolvido') THEN
    INSERT INTO public.notificacoes (tenant_id, titulo, mensagem, link_url)
    VALUES (
      chamado.tenant_id,
      CASE WHEN p_status = 'resolvido' THEN 'Chamado resolvido' ELSE 'Nova resposta do suporte' END,
      coalesce(nullif(left(btrim(chamado.assunto), 2000), ''), 'Abra o chamado para acompanhar.'),
      '/suporte?chamado=' || chamado.id
    );
  END IF;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.atualizar_chamado(uuid, uuid, boolean, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.atualizar_chamado(uuid, uuid, boolean, text, text) TO service_role;
