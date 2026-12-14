<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Local infrastructure access

For authorized Supabase/Vercel operations, read [docs/ACESSO_API_LOCAL.md](docs/ACESSO_API_LOCAL.md). Supabase credentials are DPAPI protected under the main repository .credentials directory, ignored by Git and Vercel; use the loader instead of printing or copying secrets.

## Project progress

Before continuing work, read [PROGRESSO_WE_DELIVERY.md](PROGRESSO_WE_DELIVERY.md) for deployed behavior, validation evidence, active checkout, operational limits, and pending GitHub authorization. The user prohibited personal browser access; use authorized APIs and commands. Saving local progress does not authorize a GitHub push.

## WeDelivery · web mobile e Android (14/12/2026)

Toda mudança do painel do lojista deve ser implementada e validada na mesma entrega para o navegador móvel e o Android. Usar o APK aprovado como referência visual, incluindo medidas, cores, tipografia, navegação e estados de cada tela. Manter o desktop e as funções novas da web. Esta decisão substitui a orientação visual de novembro.

Registrar os dois commits, versão e assinatura esperadas, conferir contratos de API, permissões por loja e comparar capturas na mesma largura. Validar o upgrade sobre a versão instalada e publicar as duas versões de forma coordenada. Não declarar paridade sem validação. Se faltar o fonte atual ou assinatura, preservar a versão publicada e registrar o bloqueio.
