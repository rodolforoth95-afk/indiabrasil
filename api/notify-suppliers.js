// Função da Vercel (/api/notify-suppliers): envia e-mail de prospecção aos fornecedores
// publicados, usando o Resend (https://resend.com). Protegida por chave (Authorization: Bearer).
//
//   POST /api/notify-suppliers
//     Corpo JSON (todos opcionais):
//       { "mode": "dry_run" | "test" | "send",   // padrão: "dry_run" (NÃO envia nada)
//         "test_to": "voce@exemplo.com",          // obrigatório quando mode="test"
//         "references": ["IB-XXXXXX", ...],        // limita a estes fornecedores (senão, todos)
//         "limit": 70,                             // corta a lista
//         "subject_variant": "A" | "B" | "C" }     // qual assunto usar (padrão A)
//
//   - dry_run : devolve a lista de destinatários e o assunto, sem enviar (use para conferir).
//   - test    : envia UMA amostra para test_to (com dados do 1º fornecedor), sem tocar na lista.
//   - send    : envia de verdade, 1 e-mail por fornecedor (via batch do Resend).
//
// Os dados vêm do banco: fornecedores com status 'published' e e-mail, e o produto é o da
// cotação (RFQ origin='team', status='open') criada para cada um. A SECRET do Supabase e a
// chave do Resend ficam SÓ aqui no servidor (variáveis da Vercel). Nunca no navegador nem no repo.
//
// Variáveis de ambiente (Vercel > Project > Settings > Environment Variables):
//   SUPABASE_SECRET_KEY      (obrigatória) chave service_role do Supabase
//   RESEND_API_KEY           (obrigatória) chave da API do Resend (re_...)
//   NOTIFY_API_KEY           (obrigatória) chave desta API; mande em Authorization: Bearer <...>
//   NOTIFY_FROM              (obrigatória) remetente verificado, ex.: "India Brazil <sourcing@indiabrazil.com.br>"
//   NOTIFY_REPLY_TO          (opcional)    e-mail de resposta, ex.: "sourcing@indiabrazil.com.br"
//   SUPABASE_URL             (opcional)    padrão: https://fwlgkmtttaelntnibifd.supabase.co
//   NOTIFY_SUPPRESS          (opcional)    e-mails a NUNCA enviar, separados por vírgula
//   NOTIFY_API_ALLOWED_IPS   (opcional)    IPs liberados, separados por vírgula
//
// Falha fechada: faltando qualquer chave obrigatória, responde 503 (desligada).

const crypto = require("crypto");

const SUPABASE_URL = process.env.SUPABASE_URL || "https://fwlgkmtttaelntnibifd.supabase.co";
const SECRET = process.env.SUPABASE_SECRET_KEY || "";
const API_KEY = process.env.NOTIFY_API_KEY || "";
const RESEND_KEY = process.env.RESEND_API_KEY || "";
const FROM = process.env.NOTIFY_FROM || "";
const REPLY_TO = process.env.NOTIFY_REPLY_TO || "";
const SUPPRESS = (process.env.NOTIFY_SUPPRESS || "")
  .split(",").map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
const ALLOWED_IPS = (process.env.NOTIFY_API_ALLOWED_IPS || "")
  .split(",").map(function (x) { return x.trim(); }).filter(Boolean);

const PORTAL = "https://www.indiabrazil.com.br/portal";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REF_RE = /^IB-[A-Z0-9]{6}$/;

