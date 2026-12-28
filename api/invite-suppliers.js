// Função da Vercel (/api/invite-suppliers): convida por e-mail (Resend) os fornecedores PUBLICADOS
// que ainda NÃO criaram conta no portal, a acessar o Supplier Centre e criar a conta.
// Mesma proteção da /api/notify-suppliers (NOTIFY_API_KEY, Bearer).
//
//   POST /api/invite-suppliers
//     { "mode": "dry_run" | "test" | "send",   // padrão: "dry_run" (NÃO envia)
//       "test_to": "voce@exemplo.com",          // obrigatório quando mode="test"
//       "references": ["IB-XXXXXX", ...],        // limita a estes fornecedores (senão, todos os elegíveis)
//       "limit": 100 }
//
// Destinatários = fornecedores status='published' COM e-mail, MENOS os que já têm conta no Auth
// (consulta /auth/v1/admin/users com a service_role). dry_run lista; test manda 1 amostra; send envia.
//
// Variáveis (Vercel): SUPABASE_SECRET_KEY, RESEND_API_KEY, NOTIFY_API_KEY, NOTIFY_FROM (obrig.);
// NOTIFY_REPLY_TO (opc., padrão ceo@indiabrasil.com.br), SUPABASE_URL, NOTIFY_SUPPRESS, NOTIFY_API_ALLOWED_IPS (opc.).
// Falha fechada (503) se faltar chave obrigatória. Chaves só no servidor, nunca no site.

const crypto = require("crypto");

const SUPABASE_URL = process.env.SUPABASE_URL || "https://fwlgkmtttaelntnibifd.supabase.co";
const SECRET = process.env.SUPABASE_SECRET_KEY || "";
const API_KEY = process.env.NOTIFY_API_KEY || "";
const RESEND_KEY = process.env.RESEND_API_KEY || "";
const FROM = process.env.NOTIFY_FROM || "";
const REPLY_TO = process.env.NOTIFY_REPLY_TO || "ceo@indiabrasil.com.br";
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
function str(v, max) { if (v == null) return null; const t = String(v).trim(); return t ? t.slice(0, max || 500) : null; }
function clientIp(req) { return String(req.headers["x-forwarded-for"] || req.headers["x-real-ip"] || "").split(",")[0].trim(); }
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
  return fetch(SUPABASE_URL + path, { method: "GET", headers: { apikey: SECRET, Authorization: "Bearer " + SECRET, Accept: "application/json" } });
}
// --- conteúdo do e-mail -----------------------------------------------------
function subjectFor(company) { return "Create your India Brazil Supplier Centre account"; }
function textBody(company, reference) {
  return [
    "Hi " + company + " team,",
    "",
    "Your company is already listed on India Brazil, where we connect Indian manufacturers with buyers in Brazil.",
    "",
    "To receive buyer enquiries (RFQs), send quotations and chat with buyers, please create your Supplier Centre account using this same e-mail address:",
    PORTAL,
    "",
    "On that page, choose \"Create account\" and sign up with this e-mail" + (reference ? "; your reference is " + reference : "") + ".",
    "",
    "Warm regards,",
    "Abe",
    "India Brazil",
    "",
    "Prefer not to hear from me? Just reply and let me know.",
  ].join("\n");
}
// --- e-mails que já têm conta no Auth (para excluir) ------------------------
async function accountedEmails() {
  const set = {};
  for (let page = 1; page <= 20; page++) {
    const r = await sb("/auth/v1/admin/users?page=" + page + "&per_page=200");
    if (!r.ok) throw new Error("auth " + r.status);
    const d = await r.json();
    const users = (d && d.users) || [];
    users.forEach(function (u) { const e = (u.email || "").trim().toLowerCase(); if (e) set[e] = 1; });
    if (users.length < 200) break;
  }
  return set;
}
// --- destinatários: publicados com e-mail, sem conta -----------------------
async function recipients() {
  const sel = "reference,company_name,email";
  const r = await sb("/rest/v1/suppliers?status=eq.published&email=not.is.null&select=" + encodeURIComponent(sel) + "&order=created_at.asc&limit=5000");
  if (!r.ok) throw new Error("supabase " + r.status + " " + (await r.text()).slice(0, 200));
  const rows = await r.json();
  const accounted = await accountedEmails();
  const seen = {}, out = [];
  (rows || []).forEach(function (s) {
    const email = (s.email || "").trim().toLowerCase();
    if (!email || !EMAIL_RE.test(email)) return;
    if (SUPPRESS.indexOf(email) > -1) return;
    if (accounted[email]) return;              // já tem conta no portal
    if (seen[email]) return;                   // 1 por e-mail
    seen[email] = 1;
    out.push({ reference: s.reference, company: s.company_name || "there", email: email });
  });
  return out;
}
async function resendBatch(messages) {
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
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return send(res, 405, { ok: false, error: "method_not_allowed" }); }

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  if (Buffer.isBuffer(body)) { try { body = JSON.parse(body.toString("utf8")); } catch (e) { body = {}; } }
  if (!body || typeof body !== "object" || Array.isArray(body)) body = {};

  const mode = (str(body.mode, 12) || "dry_run").toLowerCase();
  const limit = body.limit != null ? Math.max(0, parseInt(body.limit, 10) || 0) : 0;
  const onlyRefs = Array.isArray(body.references)
    ? body.references.map(function (x) { return String(x).trim().toUpperCase(); }).filter(function (x) { return REF_RE.test(x); })
    : null;

  let list;
  try { list = await recipients(); }
  catch (e) { console.error("recipients error", e && e.message); return send(res, 502, { ok: false, error: "supabase_error" }); }

  if (onlyRefs && onlyRefs.length) list = list.filter(function (x) { return onlyRefs.indexOf(x.reference) > -1; });
  if (limit) list = list.slice(0, limit);

  if (mode === "test") {
    const to = (str(body.test_to, 200) || "").toLowerCase();
    if (!EMAIL_RE.test(to)) return send(res, 422, { ok: false, error: "invalid_test_to" });
    const sample = list[0] || { company: "Sample Supplier", reference: "IB-TESTAA" };
    const msg = { from: FROM, to: [to], subject: subjectFor(sample.company), text: textBody(sample.company, sample.reference) };
    if (REPLY_TO) msg.reply_to = REPLY_TO;
    const out = await resendBatch([msg]);
    return send(res, out.ok ? 200 : 502, { ok: out.ok, mode: "test", sent_to: to, resend: out.body });
  }

  if (mode !== "send") {
    return send(res, 200, { ok: true, mode: "dry_run", would_send: list.length, from: FROM,
      recipients: list.map(function (x) { return { reference: x.reference, company: x.company, email: x.email, subject: subjectFor(x.company) }; }) });
  }

  if (!list.length) return send(res, 200, { ok: true, mode: "send", sent: 0, note: "nenhum destinatário" });
  const results = [];
  for (let i = 0; i < list.length; i += 100) {
    const chunk = list.slice(i, i + 100);
    const messages = chunk.map(function (x) {
      const m = { from: FROM, to: [x.email], subject: subjectFor(x.company), text: textBody(x.company, x.reference) };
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
