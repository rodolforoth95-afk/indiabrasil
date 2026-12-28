// Função da Vercel (/api/portal-signup): cria a conta do fornecedor no Supabase JÁ CONFIRMADA
// (sem depender do e-mail de confirmação do Supabase, que é só de teste e não entrega em volume)
// e manda um e-mail de boas-vindas pelo Resend. O portal chama este endpoint em vez de sb.auth.signUp.
//
//   POST /api/portal-signup   { "email": "...", "password": "..." }
//     200 { ok:true }                      -> conta criada e confirmada; o portal faz login direto
//     409 { ok:false, code:"exists" }      -> já existe conta com esse e-mail (fazer login / recuperar senha)
//     422 { ok:false, code:"invalid" }     -> e-mail/senha inválidos
//     503 { ok:false, error:"not_configured" } -> faltam variáveis no servidor
//
// A service_role do Supabase e a chave do Resend ficam SÓ aqui (variáveis da Vercel). Nunca no site.
// Variáveis: SUPABASE_SECRET_KEY (obrig.), SUPABASE_URL (opc.), RESEND_API_KEY + NOTIFY_FROM (p/ o e-mail;
// se faltar, a conta é criada mesmo assim e o e-mail é pulado), NOTIFY_REPLY_TO (opc.).

const SUPABASE_URL = process.env.SUPABASE_URL || "https://fwlgkmtttaelntnibifd.supabase.co";
const SECRET = process.env.SUPABASE_SECRET_KEY || "";
const RESEND_KEY = process.env.RESEND_API_KEY || "";
const FROM = process.env.PORTAL_FROM || process.env.NOTIFY_FROM || "India Brazil <no-reply@indiabrazil.com.br>";
const REPLY_TO = process.env.NOTIFY_REPLY_TO || "ceo@indiabrasil.com.br";

const PORTAL = "https://www.indiabrazil.com.br/portal";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// origens do nosso próprio site (defesa leve contra abuso de outros sites)
const ALLOWED_ORIGINS = /(^https?:\/\/(www\.)?indiabra[sz]il\.com\.br$)|(^https?:\/\/localhost(:\d+)?$)/i;

function send(res, code, obj) {
  res.statusCode = code;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(obj));
}

async function createConfirmed(email, password) {
  const r = await fetch(SUPABASE_URL + "/auth/v1/admin/users", {
    method: "POST",
    headers: { apikey: SECRET, Authorization: "Bearer " + SECRET, "Content-Type": "application/json" },
    body: JSON.stringify({ email: email, password: password, email_confirm: true }),
  });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch (e) {}
  return { status: r.status, body: json, raw: text };
}

async function welcomeEmail(email) {
  if (!RESEND_KEY || !FROM) return; // sem Resend configurado: só pula o e-mail
  const text = [
    "Hello,",
    "",
    "Your India Brazil Supplier Centre account is ready.",
    "",
    "You can sign in now with your e-mail and the password you chose:",
    PORTAL,
    "",
    "In the Supplier Centre you can see buyer enquiries (RFQs), send quotations and chat with buyers.",
    "",
    "Warm regards,",
    "India Brazil",
  ].join("\n");
  const msg = { from: FROM, to: [email], subject: "Your India Brazil Supplier Centre account is ready", text: text };
  if (REPLY_TO) msg.reply_to = REPLY_TO;
  try {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + RESEND_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(msg),
    });
  } catch (e) { /* e-mail é best-effort: a conta já foi criada */ console.error("welcome email failed", e && e.message); }
}

module.exports = async function (req, res) {
  if (req.method === "OPTIONS") { res.setHeader("Allow", "POST"); return send(res, 204, {}); }
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return send(res, 405, { ok: false, error: "method_not_allowed" }); }
  if (!SECRET) return send(res, 503, { ok: false, error: "not_configured" });

  // defesa leve: só aceita do nosso próprio site (se vier Origin)
  const origin = String(req.headers["origin"] || "");
  if (origin && !ALLOWED_ORIGINS.test(origin)) return send(res, 403, { ok: false, error: "forbidden_origin" });

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  if (Buffer.isBuffer(body)) { try { body = JSON.parse(body.toString("utf8")); } catch (e) { body = {}; } }
  if (!body || typeof body !== "object" || Array.isArray(body)) body = {};

  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  if (!EMAIL_RE.test(email) || email.length > 200) return send(res, 422, { ok: false, code: "invalid", detail: "invalid email" });
  if (password.length < 10 || password.length > 200) return send(res, 422, { ok: false, code: "invalid", detail: "password too short" });

  let out;
  try { out = await createConfirmed(email, password); }
  catch (e) { console.error("createConfirmed error", e && e.message); return send(res, 502, { ok: false, error: "upstream" }); }

  // já existe (GoTrue: 422 email_exists / "has already been registered")
  const msgStr = (out.body && (out.body.msg || out.body.error_description || out.body.message)) || out.raw || "";
  if (out.status === 422 || /already/i.test(msgStr) || (out.body && out.body.code === "email_exists")) {
    return send(res, 409, { ok: false, code: "exists" });
  }
  if (out.status < 200 || out.status >= 300 || !out.body || !out.body.id) {
    console.error("signup upstream failed", out.status, String(msgStr).slice(0, 200));
    return send(res, 502, { ok: false, error: "upstream" });
  }

  await welcomeEmail(email); // best-effort
  return send(res, 200, { ok: true });
};
