# API de Fornecedores — India Brazil

API HTTP para um agente externo (ex.: o agente de WhatsApp) **cadastrar fornecedores** e
**consultar/validar** fornecedores existentes, sem passar pelo site.

- Código: [`api/supplier.js`](../api/supplier.js) (função serverless da Vercel, mesmo modelo de `api/v.js` / `api/m.js`).
- Base URL (produção): `https://www.indiabrazil.com.br/api/supplier`
  — **use sempre com `www`**. O domínio sem `www` (`indiabrazil.com.br`) faz um redirect `308` para o
  `www`, e muitos clientes HTTP descartam o cabeçalho `Authorization` nesse pulo (resultando em `401`).
- Formato: JSON em tudo (request e resposta). Cada chamada é independente (stateless).
- Reaproveita a RPC `register_supplier` do banco: o cadastro feito pela API é **idêntico** ao do
  site — gera um `IB-XXXX` e, se já existir um fornecedor **não verificado** com o mesmo e-mail
  (stub criado pela equipe por e-mail), **junta nele** e o marca como verificado.

> **Segurança.** A API roda no servidor da Vercel e usa a chave **service_role** do Supabase, que
> **nunca** vai para o navegador nem para o repositório — fica só nas variáveis de ambiente da Vercel.
> O acesso é protegido por uma **chave da API** (obrigatória) e, opcionalmente, por uma **lista de IPs**.

---

## 1. Configuração (uma vez, na Vercel)

Vercel → projeto → **Settings → Environment Variables** (ambiente *Production*, e *Preview* se quiser testar em branch):

| Variável | Obrigatória | O que é |
|---|---|---|
| `SUPABASE_SECRET_KEY` | **Sim** | Chave **service_role** do Supabase (Supabase → Project Settings → API → `service_role`). É a mesma que está no `.env` local. |
| `SUPPLIER_API_KEY` | **Sim** | A chave da API. O agente manda ela em `Authorization: Bearer <chave>`. Gere uma forte: `openssl rand -hex 32`. |
| `SUPABASE_URL` | Não | Padrão já embutido (`https://fwlgkmtttaelntnibifd.supabase.co`). |
| `SUPPLIER_API_ALLOWED_IPS` | Não | IPs liberados, separados por vírgula: `"1.2.3.4,5.6.7.8"`. **Enquanto vazia, qualquer IP com a chave certa é aceito.** Preencha quando tiver o IP do agente. |

Depois de salvar as variáveis, faça um *redeploy* (ou um novo push) para elas entrarem em vigor.

**Falha fechada:** se faltar `SUPABASE_SECRET_KEY` ou `SUPPLIER_API_KEY`, a API responde `503`
(desligada) — ninguém consegue usar sem a configuração completa.

### Liberar o IP do agente
Quando você me passar o IP, é só acrescentá-lo em `SUPPLIER_API_ALLOWED_IPS` (na Vercel) e dar
redeploy — não precisa mexer no código. Para liberar vários, separe por vírgula.

---

## 2. Autenticação

Toda chamada precisa da chave, em um destes headers:

```
Authorization: Bearer SUA_CHAVE_DA_API
```
(ou, alternativamente, `X-Api-Key: SUA_CHAVE_DA_API`)

Respostas de autenticação:
- `401 { "error": "unauthorized" }` — chave ausente ou errada.
- `403 { "error": "forbidden_ip", "ip": "..." }` — IP fora da lista (quando a lista está configurada).
- `503 { "error": "api_not_configured" }` — faltam variáveis de ambiente.

---

## 3. `POST /api/supplier` — criar cadastro

Cria um fornecedor. Só `email` e `consent: true` são obrigatórios; o resto é recomendado para um
cadastro completo (e o `IB-XXXX` sai igual ao do site).

### Corpo (JSON)

| Campo | Tipo | Obrigatório | Observação |
|---|---|---|---|
| `email` | string | **Sim** | Vira minúsculo. É a chave do auto-vínculo com stub de e-mail. |
| `consent` | boolean | **Sim** | Precisa ser `true` (o fornecedor autorizou). |
| `company_name` | string | Recomendado | Nome da empresa. |
| `iec` | string | Não | Se enviado, 10 caracteres A-Z/0-9 (`^[A-Z0-9]{10}$`). |
| `mobile` | string | Não | Formato internacional, ex.: `+919812345678`. Pontuação é limpa. |
| `whatsapp` | boolean | Não | Padrão `true`. |
| `gstin` | string | Não | Vira maiúsculo. |
| `business_type` | string | Não | ex.: `Manufacturer`, `Exporter`. |
| `website` | string | Não | |
| `city`, `state` | string | Não | |
| `year_established` | número | Não | ex.: `2009`. |
| `contact_salutation` | string | Não | `Mr`, `Ms`, `Dr`… |
| `contact_name` | string | Não | |
| `designation` | string | Não | Cargo. |
| `categories` | array ou string | Não | Lista de categorias (ou texto separado por vírgula). |
| `main_products` | string | Não | Texto livre dos principais produtos. |
| `certifications` | array ou string | Não | ex.: `["ISO 9001","WHO-GMP"]`. |
| `export_turnover` | string | Não | ex.: `₹10–50 crore`. |
| `latam_experience` | string | Não | |
| `catalogue_link` | string | Não | URL de um catálogo (Drive/Dropbox/link direto) para a equipe processar depois. |
| `reference` | string | Não | Normalmente deixe em branco — a API gera o `IB-XXXX`. |

