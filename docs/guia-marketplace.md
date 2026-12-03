# Guia 2 — Marketplace (indiabrasil.com.br)

Vitrine pública B2B para **compradores brasileiros** (em português). É o domínio com **S**:
`indiabrasil.com.br`, que abre direto o marketplace.

## Endereços
- **indiabrasil.com.br** (com S) → redireciona para **/marketplace**.
- **/marketplace** → início da vitrine.
- **/marketplace/busca?grp=... / ?cat=... / ?q=...** → busca com filtros.
- **/marketplace/produto/<id>/<nome>** → página do produto.
- **/marketplace/fornecedor/<id>** → vitrine de um fornecedor (o comprador vê "Fornecedor IB-XXXX", nunca o nome real).

## Arquivo
- `marketplace.html` — tudo do marketplace (um aplicativo de página única, base `/marketplace`).

## Categorias (como estão organizadas)
- Cada produto tem uma **categoria** (vem do catálogo, via IA — ver Guia 3).
- A vitrine agrupa as categorias em **categorias-mãe** (ex.: vários chás → "Chás e infusões").
  Isso é feito no `marketplace.html`, na lista `PARENTS` e na função `catParent()` (os nomes são
  comparados **sem acento** porque o `\b` do JavaScript não funciona com letras acentuadas).
- `cleanCat()` limpa o nome da subcategoria para exibir (tira prefixos "A."/"B." e prefere o português).
- Na busca, ao abrir uma categoria-mãe, a lista lateral abre as **subcategorias** para refinar.
- **Para criar/ajustar uma categoria-mãe:** edite `PARENTS` em `marketplace.html` (rótulo + palavras-chave em ASCII).

## Imagens do produto (regra importante)
Função `imgFor()` em `marketplace.html`:
1. **Tem foto no catálogo** → mostra a foto.
2. **Sem foto própria** → usa **outra foto do mesmo fornecedor** (algo do catálogo dele).
3. **Fornecedor sem nenhuma foto** → mostra um **cartão só da categoria** (ícone + nome).
- Quando não é a foto própria, aparece o selo **"Ilustrativa"** no card e um aviso na página
  ("peça a foto real na cotação"). Não usamos fotos de banco que pareçam o produto.

## Card do produto (listagem)
- Mostra nome, preço (ou "sob consulta"), pedido mínimo e a linha **"Atua desde \<ano\> · certificações"**
  (cidade/país saíram do card; os dados completos ficam na página do produto).

## Jornada do comprador
Buscar → produto → **cotação rápida** (quantidade + detalhes) ou **lista de cotação** →
`/comprador` (conta + envio) → conversa B2B no chat. Não há pagamento na plataforma.

## Pontos de atenção
- Endereços profundos (ex.: /marketplace/busca) só funcionam na Vercel (regra `rewrites` do `vercel.json`);
  no servidor local eles dão 404 — teste navegando por cliques.
- Publicar produtos: é no /admin (Guia 3). Depois, gerar sitemap: `python3 tools/catalogues.py sitemap`.
- A mesma sessão do comprador (`ib-buyer-auth`) é lida pelo marketplace para mostrar "Olá, …" no topo.
