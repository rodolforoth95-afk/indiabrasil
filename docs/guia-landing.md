# Guia 1 — Landing do fornecedor (indiabrazil.com.br)

Página de entrada para **fornecedores indianos**. É o domínio com **Z**: `indiabrazil.com.br`.
Objetivo: o fabricante indiano entende a proposta, vê a demanda do Brasil e se cadastra.

## Endereços
- **indiabrazil.com.br** (com Z) → abre esta página (`index.html`).
- **indiabrazil.com.br/register** → formulário de cadastro.
- **indiabrazil.com.br/portal** → área de quem já é fornecedor (login).
- Obs.: o domínio com **S** (`indiabrasil.com.br`) vai para o marketplace — ver Guia 2.

## Arquivos
- `index.html` — a página em si (textos em inglês indiano formal).
- `assets/js/home-i18n.js` — traduções (inglês, हिन्दी, português, español). O texto é trocado
  automaticamente pelo seletor de idioma no topo. Para adicionar/alterar uma frase traduzida,
  edite o dicionário desse arquivo (a chave é o texto em inglês).
- `register.html` — cadastro do fornecedor em 4 etapas (grava na tabela `suppliers` e no bucket `catalogues`).

## O que tem na página
- **Topo:** logo, menu (Market, Quotation requests, How it works, FAQ), botão **"Supplier login"**
  (traduzido; leva ao `/portal`) e o seletor de idioma. No celular, o botão de login continua visível.
- **Abertura (hero):** proposta + formulário rápido "veja a demanda do seu produto" (começa o cadastro).
- **Oferta:** 6 meses grátis, sem taxa de adesão, sem cartão, sem comissão.
- **Como funciona, números do mercado, perguntas frequentes.**

## Como mexer (tarefas comuns)
- **Mudar um texto:** edite em `index.html`. Se quiser que ele apareça traduzido, adicione a
  frase (em inglês) e as traduções em `assets/js/home-i18n.js`.
- **Mudar a oferta (ex.: meses grátis):** procure "6 months free" no `index.html` e no i18n.
- **Trocar o link do login:** o botão "Supplier login" aponta para `/portal` (classe `btn-login`).
- **Cores e fonte:** seguem a identidade visual (Guia 4).

## Pontos de atenção
- Antes de publicar, testar localmente (ver Guia 3 / regra do CLAUDE.md) e dar um refresh forte
  (Ctrl+Shift+R) por causa do cache do navegador.
- A página é estática na Vercel; cada push na branch `main` publica automaticamente.
- SEO: `/portal`, `/comprador`, `/admin` e `/admin-orcamentos` ficam fora do Google (noindex).
