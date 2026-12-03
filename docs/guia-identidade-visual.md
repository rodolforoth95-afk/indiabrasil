# Guia 4 — Imagens, logo e identidade visual

Padrão visual do India Brazil: como usar o logo, as cores, a fonte e as imagens dos produtos.

## Logo
Arquivos em `assets/logo/` (SVG, vetor — qualidade infinita):
- `india-brazil-icon.svg` — só o ícone (globo laranja→verde com a seta branca).
- `india-brazil-logo-navy-text.svg` — logo completa com texto azul-marinho (para fundo claro).
- `india-brazil-logo-white.svg` — logo completa com texto branco (para fundo escuro).

Conceito: globo que vai do **laranja (Índia)** ao **verde (Brasil)**, com uma seta branca subindo
(a ponte de comércio e o crescimento). Ao lado, "INDIA BRAZIL" e o lema "INDIAN SUPPLIERS. BRAZILIAN BUYERS."

Para enviar o logo a terceiros/IA (ex.: ChatGPT), use PNGs em alta resolução — gere a partir dos SVGs.
A ficha de referência da marca (conceito, cores, fonte, prompt) já foi montada nesta conversa.

## Cores
| Uso | Hex |
|---|---|
| Azul-marinho (texto / fundo escuro) | **#0F1A3D** |
| Laranja (saffron) | **#FF9100** |
| Verde | **#00C853** (claro) / **#0B7A55** (escuro) |
| Branco (seta, lema sobre fundo escuro) | #FFFFFF |

As páginas definem essas cores em variáveis CSS (`--navy`, `--orange`, `--green`…), com modo claro e escuro.

## Fonte
**IBM Plex Sans** (do Google Fonts), em todas as páginas. Logo em caixa alta, peso bold.

## Imagens dos produtos (marketplace)
- **Fotos reais** vêm do catálogo do fornecedor (recortadas pela IA) e ficam no bucket público `product-images`.
- **Quando falta foto:** usamos outra foto do mesmo fornecedor ou um **cartão de categoria** (ícone + nome),
  sempre com o selo **"Ilustrativa"** e aviso na página. Detalhes no Guia 2 (`imgFor`).
- Não usamos fotos de banco que pareçam o produto exato — para não enganar o comprador.

## Buckets de imagem no Supabase
- `product-images` (público) — fotos dos produtos.
- `catalogues` (privado) — catálogos enviados pelos fornecedores.
- `rfq-files` (privado) — anexos das conversas.

## Pontos de atenção
- Manter o logo com área de respiro e sobre fundo que dê contraste (texto branco só em fundo escuro).
- Não distorcer o logo; usar o SVG sempre que possível.
- Novas ilustrações/ícones devem seguir as cores e a fonte acima.