> **Catálogo em arquivo:** nesta versão a API aceita **link** (`catalogue_link`). Enviar o arquivo
> em si (PDF/planilha) pela API fica para uma próxima versão — por ora o agente manda o link, ou a
> equipe anexa o arquivo/e-mail no `/admin` como já faz hoje.

### Exemplo

```bash
curl -X POST https://www.indiabrazil.com.br/api/supplier \
  -H "Authorization: Bearer SUA_CHAVE_DA_API" \
  -H "Content-Type: application/json" \
  -d '{
    "company_name": "Shivam Pharma Pvt Ltd",
    "email": "exports@shivampharma.in",
    "mobile": "+919812345678",
    "iec": "ABCDE1234F",
    "city": "Ahmedabad", "state": "Gujarat",
    "business_type": "Manufacturer",
    "contact_name": "Rakesh Patel", "designation": "Export Manager",
    "categories": ["Comprimidos", "Cápsulas"],
    "main_products": "Antibiotics, analgesics",
    "certifications": ["WHO-GMP", "ISO 9001"],
    "catalogue_link": "https://drive.google.com/file/d/XXXX/view",
    "consent": true
  }'
```

### Respostas

- `201` — criado (ou vinculado a um stub de mesmo e-mail):
  ```json
  { "ok": true, "reference": "IB-7K3QPA", "verified": true }
  ```
- `422 { "ok": false, "error": "validation_failed", "details": ["..."] }` — dados inválidos
  (ex.: sem `consent`, e-mail inválido, `iec`/`mobile` fora do formato).
- `400 { "ok": false, "error": "invalid_body" }` — corpo não é um JSON de objeto.
- `502 { "ok": false, "error": "supabase_error" }` — erro ao gravar no banco.

---

## 4. `GET /api/supplier` — validar / consultar

Busca um fornecedor por **um** destes parâmetros (nesta ordem de preferência):

| Parâmetro | Exemplo |
|---|---|
| `id` (ou `reference`) | `?id=IB-7K3QPA` |
| `phone` (ou `mobile`) | `?phone=+919812345678` |
| `email` | `?email=exports@shivampharma.in` |

### Exemplo

```bash
curl "https://www.indiabrazil.com.br/api/supplier?id=IB-7K3QPA" \
  -H "Authorization: Bearer SUA_CHAVE_DA_API"
```

### Resposta quando encontra

```json
{
  "ok": true,
  "found": true,
  "multiple": false,
  "supplier": {
    "reference": "IB-7K3QPA",
    "verified": true,
    "source": "register",
    "status": "published",
    "company_name": "Shivam Pharma Pvt Ltd",
    "business_type": "Manufacturer",
    "website": null,
    "city": "Ahmedabad", "state": "Gujarat",
    "iec": "ABCDE1234F", "gstin": null, "year_established": 2009,
    "contact_name": "Rakesh Patel", "designation": "Export Manager",
    "email": "exports@shivampharma.in",
    "mobile": "+919812345678", "whatsapp": true,
    "categories": ["Comprimidos", "Cápsulas"],
    "certifications": ["WHO-GMP", "ISO 9001"],
    "main_products": "Antibiotics, analgesics",
    "export_turnover": null, "latam_experience": null,
    "created_at": "2026-12-12T12:00:00Z"
  },
  "catalogue": {
    "files": ["IB-7K3QPA/1-catalogue.pdf"],
    "link": "https://drive.google.com/file/d/XXXX/view",
    "files_count": 1,
    "has_summary": true
  },
  "products": {
    "total": 24,
    "published": 24,
    "items": [
      { "name": "Colírio de Moxifloxacino", "name_original": "Moxifloxacin Eye Drops",
        "category": "Colírios e oftálmicos", "published": true,
        "price_min": null, "price_max": null, "currency": "USD", "price_unit": "pc" }
    ]
  }
}
```

Campos úteis para o agente:
- `supplier.verified` — `true` = fornecedor verificou a própria identidade (cadastro); `false` = stub de e-mail ainda não reivindicado.
- `supplier.status` — `new` / `in_review` / `verified` / `published` / `rejected`.
- `products.published` / `products.total` — quantos produtos estão no ar / no total.
- `catalogue.has_summary` — se o catálogo já foi resumido pela IA (pronto para publicar).
- `multiple: true` — o telefone/e-mail casou com mais de um cadastro; a resposta traz o mais recente.

### Resposta quando NÃO encontra

```json
{ "ok": true, "found": false }
```
(HTTP `200` — para o agente tratar como "não existe" sem erro.)

---

## 5. Notas para quem monta o agente

- Trate a `SUPPLIER_API_KEY` como segredo: guarde-a nas variáveis/segredos do agente, nunca em texto da conversa.
- Fluxo sugerido no WhatsApp:
  1. O agente coleta os dados e a **autorização** do fornecedor (vira `consent: true`).
  2. `POST /api/supplier` → guarda o `reference` (`IB-XXXX`) e devolve ao fornecedor.
  3. Depois, para acompanhar, `GET /api/supplier?phone=...` → mostra situação, nº de produtos e se já tem catálogo resumido.
- A API não envia nem recebe mensagens de WhatsApp — ela só grava e consulta no banco. O envio de
  mensagens fica com a plataforma do agente.
- Limites: `POST` cria um cadastro por chamada; `GET` devolve até 200 produtos na lista `items`
  (a contagem `total`/`published` considera todos).
