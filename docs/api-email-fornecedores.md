# E-mail de prospecção aos fornecedores (`/api/notify-suppliers` + Resend)

Envia o e-mail de prospecção para os fornecedores **publicados**, de dentro da própria
plataforma, usando o **Resend** como provedor de envio. A chave do Resend e a service key do
Supabase ficam **só** nas variáveis de ambiente da Vercel — nunca no site nem no repositório.

O conteúdo e o destinatário vêm do banco: fornecedores com `status='published'` e e-mail, e o
produto é o da cotação (`rfqs` com `origin='team'` e `status='open'`) que já criamos para cada um.
Hoje são **70 fornecedores, todos com e-mail**.

## O que VOCÊ precisa fazer uma vez (antes do primeiro envio)

### 1) Criar a conta e verificar o domínio no Resend
1. Crie uma conta em https://resend.com.
2. Em **Domains → Add Domain**, informe `indiabrazil.com.br`.
3. O Resend mostra alguns registros **DNS** (tipo TXT/CNAME: SPF, DKIM e, opcional, DMARC).
   Adicione-os no painel DNS do domínio (onde você gerencia o `indiabrazil.com.br`) e clique em
   **Verify**. Isso é o que faz o e-mail chegar na caixa de entrada (e não no spam).
4. Em **API Keys → Create API Key**, gere uma chave (começa com `re_...`). Guarde — vai na Vercel.

### 2) Definir as variáveis na Vercel
Vercel → Project → **Settings → Environment Variables** (Production):

| Variável | Obrigatória | Valor |
|---|---|---|
| `RESEND_API_KEY` | sim | a chave `re_...` do Resend |
| `NOTIFY_API_KEY` | sim | uma senha forte que VOCÊ cria (protege o endpoint). Ex.: gere com `openssl rand -hex 32` |
| `NOTIFY_FROM` | sim | remetente verificado, ex.: `India Brazil <sourcing@indiabrazil.com.br>` |
| `NOTIFY_REPLY_TO` | não | e-mail de resposta, ex.: `sourcing@indiabrazil.com.br` |
| `NOTIFY_SUPPRESS` | não | e-mails que nunca devem receber, separados por vírgula |
| `NOTIFY_API_ALLOWED_IPS` | não | restringe quem pode chamar, por IP |

`SUPABASE_SECRET_KEY` e `SUPABASE_URL` já existem na Vercel (reusadas).

Depois de salvar as variáveis, faça um deploy (merge desta branch no `main`) para a função subir.

## Como enviar (3 passos, do seguro para o real)

> Troque `SUA_NOTIFY_API_KEY` pela chave que você pôs em `NOTIFY_API_KEY`.

**1. Dry run — não envia nada, só lista quem receberia e o assunto:**
```bash
curl -s -X POST https://www.indiabrazil.com.br/api/notify-suppliers \
  -H "Authorization: Bearer SUA_NOTIFY_API_KEY" -H "Content-Type: application/json" \
  -d '{"mode":"dry_run"}'
```

**2. Teste — envia UMA amostra só para o seu e-mail (para ver como fica):**
```bash
curl -s -X POST https://www.indiabrazil.com.br/api/notify-suppliers \
  -H "Authorization: Bearer SUA_NOTIFY_API_KEY" -H "Content-Type: application/json" \
  -d '{"mode":"test","test_to":"voce@seu-email.com"}'
```

**3. Envio real — manda para todos os fornecedores publicados:**
```bash
curl -s -X POST https://www.indiabrazil.com.br/api/notify-suppliers \
  -H "Authorization: Bearer SUA_NOTIFY_API_KEY" -H "Content-Type: application/json" \
  -d '{"mode":"send"}'
```

### Opções do corpo (todas opcionais)
- `mode`: `dry_run` (padrão) · `test` · `send`
- `test_to`: e-mail de destino quando `mode="test"`
- `references`: lista para limitar a fornecedores específicos, ex.: `["IB-28R279","IB-S8UHHB"]`
- `limit`: corta a lista (ex.: `10` para um primeiro lote)
- `subject_variant`: `A` (padrão), `B` ou `C` — qual linha de assunto usar

## Observações
- O endpoint **nunca envia sozinho**: só quando você chama com `mode:"send"` e a chave certa.
  O padrão é `dry_run` justamente para evitar disparo acidental.
- O e-mail inclui um pedido de descadastro ("reply unsubscribe"). Quando alguém pedir para sair,
  adicione o e-mail dele em `NOTIFY_SUPPRESS` para não enviar de novo.
- Comece com um `limit` pequeno + `test` para conferir a entrega antes do disparo geral.
- O texto do e-mail está em inglês (o fornecedor é indiano) e é verdadeiro (sourcing da India
  Brazil), sem comprador inventado.
