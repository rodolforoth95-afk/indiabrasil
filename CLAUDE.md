# India Brazil – indiabrasil.com.br

Marketplace B2B (modelo concierge): fornecedores indianos se cadastram e recebem
pedidos de orçamento (RFQs) de compradores brasileiros.

## Estrutura
- index.html – landing page para fornecedores indianos (em inglês)
- register.html – cadastro em 4 etapas, grava no Supabase via rpc `register_supplier` (tabela `suppliers`, bucket `catalogues`).
  Fornecedor que se cadastra nasce `verified=true`. Se já existir um fornecedor NÃO verificado com o mesmo e-mail
  (criado pela equipe por e-mail), o cadastro se junta a ele – mantém o mesmo IB-XXXX e os produtos já publicados – e vira verificado.
- admin.html – área do administrador (/admin): login Supabase Auth, só para quem está em `public.admins`.
  Abas no topo: Cadastros (fornecedores), Visitas (landing/register, tabela site_visits), Marketplace
  (#/marketplace, atividade dos compradores: acessos, buscas, produtos, cotações, pedidos, conversas, IP,
  país e cidade – lê marketplace_events + rfqs origin='marketplace' + rfq_messages + buyers, tudo no cliente) e Orçamentos.
  Em Cadastros, "＋ Adicionar por e-mail" (rpc `create_email_supplier`) cria um fornecedor só com e-mail + catálogo
  (PDF/Excel/PPT/imagem, ou o próprio e-mail salvo como `.eml` – a IA lê o corpo e os anexos): vira um
  cadastro real com IB-XXXX próprio, NÃO verificado (`source='email'`, selo laranja "Não verificado"), que a equipe processa
  com IA e publica como qualquer outro. Vira verificado quando o fornecedor se cadastra sozinho com o mesmo e-mail (docs/email-suppliers.sql).
  A lista de Cadastros tem uma coluna "Origem" (🌐 Site = register.html · 💬 WhatsApp = via /api/supplier, carimbado user_agent='whatsapp-agent'/utm_source='whatsapp' · ✉️ E-mail = source='email'),
  com filtro por origem e a contagem por origem no topo. Deduzido no cliente de `source`/`utm_source`/`utm_medium`/`user_agent` (sem SQL novo).
- portal.html – "Supplier Centre" do fornecedor (/portal, em inglês), no mesmo padrão da conta do comprador:
  menu lateral, painel com números, enquiries (RFQs) com espaço de cotação e chat, mensagens, desempenho na vitrine
  (impressões, visualizações, funil, origem), produtos com qualidade do anúncio, catálogos, empresa e segurança.
  Sem autenticador de dois fatores (removido; no banco has_2fa() sempre devolve true). Números: rpc supplier_dashboard / supplier_inbox
- docs/supplier-analytics.sql – rastreamento do marketplace por fornecedor (`marketplace_events.supplier_id` por trigger,
  `product_ids` para impressões, origem/UTM/aparelho) e funções `supplier_dashboard(p_supplier,p_days)` e `supplier_inbox()`.
  Base para o impulsionamento pago no futuro (o portal já mostra o cartão "Boost your products – coming soon")
- api/m.js + docs/marketplace-tracking.sql – os eventos do marketplace (marketplace.html e comprador.html) vão para a
  função da Vercel `api/m.js` (igual ao `api/v.js` das visitas), que acrescenta IP, país, estado e cidade pelos cabeçalhos
  `x-vercel-ip-*`; o navegador nunca escolhe o IP. `marketplace-tracking.sql` cria as colunas ip/country/region/city e apaga
  o IP após 90 dias (pg_cron). Aparece na aba Marketplace do /admin (KPI de IPs únicos, quebras País/Cidade, IP e Local na lista)