function send(res, code, obj) {
  res.statusCode = code;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(obj));
}
function str(v, max) {
  if (v == null) return null;
  const t = String(v).trim();
  return t ? t.slice(0, max || 500) : null;
}
function clientIp(req) {
  return String(req.headers["x-forwarded-for"] || req.headers["x-real-ip"] || "").split(",")[0].trim();
}
function safeEqual(a, b) {
  const ba = Buffer.from(String(a)), bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  try { return crypto.timingSafeEqual(ba, bb); } catch (e) { return false; }
}
function bearer(req) {
  const h = String(req.headers["authorization"] || "");
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : (str(req.headers["x-api-key"]) || "");
}
async function sb(path) {
  const headers = {
    apikey: SECRET, Authorization: "Bearer " + SECRET, Accept: "application/json",
  };
  return fetch(SUPABASE_URL + path, { method: "GET", headers: headers });
}
function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// --- conteúdo do e-mail -----------------------------------------------------
function subjectFor(variant, company, product) {
  const V = {
    A: "India Brazil: your " + product + " for Brazilian buyers",
    B: company + " — a Brazilian market enquiry for your " + product,
    C: "Your " + product + " is being presented to Brazilian buyers",
  };
  return V[variant] || V.A;
}
function textBody(company, product, reference) {
  return [
    "Dear " + company + " team,",
    "",
    "Greetings from India Brazil, the India\u2013Brazil B2B sourcing platform.",
    "",
    "We are presenting your " + product + " to Brazilian buyers and would like to have your best quotation ready to share.",
    "",
    "Could you please reply with:",
    "  \u2022 Best export price (FOB)",
    "  \u2022 MOQ (minimum order quantity)",
    "  \u2022 Lead time",
    "  \u2022 Sample availability",
    "  \u2022 Main certifications",
    "",
    "You can also view this enquiry and reply directly in your Supplier Centre:",
    PORTAL + (reference ? "  (your reference: " + reference + ")" : ""),
    "First time here? Use \"Create account\" with this same e-mail address.",
    "",
    "We look forward to presenting your products to buyers in Brazil.",
    "",
    "Warm regards,",
    "India Brazil",
    "indiabrazil.com.br",
    "",
    "\u2014",
    "You received this because your company is registered on India Brazil." +
      (reference ? " (" + reference + ")" : ""),
    "To stop receiving these e-mails, reply \"unsubscribe\".",
  ].join("\n");
}
function htmlBody(company, product, reference) {
  const c = esc(company), p = esc(product), r = esc(reference || "");
  return '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#0F1A3D">' +
    "<p>Dear " + c + " team,</p>" +
    "<p>Greetings from <b>India Brazil</b>, the India\u2013Brazil B2B sourcing platform.</p>" +
    "<p>We are presenting your <b>" + p + "</b> to Brazilian buyers and would like to have your best quotation ready to share.</p>" +
    "<p>Could you please reply with:</p>" +
    "<ul><li>Best export price (FOB)</li><li>MOQ (minimum order quantity)</li>" +
    "<li>Lead time</li><li>Sample availability</li><li>Main certifications</li></ul>" +
    '<p><a href="' + PORTAL + '" style="background:#FF9100;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;display:inline-block">Open your Supplier Centre</a></p>' +
    "<p style=\"color:#555\">First time here? Use \u201cCreate account\u201d with this same e-mail address." +
    (r ? " Your reference: <b>" + r + "</b>." : "") + "</p>" +
    "<p>Warm regards,<br>India Brazil<br><a href=\"https://indiabrazil.com.br\">indiabrazil.com.br</a></p>" +
    '<hr style="border:none;border-top:1px solid #eee;margin:18px 0">' +
    '<p style="font-size:12px;color:#888">You received this because your company is registered on India Brazil.' +
    (r ? " (" + r + ")" : "") + ' To stop receiving these e-mails, reply \u201cunsubscribe\u201d.</p>' +
    "</div>";
}

// --- busca os destinatários no banco ----------------------------------------
async function recipients() {
  // 1 cotação (RFQ team/open) por fornecedor publicado, com o produto e o e-mail do fornecedor.
  const sel = "product,supplier:suppliers!inner(reference,company_name,email,status)";
  const r = await sb("/rest/v1/rfqs?origin=eq.team&status=eq.open" +
    "&select=" + encodeURIComponent(sel) +
    "&suppliers.status=eq.published&order=created_at.asc&limit=2000");
  if (!r.ok) throw new Error("supabase " + r.status + " " + (await r.text()).slice(0, 200));
  const rows = await r.json();
  const seen = {}, out = [];
  (rows || []).forEach(function (row) {
    const s = row.supplier || {};
    const email = (s.email || "").trim().toLowerCase();
    if (!email || !EMAIL_RE.test(email)) return;
    if (SUPPRESS.indexOf(email) > -1) return;
    if (seen[s.reference]) return;             // 1 por fornecedor
    seen[s.reference] = 1;
    out.push({ reference: s.reference, company: s.company_name || "there", email: email, product: row.product || "your products" });
  });
  return out;
}

