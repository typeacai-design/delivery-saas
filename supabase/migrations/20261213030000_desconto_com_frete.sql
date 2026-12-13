-- Substituição atômica, sem reescrever pedidos antigos.
ALTER TABLE public.pedidos
  DROP CONSTRAINT pedidos_desconto_coerente,
  ADD CONSTRAINT pedidos_desconto_coerente CHECK (
    valor_desconto IS NULL OR valor_subtotal IS NULL OR
    valor_desconto <= valor_subtotal + greatest(0, coalesce(taxa_entrega, taxa_bairro, 0))
  ) NOT VALID;
ALTER TABLE public.pedidos VALIDATE CONSTRAINT pedidos_desconto_coerente;