- assets/js/visit.js – rastreia a landing e o /register na tabela `site_visits` (docs/site-visits.sql + docs/site-tracking.sql):
  eventos view, click, register_step, lead, signup (label = IB-XXXX), engaged (tempo/rolagem); `visitor` fica no localStorage.
  Envia para api/v.js (função da Vercel), que acrescenta IP, país, estado e cidade (cabeçalhos x-vercel-ip-*); IP apagado
  após 90 dias (pg_cron). /admin: "Visitas" (#/visitas), histórico do aparelho (#/visitante/<id>) e "Como chegou ao site" no cadastro.
  Dashboard de visitas: KPIs (inclui pessoas únicas por IP), gráfico de visitas por dia (páginas + pessoas/IP), funil visual do cadastro e donuts (aparelho, origem)
- privacy.html – política de privacidade (/privacy, LGPD + DPDP); controlador Fpj Estacionamentos Ltda (nome fantasia Holding FPJ), CNPJ 22.451.134/0001-61
- admin-orcamentos.html – time cria RFQs, vê cotações e conversa no chat (/admin-orcamentos, mesmo login do /admin)
- assets/js/taxonomy.js – estrutura de categorias da vitrine: 11+ categorias-mãe (Medicamentos, Químicos industriais, Chás…)
  e subcategorias padronizadas; a categoria do catálogo (`products.category`) é traduzida por regras; em Medicamentos a
  subcategoria é a forma (`generic_image`). Menu, página de categorias, filtros (?grp=&sub=) e caminho do produto usam ela.
- marketplace.html – vitrine pública B2B (/marketplace, português; endereços reais /marketplace/produto/<id>/<nome>, ver rewrite no vercel.json): busca, categorias, produto com cotação rápida, lista de cotação, vitrine do fornecedor
  (o comprador vê "Fornecedor IB-XXXX", nunca nome/contato: o meio de campo é da India Brasil)
  Imagem do produto (`imgFor`): com foto no catálogo, mostra a foto; sem foto, uma imagem GENÉRICA do tipo de produto
  (cápsula, xarope, tubo de PVC…) da biblioteca `assets/generic/` – nunca a foto de outro produto. Sem foto própria = selo
  "Ilustrativa" no card e aviso na página ("imagem genérica do tipo de produto – peça a foto real na cotação").
- assets/js/generic-images.js + assets/generic/ – biblioteca de imagens genéricas (usada no marketplace e no /admin):
  cada tipo tem `<tipo>.svg` (ilustração, gerada no mesmo estilo) e alguns `<tipo>.jpg` (foto de banco CC0/domínio público,
  usada no lugar da ilustração; fontes em docs/generic-images.md). O tipo vem de `products.generic_image` (IA ou troca no
  /admin, função `set_generic_image`) ou, sem ele, das regras do arquivo (nome em português → nome → categoria → termos).
  A lista pode crescer: novo tipo = entrada no arquivo + `<tipo>.svg`/`.jpg`. SQL: docs/generic-images.sql
- comprador.html – "Minha conta" do comprador (/comprador): criar conta (nome, empresa, WhatsApp, e-mail, senha) → confirmar e-mail
  → completar empresa → painel (novidades, pedidos por situação, mensagens, sob medida, lista, dados, login e segurança).
  Cada pedido tem um espaço com linha do tempo, chat, cotações (aceitar e negociar / pedir ajuste) e próximo passo.
  O marketplace lê a mesma sessão (storageKey ib-buyer-auth) para mostrar "Olá, …" no topo.
- docs/buyer-account.sql – `rfq_reads` (lido/não lido), `buyer_inbox()`, `buyer_set_rfq_status()`, `buyers.job_title`
- docs/marketplace-benchmark.md – referências B2B (Alibaba, IndiaMART…), o que adotamos e próximas fases
- sitemap.xml / robots.txt – gerar de novo com `python3 tools/catalogues.py sitemap` sempre que publicar produtos
- assets/js/rfq-chat.js – conversa B2B compartilhada (portal, comprador, admin-orcamentos): tempo real, anexos e fotos
  (botão 📷, colar, arrastar), idioma escolhido por pessoa e tradução automática (MyMemory, grátis, cache no navegador)
- docs/chat-languages.sql – coluna `rfq_messages.lang` (idioma em que cada mensagem foi escrita)
- assets/js/order-flow.js – jornada do pedido até o pedido confirmado, compartilhada (comprador, portal, admin-orcamentos):
  cotação aceita → fornecedor envia proforma (PDF obrigatório) → comprador aprova (= pedido confirmado) ou pede ajuste.
  Depois da confirmação fica só o chat (pagamento, produção e embarque combinados na conversa). Cancelar e "relatar um
  problema" só antes da confirmação; a equipe age em nome de quem está na vez e muda a etapa.
- docs/order-journey.sql – `rfqs.order_stage/order_issue/order_data`, tabela `rfq_order_events` e função `order_action()`
  (confere quem está na vez e grava o aviso no chat)
- tools/catalogues.py – baixa catálogos e salva resumos (usa SUPABASE_SECRET_KEY do .env, nunca vai para o site)
- assets/logo – logos SVG (globo laranja/verde com seta, texto branco)
- docs/supabase-setup.sql – schema do banco (não é servido no site)
- docs/admin-setup.sql – admins, regras de acesso do /admin e tabela `catalogue_summaries`
- docs/marketplace-setup.sql – `products`, vitrine `marketplace_suppliers`, `publish_catalogue()`, compradores com conta, anexos (`rfq-files`)
- docs/email-suppliers.sql – fornecedor "não verificado" cadastrado por e-mail: colunas `suppliers.verified`/`source`, iec/contact_name/mobile
  opcionais, `marketplace_suppliers.verified` passa a usar `verified` real (fornecedor por e-mail publicado NÃO mostra selo "Verificado"),
  funções `create_email_supplier` (admin cria o stub) e `register_supplier` (cadastro do site, junta no stub de mesmo e-mail e verifica),
  policy de storage para o admin subir catálogo e o bucket `catalogues` passa a aceitar `message/rfc822` (.eml).
  O dono roda no Supabase ANTES do deploy (o register.html passa a chamar register_supplier)
- docs/merge-suppliers.sql – um fornecedor por empresa, pelo IEC (o dono roda no Supabase ANTES do deploy). `register_supplier`: mesmo IEC + mesmo
  e-mail de um verificado entra no cadastro mais antigo (mesmo IB-XXXX, só preenche vazios, soma catálogos, grava `resubmitted_at` → selo "Novo envio" no /admin).
  Mesmo IEC com outro e-mail, ou só o e-mail igual: cria separado e o /admin marca "Repetido?" (filtro "Possíveis repetidos"); a equipe confirma em
  "Comparar e juntar", marcando os produtos que entram (função `merge_suppliers(p_keep,p_dup,p_add)`). O IEC é público, por isso não junta sozinho com e-mail diferente.
  O repetido fica arquivado (`merged_into`, status rejected; não publica mais), histórico em `supplier_merges`; `my_supplier_ids()` leva o login dele ao principal.
  Depois de juntar, clicar em "Atualizar vitrine". Consultas novas à tabela `suppliers` devem ignorar ou seguir `merged_into`. `register_supplier` e `my_supplier_ids` valem as deste arquivo
  (não rodar de novo email-suppliers.sql nem portal-setup.sql depois dele).
- docs/supplier-notes.sql – notas internas da equipe em `supplier_notes` (só admins). O fornecedor lê a própria linha de `suppliers` no portal, então
  nada interno pode ficar nela: o que for gravado em `suppliers.internal_notes` vai para a tabela por trigger e a coluna fica sempre vazia (check).
  `my_supplier_refs()`: o fornecedor baixa também os catálogos do cadastro juntado ao dele.
- docs/portal-setup.sql – portal: `my_supplier_ids()`, `has_2fa()`, tabelas `buyers`, `rfqs`, `rfq_quotes`, `rfq_messages`
- api/supplier.js + docs/api-fornecedores.md – API HTTP para um agente externo (ex.: agente de WhatsApp) cadastrar e
  consultar fornecedores. `POST /api/supplier` cria o cadastro reusando a RPC `register_supplier` (gera IB-XXXX, junta
  no stub de e-mail e verifica); `GET /api/supplier?id=IB-XXXX | ?phone=+91... | ?email=...` valida e devolve dados,
  nº de produtos (publicados/total), catálogos e se já tem resumo. Usa a service_role SÓ no servidor (env da Vercel),
  nunca no site. Protegida por `SUPPLIER_API_KEY` (header `Authorization: Bearer`) e, opcional, `SUPPLIER_API_ALLOWED_IPS`;
  precisa de `SUPABASE_SECRET_KEY` nas variáveis da Vercel (falha fechada com 503 se faltar). Doc completa em docs/api-fornecedores.md
- api/catalogue.js – `POST /api/catalogue`: o agente envia o ARQUIVO do catálogo (PDF/Excel/PPT/imagem/.eml) de um
  fornecedor já cadastrado (IB-XXXX). Sobe para o bucket `catalogues` e anexa o caminho em `suppliers.catalogue_files`
  (mesmo fluxo da equipe). Modo A: arquivo em base64 (até ~4 MB, limite de corpo da Vercel); Modo B: devolve uma
  `upload_url` assinada de uso único para o agente dar PUT direto no Supabase (até 25 MB). Mesma proteção da /api/supplier
  (chave + IP); reusa as variáveis já configuradas. Não precisa rodar SQL (usa o bucket e as colunas que já existem)
- api/notify-suppliers.js + docs/api-email-fornecedores.md – `POST /api/notify-suppliers`: envia e-mail de prospecção
  aos fornecedores publicados via Resend. Destinatários e produto vêm do banco (fornecedores `status='published'` com
  e-mail + o produto da cotação `rfqs origin='team'/status='open'` de cada um). Modos `dry_run` (padrão, só lista), `test`
  (1 amostra para `test_to`) e `send` (envio real, batch do Resend). Protegido por `NOTIFY_API_KEY` (Bearer); falha fechada
  (503) sem `SUPABASE_SECRET_KEY`/`RESEND_API_KEY`/`NOTIFY_API_KEY`/`NOTIFY_FROM`. Chaves só nas variáveis da Vercel, nunca no site
- vercel.json – configuração da hospedagem (cleanUrls: /register)

## Regras
- Site estático hospedado na Vercel; deploy automático a cada push na branch main.
- Usar apenas a publishable key do Supabase no front-end. NUNCA a secret/service_role.
- Textos do site em inglês indiano formal (catalogue, enquiry, ₹ crore). Explicações ao dono em português, simples.
- Fonte: IBM Plex Sans. Cores: navy #0F1A3D, verde #0B7A55 / #00C853, laranja #FF9100.
- Antes de cada push, testar localmente e mostrar o que mudou.

## Resumo de catálogos ("resuma o catálogo IB-XXXX")
1. `python3 tools/catalogues.py pending` lista quem tem catálogo sem resumo.
2. `python3 tools/catalogues.py download IB-XXXX` baixa para `catalogues/IB-XXXX/` (pasta fora do git).
   Planilhas (.xlsx) e apresentações (.pptx) ganham um `.txt` ao lado; imagens: ler direto.
   E-mails (.eml, anexados no /admin em "Adicionar por e-mail"): o `download` grava o corpo em `<arquivo>.eml.txt`
   (cabeçalhos + texto; HTML é limpo) e extrai os anexos como `<arquivo>.eml__<anexo>` na mesma pasta, que seguem
   o fluxo normal (PDF → render, imagem → ler, planilha/apresentação → .txt). Ler o corpo + os anexos.
   PDFs: `python3 tools/catalogues.py render IB-XXXX` gera `pages-<arquivo>/pNNN.jpg` + `text.txt`
   (o Read de PDF não funciona neste Mac, falta poppler). Ler o text.txt inteiro e as páginas em JPG
   onde há informação visual (cores, tabelas de medidas, preços em imagem).
   Se houver `catalogue_link`, o `download` já baixa sozinho de links públicos de arquivo do Google Drive,
   Dropbox ou link direto (salva na mesma pasta como `N-<arquivo>`, e render/images/texto pegam ele igual aos outros).
   Links de PASTA (Drive/Dropbox folder) não dá para baixar sozinho: abrir à mão; se nada vier, anotar em `missing_info`.
2b. Site do fornecedor – SÓ quando o dono pede: no /admin, opção "Ler também o site do fornecedor" ao lado de
   "Processar com IA" (grava `catalogue_jobs.use_site`; `queue` mostra a linha como "IB-XXXX site") ou pedido numa conversa.
   Aí rodar `python3 tools/catalogues.py site IB-XXXX`. Lê até 40 páginas
   do mesmo domínio e grava `catalogues/IB-XXXX/site/` (`index.txt`, `pNN.txt` com `[IMG site/img/arquivo]` onde cada
   foto aparece, e `img/`); PDFs/planilhas linkados vão para a pasta como `N-<arquivo>` (rodar render de novo).
   Produtos do site: `source` "site – <página>" e foto em `image_file` "site/img/<arquivo>" (conferir que é a foto
   daquele produto; ignorar logos, ícones e banners). O site complementa o que veio no cadastro, não substitui.
3. Ler TODO o catálogo e escrever o JSON abaixo num arquivo temporário (no scratchpad, não no projeto).
4. `python3 tools/catalogues.py save IB-XXXX arquivo.json` grava em `catalogue_summaries`; aparece em /admin.
5. Fotos para o marketplace: `python3 tools/catalogues.py images IB-XXXX` renderiza a página de cada produto
   (campo source "p. N") em alta resolução, recorta por `image_crop` [x, y, largura, altura] em frações da página
   (no produto ou no resumo inteiro – conferir num JPG onde fica a foto) e grava `products[].image`.
   Foto que é arquivo de imagem (enviada no cadastro ou baixada do site): `image_file` com o caminho dentro de
   `catalogues/IB-XXXX/` (ex.: "1-foto.jpg", "site/img/x.jpg"), com `image_crop` opcional (frações da foto);
   reduz para no máximo 1600 px. O recorte entra no nome do arquivo, então produtos da mesma página/foto não se misturam.
6. No /admin, botão "Publicar no marketplace" (função `publish_catalogue`) copia o resumo para `products`.

Botão "Processar com IA" do /admin: grava um pedido em `catalogue_jobs` (status queued). Nada roda sozinho:
o dono clica em Run now na tarefa "processar-catalogos-ia" (app Claude no Mac, sem agendamento) ou pede
"processe a fila" numa conversa. Ela roda `python3 tools/catalogues.py queue`,
marca `job IB-XXXX processing`, faz os passos 2–5, com o site só nas linhas "site" (resumo + fotos: `save` → `job processing` → `images` → `job done`)
e, se falhar, `job IB-XXXX error "motivo"`. Depois o dono confere no /admin e clica em "Publicar no marketplace".

Formato (textos em português; nomes de produto, SKUs e atributos como no catálogo; não inventar dados,
o que não estiver no catálogo fica null e vai para `missing_info`):
TRADUZA PRIMEIRO. Os catálogos vêm em vários idiomas (inglês, hindi, etc.). Antes de categorizar, ENTENDA e traduza
o nome de cada produto para português. Só depois defina a categoria. O comprador brasileiro só pesquisa em português.
- `name`: deixe como está no catálogo (idioma original — serve para o fornecedor e para bater com o SKU).
- `name_pt`: o nome traduzido para português, claro e vendável (ex.: "Moxifloxacin Eye Drops" → "Colírio de Moxifloxacino").
  É o nome que o comprador vê na vitrine. Se o nome já for em português, repita igual.
- `search_terms`: uma frase em português (palavras separadas por espaço) com SINÔNIMOS e termos que o brasileiro
  digitaria para achar o produto — incluindo o termo em português da área, não só o nome. Ex. para um colírio:
  "oftalmológico colírio olhos visão ocular medicamento remédio" (assim quem busca "oftalmológico" acha). Pense em
  como o comprador procura, não em como o catálogo escreve.
- `generic_image`: o tipo de imagem genérica que representa o produto, para quando ele não tiver foto (preencha em TODOS,
  mesmo com foto). Use um dos tipos de assets/js/generic-images.js (pela forma/objeto, não pela doença):
  injetavel, colirio, spray_nasal, conta_gotas, xarope, pomada, capsula, comprimido, sache, fitoterapico, suplemento_po, embalagem_plastica, caixa, granulos_plasticos, corante, reagente, cristais, liquido_quimico, po_quimico, frasco_agricola, fertilizante_saco, cha_saquinho, cha_folhas, especiaria_moida, especiaria_inteira, sementes, graos, oleo_comestivel, mel, oleo_essencial, sabonete, maquiagem, creme_pote, frasco_cosmetico, fio_cone, roupa, tecido_rolo, couro, calcado, conexao_pvc, tubo_pvc, chapa_plastica, tela_plastica, vaso, mangueira, componente_eletronico, cabo_eletrico, maquina, peca_metal, generico.
  Ex.: "Cefixime 200mg Tablets" → comprimido; "Multiplex Liquid-N" (líquido) → frasco_agricola; "PP Sheet" → chapa_plastica.
  Se nenhum servir, use "generico" e diga em notes qual tipo faltou (a lista pode crescer).
Categorias (`category` de cada produto e a lista `categories`): use os nomes da LISTA FIXA do marketplace
(assets/js/taxonomy.js), em português, sem prefixos tipo "A."/"B.", sem inglês e sem parênteses com tradução.
LEIA (e traduza) O NOME DE CADA PRODUTO e escolha pelo que o produto É, não pela seção do catálogo.
- Medicamentos: a categoria é a FORMA – Comprimidos, Cápsulas, Injetáveis, Xaropes e suspensões, Colírios e oftálmicos,
  Gotas orais e otológicas, Sprays e gotas nasais, Pomadas e cremes, Fitoterápicos e ayurvédicos (a classe – antibiótico,
  cardiovascular… – vai em `search_terms`/`specs`, não na categoria).
- Suplementos e nutracêuticos: "Saúde metabólica", "Saúde imunológica", "Saúde digestiva"…, "Proteínas vegetais", "Suplementos esportivos".
- Chás e infusões: Chás de frutas e gelados, Chás aromatizados, Chai, Infusões de ervas, Chás especiais, Chás japoneses e chineses, Chás indianos clássicos.
- Alimentos e especiarias: Especiarias inteiras, Especiarias moídas (ou outro tipo de alimento claro: "Grãos e cereais", "Óleos comestíveis"…).
- Químicos industriais: Sais (sulfatos, cloretos, fosfatos, citratos), Ácidos, álcalis e conservantes, Reagentes de laboratório, Outros químicos.
- Corantes e pigmentos: Corantes têxteis, Corantes alimentícios e oleorresinas, Pigmentos, Corantes especiais.
- Plásticos e borracha: Masterbatch, Tubos e conexões, Chapas plásticas, Telas plásticas.
- Agro: Fertilizantes e micronutrientes, Defensivos e adjuvantes.  - Embalagens: Embalagens (para chá, alimentos…).
- Cosméticos e higiene: Cuidados com a pele, Cuidados com os cabelos, Banho e corpo, Higiene bucal…  - Casa e jardim: Vasos e jardinagem…
Se o produto não couber em nenhuma, use um nome curto e claro em português e diga em `notes` que a lista precisa crescer
(ex.: "Têxtil e vestuário", "Máquinas e equipamentos" já existem como categorias-mãe sem subcategorias fixas).
```json
{
  "generated_by": "Claude <modelo>", "source_files": ["1-catalogue.pdf"],
  "overview": "2-3 frases sobre a empresa e a linha de produtos",
  "currency": "USD | INR | null", "categories": ["..."],
  "totals": {"products": 0, "variants": 0, "with_price": 0},
  "terms": {"moq": null, "payment": null, "incoterms": null, "lead_time": null, "packaging": null, "samples": null},
  "certifications": ["..."],
  "products": [{
    "name": "...", "name_pt": "nome traduzido p/ português", "category": "...",
    "search_terms": "sinônimos e termos em português que o comprador digitaria", "description": "...",
    "price_min": 0.0, "price_max": 0.0, "price_unit": "kg | pc | m ...",
    "moq": null, "hs_code": null, "packaging": null, "certifications": [], "source": "p. 4", "generic_image": "comprimido",
    "source_file": "só se houver mais de um PDF", "image": "preenchido pelo comando images",
    "specs": {"Material": "..."},
    "variants": [{"name": "...", "attributes": {"Size": "...", "Color": "..."}, "sku": null, "price": null, "unit": null}]
  }],
  "missing_info": ["o que falta para publicar no marketplace"],
  "notes": null
}
```