async function resendBatch(messages) {
  // Resend aceita até 100 por chamada em /emails/batch.
  const r = await fetch("https://api.resend.com/emails/batch", {
    method: "POST",
    headers: { Authorization: "Bearer " + RESEND_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(messages),
  });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch (e) {}
  return { ok: r.ok, status: r.status, body: json || text };
}

module.exports = async function (req, res) {
  if (!SECRET || !API_KEY || !RESEND_KEY || !FROM) {
    return send(res, 503, { ok: false, error: "api_not_configured",
      missing: { SUPABASE_SECRET_KEY: !SECRET, NOTIFY_API_KEY: !API_KEY, RESEND_API_KEY: !RESEND_KEY, NOTIFY_FROM: !FROM } });
  }
  if (!safeEqual(bearer(req), API_KEY)) return send(res, 401, { ok: false, error: "unauthorized" });
  if (ALLOWED_IPS.length) {
    const ip = clientIp(req);
    if (ALLOWED_IPS.indexOf(ip) === -1) return send(res, 403, { ok: false, error: "forbidden_ip", ip: ip });
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { ok: false, error: "method_not_allowed" });
  }

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  if (Buffer.isBuffer(body)) { try { body = JSON.parse(body.toString("utf8")); } catch (e) { body = {}; } }
  if (!body || typeof body !== "object" || Array.isArray(body)) body = {};

  const mode = (str(body.mode, 12) || "dry_run").toLowerCase();
  const variant = (str(body.subject_variant, 1) || "A").toUpperCase();
  const limit = body.limit != null ? Math.max(0, parseInt(body.limit, 10) || 0) : 0;
  const onlyRefs = Array.isArray(body.references)
    ? body.references.map(function (x) { return String(x).trim().toUpperCase(); }).filter(function (x) { return REF_RE.test(x); })
    : null;

  let list;
  try { list = await recipients(); }
  catch (e) { console.error("recipients error", e && e.message); return send(res, 502, { ok: false, error: "supabase_error" }); }

  if (onlyRefs && onlyRefs.length) list = list.filter(function (x) { return onlyRefs.indexOf(x.reference) > -1; });
  if (limit) list = list.slice(0, limit);

  // -------- TEST: envia 1 amostra para test_to --------
  if (mode === "test") {
    const to = (str(body.test_to, 200) || "").toLowerCase();
    if (!EMAIL_RE.test(to)) return send(res, 422, { ok: false, error: "invalid_test_to", detail: "Informe test_to com um e-mail válido." });
    const sample = list[0] || { company: "Sample Supplier", product: "your flagship product", reference: "IB-TESTAA" };
    const msg = {
      from: FROM, to: [to], subject: subjectFor(variant, sample.company, sample.product),
      text: textBody(sample.company, sample.product, sample.reference),
      html: htmlBody(sample.company, sample.product, sample.reference),
    };
    if (REPLY_TO) msg.reply_to = REPLY_TO;
    const out = await resendBatch([msg]);
    return send(res, out.ok ? 200 : 502, { ok: out.ok, mode: "test", sent_to: to,
      used_sample: { company: sample.company, product: sample.product }, resend: out.body });
  }

  // -------- DRY RUN (padrão): não envia, só mostra --------
  if (mode !== "send") {
    return send(res, 200, { ok: true, mode: "dry_run", would_send: list.length,
      from: FROM, subject_variant: variant,
      recipients: list.map(function (x) {
        return { reference: x.reference, company: x.company, email: x.email,
          subject: subjectFor(variant, x.company, x.product) };
      }) });
  }

  // -------- SEND: envia de verdade (lotes de 100) --------
  if (!list.length) return send(res, 200, { ok: true, mode: "send", sent: 0, note: "nenhum destinatário" });
  const results = [];
  for (let i = 0; i < list.length; i += 100) {
    const chunk = list.slice(i, i + 100);
    const messages = chunk.map(function (x) {
      const m = { from: FROM, to: [x.email], subject: subjectFor(variant, x.company, x.product),
        text: textBody(x.company, x.product, x.reference), html: htmlBody(x.company, x.product, x.reference) };
      if (REPLY_TO) m.reply_to = REPLY_TO;
      return m;
    });
    const out = await resendBatch(messages);
    results.push({ chunk: chunk.map(function (x) { return x.reference; }), ok: out.ok, status: out.status, resend: out.body });
    if (!out.ok) console.error("resend batch failed", out.status, JSON.stringify(out.body).slice(0, 300));
  }
  const okAll = results.every(function (r) { return r.ok; });
  return send(res, okAll ? 200 : 502, { ok: okAll, mode: "send", attempted: list.length, batches: results });
};
