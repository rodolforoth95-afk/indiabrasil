# Guia 3 — Painel do admin (ajustes)

Área interna da equipe India Brazil. Login pelo Supabase Auth; só entra quem está na tabela `public.admins`.

## Endereços
- **/admin** → cadastros de fornecedores, resumo de catálogo por IA, publicar no marketplace, Visitas.
- **/admin-orcamentos** → orçamentos (RFQs), cotações, chat e a jornada do pedido (mesmo login do /admin).
- Ambos ficam fora do Google (noindex) e usam só a *publishable key* do Supabase no front.

## Arquivos
- `admin.html`, `admin-orcamentos.html` — as páginas.
- `tools/catalogues.py` — ferramenta no Mac que lê catálogos e gera os resumos (usa a secret key do `.env`; nunca vai para o site).

## Fluxo: catálogo → marketplace
1. Fornecedor envia o catálogo no cadastro.
2. No **/admin**, abra o fornecedor e clique em **"Processar com IA"** (entra na fila `catalogue_jobs`).
3. No app do Claude no Mac: **Scheduled → "India Brazil – Processar catálogos com IA" → Run now**.
   A IA lê o catálogo inteiro, transcreve os produtos/variações, **categoriza lendo o nome de cada produto**
   (quando a categoria do catálogo é vaga), e recorta as fotos.
4. Volte ao /admin, confira o resumo e clique em **"Publicar no marketplace"** (função `publish_catalogue`).
- Nada roda sozinho; a IA só processa quando você clica em Run now (ou pede "processe a fila" numa conversa).

## Dashboard de Visitas (/admin → Visitas, `#/visitas`)
- **Números:** páginas abertas, **pessoas únicas por IP**, visitantes por aparelho, voltaram, abriram o cadastro, leads, cadastros, tempo médio.
- **Gráfico de visitas por dia** (páginas abertas + pessoas por IP), **funil do cadastro** e **donuts** (aparelho, origem).
- **Lista "Últimas visitas"** (quadro com rolagem); clique numa visita para ver o histórico completo daquele aparelho.
- Período: 24h / 7 / 30 dias (abre em 7). Dados vêm da tabela `site_visits` (+ IP/cidade pela função `api/v.js` da Vercel; IP apagado após 90 dias).
- No cadastro do fornecedor há o bloco **"Como chegou ao site"**.

## Orçamentos (/admin-orcamentos)
- A equipe cria RFQs, vê cotações e conversa no chat (tempo real, anexos, tradução automática).
- **Jornada do pedido** (até "pedido confirmado"): cotação aceita → proforma → aprovação. Depois, só o chat.

## Pontos de atenção
- **Regra do projeto:** antes de cada push, testar localmente e mostrar o que mudou.
- Nunca usar a secret/service_role key no front-end — só a publishable.
- Os arquivos SQL em `docs/*.sql` são o schema do banco (rodados no Supabase), não são servidos no site.
